import assert from "node:assert/strict";
import { test } from "node:test";
import { PostgrestClient } from "@supabase/postgrest-js";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createLoader } from "./load-module.mjs";

const load = createLoader();
const { getWeeklyLetterWeeks, retainWeeklyLetters } = load("lib/weekly-letters.ts");

test("the retained weeks follow Sunday noon UTC, not the device's local day, including year boundaries", () => {
  assert.deepEqual(getWeeklyLetterWeeks(new Date("2026-12-05T23:59:59Z")), ["2026-11-29", "2026-11-22"]);
  assert.deepEqual(getWeeklyLetterWeeks(new Date("2026-12-06T11:59:59Z")), ["2026-11-29", "2026-11-22"]);
  assert.deepEqual(getWeeklyLetterWeeks(new Date("2026-12-06T12:00:00Z")), ["2026-12-06", "2026-11-29"]);
  assert.deepEqual(getWeeklyLetterWeeks(new Date("2026-12-07T12:00:00+09:00")), ["2026-12-06", "2026-11-29"]);
  assert.deepEqual(getWeeklyLetterWeeks(new Date("2027-01-03T11:59:59Z")), ["2026-12-27", "2026-12-20"]);
  assert.deepEqual(getWeeklyLetterWeeks(new Date("2027-01-03T12:00:00Z")), ["2027-01-03", "2026-12-27"]);
});

test("retention shows at most the two exact editions, never an old archive when weeks were skipped", () => {
  const weeks = ["2026-12-06", "2026-11-29"];
  const current = { week_of: weeks[0], read_at: "2026-12-06T13:00:00Z" };
  const previous = { week_of: weeks[1], read_at: null };
  const records = [previous, { week_of: "2026-11-22" }, current, { week_of: "2026-12-13" }, { ...current }, { week_of: "2026-11-30" }];
  const before = structuredClone(records);
  assert.deepEqual(retainWeeklyLetters(records, weeks), [current, previous]);
  assert.deepEqual(records, before);
  assert.deepEqual(retainWeeklyLetters([{ week_of: "2026-11-22" }], weeks), []);
  assert.deepEqual(retainWeeklyLetters([previous], weeks), [previous]);
});

test("the browser fetch is bounded to two weeks and never requests deletion or an archive", async () => {
  const weeks = ["2026-12-06", "2026-11-29"];
  const records = weeks.map((week_of) => ({ week_of, read_at: null }));
  const client = new PostgrestClient("https://example.test/rest/v1", { fetch: async (input, options) => {
    const url = new URL(input);
    assert.equal(options.method, "GET");
    assert.equal(url.pathname, "/rest/v1/weekly_letters");
    assert.equal(url.searchParams.get("week_of"), `in.(${weeks.join(",")})`);
    assert.equal(url.searchParams.get("limit"), "2");
    assert.equal(url.searchParams.get("order"), "week_of.desc");
    assert.equal(url.searchParams.has("user_id"), false);
    return Response.json([...records, { week_of: "2026-11-22" }]);
  } });
  const { fetchWeeklyLetters } = createLoader({
    "@/lib/supabase/client": { createSupabaseBrowserClient: () => client },
    "@/lib/weekly-letters": { ...load("lib/weekly-letters.ts"), getWeeklyLetterWeeks: () => weeks },
  })("lib/weekly-letter-account.ts");
  assert.deepEqual(await fetchWeeklyLetters(), records);
});

test("scheduled retention deletes only expired letter rows, preserving both editions, read status, and future claims", async () => {
  let rows = [
    { user_id: "one", week_of: "2026-12-06", read_at: null },
    { user_id: "one", week_of: "2026-11-29", read_at: "2026-11-30T12:00:00Z" },
    { user_id: "one", week_of: "2026-11-22", read_at: null },
    { user_id: "one", week_of: "2026-11-30", read_at: null },
    { user_id: "two", week_of: "2026-11-15", read_at: null },
    { user_id: "two", week_of: "2026-12-13", claim_token: "future-lease" },
  ];
  const preserved = structuredClone(rows.filter((row) => ["2026-12-06", "2026-11-29", "2026-12-13"].includes(row.week_of)));
  const requests = [];
  const client = new PostgrestClient("https://example.test/rest/v1", { fetch: async (input, options) => {
    const url = new URL(input);
    requests.push([options.method, url.pathname]);
    if (options.method === "DELETE") {
      assert.equal(url.pathname, "/rest/v1/weekly_letters");
      assert.deepEqual(url.searchParams.getAll("week_of"), ["lt.2026-12-06", "neq.2026-11-29"]);
      assert.equal(url.searchParams.has("read_at"), false);
      rows = rows.filter((row) => !(row.week_of < "2026-12-06" && row.week_of !== "2026-11-29"));
      return new Response(null, { status: 204 });
    }
    assert.equal(url.pathname, "/rest/v1/rpc/claim_weekly_letters");
    return Response.json([]);
  } });
  const { dispatchWeeklyLetters } = load("lib/server/weekly-letters.ts");
  const edition = { weekOf: "2026-12-06", start: "2026-11-29" };
  assert.deepEqual(await dispatchWeeklyLetters(client, edition), { delivered: 0, failed: 0 });
  assert.deepEqual(rows, preserved);
  assert.deepEqual(requests.slice(0, 2), [["DELETE", "/rest/v1/weekly_letters"], ["POST", "/rest/v1/rpc/claim_weekly_letters"]]);
  await dispatchWeeklyLetters(client, edition);
  assert.deepEqual(rows, preserved);
});

test("cleanup failure stops delivery so the scheduler can retry instead of silently accumulating an archive", async () => {
  let requests = 0;
  const client = new PostgrestClient("https://example.test/rest/v1", { fetch: async (input, options) => {
    requests++;
    assert.equal(options.method, "DELETE");
    assert.equal(new URL(input).pathname, "/rest/v1/weekly_letters");
    return Response.json({ message: "Storage unavailable" }, { status: 503 });
  } });
  const { dispatchWeeklyLetters } = load("lib/server/weekly-letters.ts");
  await assert.rejects(dispatchWeeklyLetters(client, { weekOf: "2026-12-06", start: "2026-11-29" }));
  assert.equal(requests, 1);
});

function inboxFixture() {
  let weeks = ["2026-11-29", "2026-11-22"];
  let accountId = "one";
  let offline = false;
  let refreshTimer;
  const letter = (week_of, subject) => ({ week_of, subject, paragraphs: ["A saved reflection."],
    delivered_at: `${week_of}T12:00:00Z`, read_at: `${week_of}T13:00:00Z` });
  let records = [letter(weeks[0], "Current subject"), letter(weeks[1], "Previous subject"), letter("2026-11-15", "Expired subject")];
  const client = new PostgrestClient("https://example.test/rest/v1", { fetch: async () => offline
    ? Response.json({ message: "Offline" }, { status: 503 }) : Response.json(records) });
  const state = [];
  const refs = [];
  let cursor = 0;
  let refCursor = 0;
  let initialize;
  const { WeeklyLetterInbox } = createLoader({
    react: { ...React,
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
        return [state[index], (value) => { state[index] = typeof value === "function" ? value(state[index]) : value; }];
      },
    },
    "@/lib/account-data": { getCurrentAccount: async () => accountId ? { id: accountId } : null },
    "@/lib/supabase/client": { createSupabaseBrowserClient: () => client },
    "@/lib/weekly-letters": { ...load("lib/weekly-letters.ts"), getWeeklyLetterWeeks: () => weeks },
  })("components/weekly-letter-inbox.tsx");
  const browserWindow = Object.assign(new EventTarget(), {
    setInterval: (callback) => { refreshTimer = callback; }, clearInterval: () => { refreshTimer = undefined; },
  });
  const browserDocument = Object.assign(new EventTarget(), { hidden: false });
  globalThis.window = browserWindow;
  globalThis.document = browserDocument;
  const render = () => { cursor = 0; refCursor = 0; return renderToStaticMarkup(WeeklyLetterInbox()); };
  render();
  const cleanup = initialize();
  return {
    render,
    tick: async () => { refreshTimer(); await new Promise(setImmediate); },
    advance: () => { weeks = ["2026-12-06", "2026-11-29"]; offline = true; },
    switchAccount: () => { accountId = "two"; records = [{ ...letter(weeks[0], "Other account subject"), read_at: null }]; },
    signOut: () => { accountId = null; },
    cleanup: () => { cleanup(); delete globalThis.window; delete globalThis.document; },
  };
}

test("an open inbox drops expired letters after rollover even if the refresh is offline", async () => {
  const fixture = inboxFixture();
  try {
    await new Promise(setImmediate);
    assert.match(fixture.render(), /Current subject/);
    assert.match(fixture.render(), /Previous subject/);
    assert.doesNotMatch(fixture.render(), /Expired subject|Load older letters/);
    fixture.advance();
    await fixture.tick();
    const html = fixture.render();
    assert.match(html, /No letter for this week yet/);
    assert.match(html, /Last week.*Current subject/);
    assert.doesNotMatch(html, /Previous subject|Expired subject/);
  } finally { fixture.cleanup(); }
});

test("refreshing another account never carries over letter content or its read status", async () => {
  const fixture = inboxFixture();
  try {
    await new Promise(setImmediate);
    assert.match(fixture.render(), /You&#x27;ve read this letter/);
    fixture.switchAccount();
    await fixture.tick();
    const html = fixture.render();
    assert.match(html, /Other account subject.*Unread|Unread.*Other account subject/);
    assert.doesNotMatch(html, /You&#x27;ve read this letter|Current subject|Previous subject/);
    fixture.signOut();
    await fixture.tick();
    assert.match(fixture.render(), /Sign in to read your private letters/);
    assert.doesNotMatch(fixture.render(), /Other account subject/);
  } finally { fixture.cleanup(); }
});
