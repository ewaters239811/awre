import assert from "node:assert/strict";
import { test } from "node:test";
import { PostgrestClient } from "@supabase/postgrest-js";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createLoader } from "./load-module.mjs";

const load = createLoader();
const {
  buildWeeklyLetterContext,
  cleanWeeklyLetter,
  getWeeklyLetterEdition,
  writeWeeklyLetterFallback,
} = load("lib/weekly-letters.ts");
const { migrateManifestations, withManifestations } = load("lib/manifestations.ts");

const edition = { weekOf: "2026-11-22", start: "2026-11-15" };
const window = { start: edition.start, endExclusive: edition.weekOf };
const profile = {
  primaryGoal: "Share my writing with an audience",
  guidanceTone: "gentle",
  createdAt: "2026-10-01T00:00:00Z",
  updatedAt: "2026-10-01T00:00:00Z",
};

test("Home glows only for unread retained letters, removes the count, and refreshes on acknowledgment", async () => {
  let hasUnread = false;
  let serverUnread = false;
  let requests = 0;
  let refreshTimer;
  let effect;
  const client = new PostgrestClient("https://example.test/rest/v1", {
    fetch: async (input, options) => {
      const url = new URL(input);
      assert.equal(url.pathname, "/rest/v1/weekly_letters");
      assert.equal(url.searchParams.get("read_at"), "is.null");
      assert.match(url.searchParams.get("week_of"), /^in\.\(\d{4}-\d{2}-\d{2},\d{4}-\d{2}-\d{2}\)$/);
      assert.equal(url.searchParams.get("limit"), "1");
      assert.equal(url.searchParams.get("select"), "week_of");
      assert.equal(options.method, "GET");
      assert.equal(new Headers(options.headers).get("prefer"), null);
      requests += 1;
      return Response.json(serverUnread ? [{ week_of: "2026-11-22" }] : []);
    },
  });
  const { WeeklyLetterLink } = createLoader({
    "next/link": { default: (props) => React.createElement("a", props) },
    react: {
      useEffect: (initialize) => { effect = initialize; },
      useState: () => [hasUnread, (value) => { hasUnread = value; }],
    },
    "@/lib/supabase/client": {
      isSupabaseConfigured: () => true,
      createSupabaseBrowserClient: () => client,
    },
  })("components/weekly-letter-link.tsx");
  const render = () => renderToStaticMarkup(WeeklyLetterLink());
  const browserWindow = Object.assign(new EventTarget(), {
    setInterval: (refresh) => { refreshTimer = refresh; },
    clearInterval: () => { refreshTimer = undefined; },
  });
  const browserDocument = Object.assign(new EventTarget(), { hidden: false });
  globalThis.window = browserWindow;
  globalThis.document = browserDocument;
  let cleanup;
  try {
    assert.doesNotMatch(render(), /clearpth-letter-unread|in inbox/);
    cleanup = effect();
    await new Promise(setImmediate);
    assert.doesNotMatch(render(), /clearpth-letter-unread|in inbox/);
    serverUnread = true;
    await refreshTimer();
    assert.match(render(), /aria-label="Weekly letters, unread letter available"/);
    assert.match(render(), /clearpth-letter-unread/);
    assert.doesNotMatch(render(), />\d+<\/span>|in inbox/);
    serverUnread = false;
    browserWindow.dispatchEvent(new Event(load("lib/weekly-letters.ts").WEEKLY_LETTERS_CHANGED_EVENT));
    await new Promise(setImmediate);
    assert.doesNotMatch(render(), /clearpth-letter-unread|unread letter available/);
    browserDocument.hidden = true;
    await refreshTimer();
    assert.equal(requests, 3);
  } finally {
    cleanup?.();
    delete globalThis.window;
    delete globalThis.document;
  }
});

test("an older unread response cannot restore the glow after a newer acknowledgment refresh", async () => {
  let hasUnread = false;
  let effect;
  let failRefresh = false;
  const pending = [];
  const client = new PostgrestClient("https://example.test/rest/v1", { fetch: async () =>
    failRefresh ? Response.json({ message: "Offline" }, { status: 503 })
      : new Promise((resolve) => pending.push(resolve)),
  });
  const { WeeklyLetterLink } = createLoader({
    "next/link": { default: (props) => React.createElement("a", props) },
    react: { useEffect: (initialize) => { effect = initialize; },
      useState: () => [hasUnread, (value) => { hasUnread = value; }] },
    "@/lib/supabase/client": { isSupabaseConfigured: () => true, createSupabaseBrowserClient: () => client },
  })("components/weekly-letter-link.tsx");
  let timer;
  const browserWindow = Object.assign(new EventTarget(), { setInterval: (refresh) => { timer = refresh; }, clearInterval() {} });
  globalThis.window = browserWindow;
  globalThis.document = Object.assign(new EventTarget(), { hidden: false });
  renderToStaticMarkup(WeeklyLetterLink());
  const cleanup = effect();
  try {
    await new Promise(setImmediate);
    browserWindow.dispatchEvent(new Event(load("lib/weekly-letters.ts").WEEKLY_LETTERS_CHANGED_EVENT));
    await new Promise(setImmediate);
    assert.equal(pending.length, 2);
    pending[1](Response.json([]));
    await new Promise(setImmediate);
    assert.equal(hasUnread, false);
    pending[0](Response.json([{ week_of: "2026-11-22" }]));
    await new Promise(setImmediate);
    assert.equal(hasUnread, false);
    const refreshing = timer();
    await new Promise(setImmediate);
    pending[2](Response.json([{ week_of: "2026-11-22" }]));
    await refreshing;
    assert.equal(hasUnread, true);
    failRefresh = true;
    await timer();
    assert.equal(hasUnread, true);
  } finally { cleanup(); delete globalThis.window; delete globalThis.document; }
});

test("the two-week inbox keeps letters unread until acknowledgment, with last week collapsed", { timeout: 5000 }, async () => {
  const latest = {
    week_of: "2026-11-22",
    subject: "The newest subject",
    paragraphs: ["This is the newest letter."],
    read_at: null,
  };
  const past = {
    ...latest,
    week_of: "2026-11-15",
    subject: "The earlier subject",
    paragraphs: ["This is a past letter."],
  };
  const updates = [];
  const client = new PostgrestClient("https://example.test/rest/v1", {
    fetch: async (input, options) => {
      if (options.method === "GET") return Response.json([latest, past]);
      assert.equal(options.method, "PATCH");
      const { searchParams } = new URL(input);
      assert.equal(searchParams.get("read_at"), "is.null");
      updates.push(searchParams.get("week_of"));
      return new Response(null, { status: 204 });
    },
  });
  const state = [];
  const refs = [];
  let cursor = 0;
  let refCursor = 0;
  let initialize;
  const { WeeklyLetterInbox } = createLoader({
    react: {
      ...React,
      useCallback: (callback) => callback,
      useRef: (initial) => {
        const index = refCursor++;
        if (!(index in refs)) refs[index] = { current: initial };
        return refs[index];
      },
      useEffect: (effect) => { initialize = effect; },
      useState: (initial) => {
        const index = cursor++;
        if (!(index in state)) state[index] = initial;
        return [state[index], (update) => {
          state[index] = typeof update === "function" ? update(state[index]) : update;
        }];
      },
    },
    "@/lib/account-data": { getCurrentAccount: async () => ({ id: "account" }) },
    "@/lib/supabase/client": { createSupabaseBrowserClient: () => client },
    "@/lib/weekly-letters": {
      ...load("lib/weekly-letters.ts"),
      getWeeklyLetterWeeks: () => ["2026-11-22", "2026-11-15"],
    },
  })("components/weekly-letter-inbox.tsx");
  const render = () => {
    cursor = 0;
    refCursor = 0;
    return renderToStaticMarkup(WeeklyLetterInbox());
  };

  assert.match(render(), /Loading letters/);
  const cleanup = initialize();
  try {
    await new Promise(setImmediate);
    assert.deepEqual(updates, []);
    const html = render();
    const archiveStart = html.indexOf("<details");
    const newest = html.slice(0, archiveStart);
    const archive = html.slice(archiveStart);
    assert.match(newest, /<article>.*<time.*The newest subject.*This is the newest letter\.<\/p>/);
    assert.match(newest, /Unread/);
    assert.match(newest, /I&#x27;ve read this/);
    assert.doesNotMatch(newest, /The earlier subject/);
    assert.match(html, /Last week/);
    assert.match(archive, /Unread.*The earlier subject.*This is a past letter\./);
    assert.doesNotMatch(html, /Past letters|Load older letters/);
    assert.doesNotMatch(archive, /<details[^>]*\sopen(?:=""|\s|>)/);

    state[0] = [];
    assert.match(render(), /^<p[^>]*>No letters<\/p>$/);
  } finally {
    cleanup();
  }
});

test("delivery runs only on Sundays from noon UTC and reflects on the preceding seven days", () => {
  assert.equal(getWeeklyLetterEdition(new Date("2026-11-21T23:59:59Z")), null);
  assert.equal(getWeeklyLetterEdition(new Date("2026-11-22T11:59:59Z")), null);
  assert.deepEqual(getWeeklyLetterEdition(new Date("2026-11-22T12:00:00Z")), edition);
  assert.deepEqual(getWeeklyLetterEdition(new Date("2026-11-22T23:59:59Z")), edition);
  assert.equal(getWeeklyLetterEdition(new Date("2026-11-23T12:00:00Z")), null);
  assert.deepEqual(getWeeklyLetterEdition(new Date("2027-01-03T12:00:00Z")), {
    weekOf: "2027-01-03",
    start: "2026-12-27",
  });
});

test("evidence is scoped to the completed week and active goal, including older untagged records", () => {
  const migrated = migrateManifestations(profile);
  const legacy = migrated.manifestations.goals[0];
  const other = { ...legacy, id: "other", outcome: "Learn to swim" };
  const withGoals = withManifestations(migrated, {
    ...migrated.manifestations,
    goals: [
      { ...legacy, developments: [
        { kind: "action", text: "Share a draft", createdAt: "2026-11-10", completedAt: "2026-11-18" },
        { kind: "note", text: "Outside the week", createdAt: "2026-11-12" },
      ] },
      other,
    ],
  });
  const checkIn = {
    createdAt: "2026-11-22T03:00:00Z",
    checkInDate: "2026-11-21",
    checkInJournal: "I enjoyed sharing a draft.",
    journalEntryId: "journal",
    thinkingScore: 7,
    feelingScore: 6,
    willingScore: 5,
  };
  const journal = {
    id: "journal",
    date: "2026-11-21",
    content: "I enjoyed sharing a draft. I would like to do it again.",
  };
  const context = buildWeeklyLetterContext(window, withGoals, [
    checkIn,
    { ...checkIn, checkInDate: edition.weekOf },
    { ...checkIn, manifestationId: other.id },
    { ...checkIn, checkInDate: edition.start, checkInJournal: undefined, dominantThought: "I was unsure." },
  ], [journal, { ...journal, date: "2026-11-14" }, { ...journal, manifestationId: other.id }]);
  assert.equal(context.desiredReality, profile.primaryGoal);
  assert.deepEqual(context.period, { from: edition.start, through: "2026-11-21" });
  assert.equal(context.evidence, "week");
  assert.deepEqual(context.checkIns.map(({ reflection }) => reflection), ["", "I was unsure."]);
  assert.equal(context.journal.length, 1);
  assert.deepEqual(context.progress, [{
    date: "2026-11-18", kind: "action", completed: true, text: "Share a draft",
  }]);
  assert.match(writeWeeklyLetterFallback(context).paragraphs[1], /marked complete.*Share a draft/);

  const focusedOnOther = withManifestations(withGoals, {
    ...withGoals.manifestations,
    primaryGoalId: other.id,
  });
  assert.equal(buildWeeklyLetterContext(window, focusedOnOther, [checkIn], [journal]).journal.length, 0);
  assert.equal(buildWeeklyLetterContext(window, { ...profile, primaryGoal: "" }, [], []), null);
});

test("an empty week uses the latest older goal records and labels them as earlier", () => {
  const migrated = migrateManifestations(profile);
  const goal = migrated.manifestations.goals[0];
  const withProgress = withManifestations(migrated, {
    ...migrated.manifestations,
    goals: [{ ...goal, developments: [
      { kind: "note", text: "I sent a draft to my writing group.", createdAt: "2026-11-08" },
    ] }],
  });
  const journals = Array.from({ length: 9 }, (_, index) => ({
    date: `2026-11-${String(index + 1).padStart(2, "0")}`,
    content: `Reflection ${index + 1}`,
  }));
  journals.push(
    { date: "2026-11-15", manifestationId: "another-goal", content: "Other goal" },
    { date: edition.weekOf, content: "Next week" },
  );
  const context = buildWeeklyLetterContext(window, withProgress, [], journals);
  assert.equal(context.evidence, "history");
  assert.deepEqual(context.journal.map(({ reflection }) => reflection),
    [9, 8, 7, 6, 5, 4, 3].map((day) => `Reflection ${day}`));
  assert.match(writeWeeklyLetterFallback(context).paragraphs[0], /looking back.*earlier.*Reflection 9/);
  const progressOnly = buildWeeklyLetterContext(window, withProgress, [], []);
  assert.equal(progressOnly.evidence, "history");
  assert.match(writeWeeklyLetterFallback(progressOnly).paragraphs[0], /earlier.*writing group/);
});

test("sparse weeks have a first-person letter with an honest next step and malformed model output is rejected", () => {
  const context = buildWeeklyLetterContext(window, profile, [], []);
  assert.equal(context.evidence, "none");
  const fallback = writeWeeklyLetterFallback(context);
  assert.deepEqual(cleanWeeklyLetter(fallback), fallback);
  assert.match(fallback.paragraphs[0], /I have little written/);
  assert.ok(fallback.paragraphs[1].includes(profile.primaryGoal));
  assert.match(fallback.paragraphs[2], /I’ll make the next step smaller/);
  assert.equal(cleanWeeklyLetter({ ...fallback, paragraphs: ["You should go do more with your life."] }), null);
  assert.equal(cleanWeeklyLetter({ ...fallback, subject: 12 }), null);
});

test("weekly evidence includes check-in actions on their completion date without claiming external results", () => {
  const result = {
    id: "completed-check-in", createdAt: "2026-11-10T12:00:00Z", thinkingScore: 7, willingScore: 6, feelingScore: 7,
    dominantThought: "", avoidedAction: "", currentFeeling: "", highestBeingChoice: "", requiresAction: true,
    gapAction: { title: "Share a paragraph", detail: "Send it to one reader.", source: "patterns", assignedAt: "2026-11-10T12:01:00Z", completedAt: "2026-11-20T12:00:00Z" },
  };
  const context = buildWeeklyLetterContext(window, profile, [result], []);
  assert.equal(context.evidence, "week");
  assert.equal(context.progress[0].date, "2026-11-20");
  assert.equal(context.progress[0].completed, true);
  assert.match(writeWeeklyLetterFallback(context).paragraphs[1], /marked complete.*Share a paragraph/);
});

test("delivery queries earlier account history only when the active goal has an empty week", async () => {
  const goalId = migrateManifestations(profile).manifestations.primaryGoalId;
  for (const hasWeek of [false, true]) {
    const historical = [];
    const modelInputs = [];
    const { dispatchWeeklyLetters } = createLoader({
      "@/lib/server/openai": {
        createJsonWithOpenAI: async ({ user }) => {
          modelInputs.push(user);
          return { data: null };
        },
      },
    })("lib/server/weekly-letters.ts");
    const client = new PostgrestClient("https://example.test/rest/v1", {
      fetch: async (input, options) => {
        const { pathname, searchParams } = new URL(input);
        const resource = pathname.split("/").at(-1);
        if (resource === "claim_weekly_letters")
          return Response.json([{ user_id: "account", claim_token: "lease" }]);
        if (resource === "onboarding_profiles") return Response.json([{ data: profile }]);
        if (resource === "weekly_letters") {
          if (options.method === "DELETE") {
            assert.deepEqual(searchParams.getAll("week_of"), [`lt.${edition.weekOf}`, `neq.${edition.start}`]);
            return new Response(null, { status: 204 });
          }
          const letter = JSON.parse(options.body);
          assert.match(letter.paragraphs[0], hasWeek ? /New note/ : /earlier.*Older note/);
          return Response.json([{ week_of: edition.weekOf }]);
        }
        const goalFilter = searchParams.get("data->>manifestationId");
        if (goalFilter) {
          assert.equal(searchParams.get("user_id"), "eq.account");
          assert.equal(searchParams.get("limit"), "7");
          historical.push([resource, goalFilter]);
        }
        if (resource !== "journal_entries") return Response.json([]);
        const note = goalFilter === "is.null"
          ? { date: "2026-10-15", content: "Older note" }
          : !goalFilter
            ? { date: edition.start, content: "New note", manifestationId: hasWeek ? goalId : "other-goal" }
            : null;
        return Response.json(note ? [{ data: note }] : []);
      },
    });
    assert.deepEqual(await dispatchWeeklyLetters(client, edition), { delivered: 1, failed: 0 });
    assert.equal(modelInputs[0].evidence, hasWeek ? "week" : "history");
    assert.deepEqual(historical, hasWeek ? [] : [
      ["check_ins", `eq.${goalId}`],
      ["journal_entries", `eq.${goalId}`],
      ["check_ins", "is.null"],
      ["journal_entries", "is.null"],
    ]);
  }
});

test("the worker strips copied whitespace from a Supabase server key", () => {
  const previousUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const previousKey = process.env.SUPABASE_SECRET_KEY;
  const { createWeeklyLetterClient } = load("lib/server/weekly-letters.ts");
  try {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.test";
    process.env.SUPABASE_SECRET_KEY = " sb_secret_test\n_worker_key ";
    const client = createWeeklyLetterClient();
    assert.equal(client.headers.get("apikey"), "sb_secret_test_worker_key");
    assert.equal(client.headers.get("Authorization"), null);
  } finally {
    if (previousUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = previousUrl;
    if (previousKey === undefined) delete process.env.SUPABASE_SECRET_KEY;
    else process.env.SUPABASE_SECRET_KEY = previousKey;
  }
});

test("only the configured bearer token can run a Sunday delivery", async () => {
  const previous = process.env.WEEKLY_LETTERS_CRON_SECRET;
  process.env.WEEKLY_LETTERS_CRON_SECRET = "test-secret";
  const runs = [];
  const checks = [];
  const worker = {
    from: (table) => ({
      select: (columns, options) => ({
        limit: async (limit) => {
          checks.push({ table, columns, options, limit });
          return { error: null };
        },
      }),
    }),
  };
  let scheduledEdition = null;
  const { POST } = createLoader({
    "@/lib/weekly-letters": { getWeeklyLetterEdition: () => scheduledEdition },
    "@/lib/server/weekly-letters": {
      createWeeklyLetterClient: () => worker,
      dispatchWeeklyLetters: (client, edition) => {
        runs.push([client, edition]);
        return { delivered: 2, failed: 0 };
      },
    },
  })("app/api/weekly-letters/deliver/route.ts");

  try {
    const request = (authorization) => new Request("https://example.test", {
      headers: authorization ? { authorization } : {},
    });
    assert.equal((await POST(request())).status, 401);
    assert.equal((await POST(request("Bearer fake-secret"))).status, 401);
    assert.equal(checks.length, 0);
    const offSchedule = await POST(request("Bearer test-secret"));
    assert.deepEqual(await offSchedule.json(), { delivered: 0, failed: 0 });
    assert.equal(runs.length, 0);
    assert.deepEqual(checks, [{ table: "weekly_letters", columns: "week_of", options: { head: true }, limit: 0 }]);
    scheduledEdition = edition;
    const result = await POST(request("Bearer test-secret"));
    assert.equal(result.status, 200);
    assert.deepEqual(await result.json(), { delivered: 2, failed: 0 });
    assert.deepEqual(runs, [[worker, edition]]);
    assert.equal(checks.length, 1);
  } finally {
    if (previous === undefined) delete process.env.WEEKLY_LETTERS_CRON_SECRET;
    else process.env.WEEKLY_LETTERS_CRON_SECRET = previous;
  }
});
