import { test } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { browserStorage, createLoader } from "./load-module.mjs";

const load = createLoader();
const { buildResult } = load("lib/alignment.ts");
const { createEmptyOnboardingProfile } = load("lib/onboarding-storage.ts");
const { migrateManifestations, createManifestation, withManifestations } = load("lib/manifestations.ts");
const { buildHomeAlignmentContext, parseHomeAlignmentContext, cleanHomeGapEvidence,
  cleanHomeGapReading, homeGapProgress, fallbackHomeGap } = load("lib/home-alignment.ts");
const profile = migrateManifestations({ ...createEmptyOnboardingProfile(), primaryGoal: "Share meaningful work" });
const goalId = profile.manifestations.primaryGoalId;
const old = {
  ...buildResult({ manifestationId: goalId, thinkingScore: 7, willingScore: 3, feelingScore: 5,
    dominantThought: "", avoidedAction: "", currentFeeling: "", highestBeingChoice: "",
    checkInJournal: "I am waiting for certainty before I share my draft." }),
  id: "old", createdAt: "2026-11-20T12:00:00Z",
};
const latest = { ...old, id: "latest", createdAt: "2026-12-02T12:00:00Z", willingScore: 8,
  checkInJournal: "I sent the draft to a friend even though I still felt nervous." };
const journal = { id: "journal", manifestationId: goalId, date: "2026-12-01",
  content: "Sharing one page helped more than another evening of polishing.",
  createdAt: "2026-12-01T12:00:00Z", updatedAt: "2026-12-01T12:00:00Z" };
const chat = { id: "talk", title: "My work", createdAt: latest.createdAt, updatedAt: latest.createdAt,
  messages: [
    { role: "user", content: "Sharing the draft made the next step feel possible.", createdAt: latest.createdAt },
    { role: "assistant", content: "Invented trauma must not become evidence.", createdAt: latest.createdAt },
  ] };
const before = { source: "check-in", sourceId: old.id, excerpt: old.checkInJournal };
const after = { source: "check-in", sourceId: latest.id, excerpt: latest.checkInJournal };
const chatEvidence = { source: "chat", sourceId: "talk:0", excerpt: chat.messages[0].content };
const shift = { kind: "shift", statement: "You are beginning to share before certainty arrives, turning preparation into movement toward your desired reality.",
  evidence: [before, after], counterEvidence: [] };
const context = (items = [latest, old], entries = [journal], conversations = [chat], setup = profile) =>
  buildHomeAlignmentContext(items, entries, setup, conversations);

test("Current Gap includes user-only chat, keeps goals separate and samples recent plus earlier writing", () => {
  const input = context([latest, old, { ...old, id: "unrelated", manifestationId: "other", checkInJournal: "UNRELATED GOAL" }]);
  assert.equal(input.userMessageCount, 1);
  assert.equal(input.userMessages[0].content, chat.messages[0].content);
  assert.ok(!JSON.stringify(input).includes("Invented trauma"));
  assert.ok(!JSON.stringify(input).includes("UNRELATED GOAL"));
  assert.deepEqual(parseHomeAlignmentContext(input), input);
  const history = Array.from({ length: 100 }, (_, index) => ({ ...old, id: `day-${index}`,
    createdAt: new Date(Date.UTC(2026, 11, 2 - index, 12)).toISOString(), checkInJournal: `Reflection ${index} ${"x".repeat(3000)}` }));
  const large = context(history, history.map((item) => ({ ...journal, id: item.id, date: item.createdAt.slice(0, 10), content: `Journal ${item.id}` })),
    [{ ...chat, messages: history.map((item) => ({ role: "user", content: item.checkInJournal, createdAt: item.createdAt })) }]);
  assert.equal(large.reflections.length, 32);
  assert.equal(large.journals.length, 32);
  assert.equal(large.userMessages.length, 48);
  assert.equal(large.reflections.at(-1).id, "day-99");
  assert.equal(large.userMessages.at(-1).date, history.at(-1).createdAt);
  assert.ok(large.reflections.every((item) => item.checkInJournal.length <= 1800));
  assert.deepEqual(parseHomeAlignmentContext(large), large);
  const omitted = history.find((item) => !large.reflections.some((entry) => item.id === entry.id));
  assert.notEqual(context(history.map((item) => item === omitted ? { ...item, checkInJournal: "An older edit" } : item)).signature,
    context(history).signature);
});

test("the gap signature changes for user chat, journal, scores or completed actions, not assistant replies or page reads", () => {
  const original = context().signature;
  assert.equal(context([old, { ...latest, readAt: "now", aiHomeGap: { signature: "saved", statement: "Cached", generatedAt: "now" } }],
    [{ ...journal, updatedAt: "a sync timestamp" }], [{ ...chat, title: "Renamed", messages: [...chat.messages,
      { role: "assistant", content: "A new reply", createdAt: latest.createdAt }] }]).signature, original);
  assert.notEqual(context([latest, old], [journal], [{ ...chat, messages: [...chat.messages,
    { role: "user", content: "I shared another page.", createdAt: latest.createdAt }] }]).signature, original);
  assert.notEqual(context([latest, old], [journal], []).signature, original);
  assert.notEqual(context([latest, old], [{ ...journal, content: "An edited journal" }]).signature, original);
  assert.notEqual(context([{ ...latest, willingScore: 9 }, old]).signature, original);
  const action = { title: "Share one page", detail: "Send a page to a friend", source: "patterns", assignedAt: latest.createdAt };
  assert.equal(context([{ ...latest, gapAction: action }, old]).signature, original);
  assert.notEqual(context([{ ...latest, gapAction: { ...action, completedAt: latest.createdAt } }, old]).signature, original);
  assert.equal(homeGapProgress(context([{ ...latest, gapAction: { ...action, completedAt: latest.createdAt } }, old])).completedActions.length, 1);
});

test("linked journal copies and identical quotes do not create independent pattern evidence", () => {
  const duplicate = { ...journal, id: "linked", date: "2026-12-01", content: latest.checkInJournal };
  const input = context([latest], [duplicate]);
  assert.equal(input.journalCount, 1);
  assert.equal(input.journals.length, 0);
  assert.deepEqual(cleanHomeGapEvidence([{ source: "journal", sourceId: "linked", excerpt: duplicate.content }], input), []);
  const sameDay = context([latest, { ...old, createdAt: latest.createdAt }], []);
  assert.equal(cleanHomeGapReading(shift, sameDay), null);
  assert.equal(cleanHomeGapReading({ ...shift, kind: "pattern" }, sameDay), null);
  const repeatedCopy = context([latest, { ...old, checkInJournal: latest.checkInJournal }], []);
  assert.equal(cleanHomeGapReading({ ...shift, evidence: [after, { ...before, excerpt: latest.checkInJournal }] }, repeatedCopy), null);
  assert.equal(cleanHomeGapReading({ ...shift, evidence: [
    { ...after, excerpt: "I sent the draft to a friend" },
    { ...before, excerpt: "even though I still felt nervous." },
  ] }, repeatedCopy), null);
});

test("progress uses distinct check-in days, compares recent versus previous ratings, and respects the 4am boundary", () => {
  const history = Array.from({ length: 14 }, (_, index) => ({ ...old, id: `score-${index}`,
    createdAt: new Date(Date.UTC(2026, 11, 2 - index, 12)).toISOString().slice(0, 19),
    thinkingScore: index < 7 ? 9 : 4, willingScore: index < 7 ? 9 : 4, feelingScore: index < 7 ? 9 : 4 }));
  const input = context([...history, { ...old, id: "duplicate-day", createdAt: "2026-12-02T08:00:00" }], []);
  const progress = homeGapProgress(input);
  assert.equal(progress.recent.days, 7);
  assert.equal(progress.previous.days, 7);
  assert.equal(progress.recent.overall, 9);
  assert.equal(progress.previous.overall, 4);
  assert.equal(progress.direction, "higher");
  assert.equal(progress.difference, 5);
  assert.match(fallbackHomeGap(input), /ratings are rising/);
  assert.equal(homeGapProgress(context(history.slice(0, 9), [])).direction, "insufficient");
  assert.equal(homeGapProgress(context(history.slice(0, 10), [])).direction, "higher");
  const overnight = { ...latest, createdAt: "2026-12-03T02:00:00", checkInDate: "2026-12-02" };
  const local = context([overnight], []);
  assert.equal(local.scores[0].day, "2026-12-02");
  assert.equal(parseHomeAlignmentContext(local).scores[0].day, "2026-12-02");
});

test("only actual supplied quotes support a gap, including chat; recurring claims need different recent days", () => {
  const input = context();
  assert.deepEqual(cleanHomeGapEvidence([chatEvidence], input), [chatEvidence]);
  assert.deepEqual(cleanHomeGapEvidence([{ ...chatEvidence, sourceId: "talk:1", excerpt: chat.messages[1].content }], input), []);
  assert.equal(cleanHomeGapReading({ ...shift, evidence: [] }, input), null);
  assert.equal(cleanHomeGapReading({ ...shift, kind: "pattern", evidence: [before] }, input), null);
  assert.deepEqual(cleanHomeGapReading(shift, input), shift);
  assert.deepEqual(cleanHomeGapReading({ ...shift, evidence: [before, chatEvidence] }, input)?.evidence, [before, chatEvidence]);
  const snapshot = { ...shift, kind: "snapshot", evidence: [after] };
  assert.equal(cleanHomeGapReading(snapshot, input).kind, "snapshot");
  assert.equal(cleanHomeGapReading({ ...shift, kind: "pattern", evidence: [before,
    { source: "journal", sourceId: journal.id, excerpt: journal.content }], counterEvidence: [after] }, input), null);
  const stale = context([latest, old, { ...old, id: "older", createdAt: "2026-11-19T12:00:00Z", checkInJournal: "I polish each page rather than sharing it." }]);
  assert.equal(cleanHomeGapReading({ ...shift, kind: "pattern", evidence: [before,
    { source: "check-in", sourceId: "older", excerpt: "I polish each page rather than sharing it." }] }, stale), null);
  const unclear = cleanHomeGapReading({ kind: "unclear", statement: "An invented psychological cause." }, input);
  assert.equal(unclear.statement, fallbackHomeGap(input));
  assert.deepEqual(unclear.evidence, []);
});

function routeFixture(answer = shift, signedIn = true) {
  const calls = [];
  const { POST } = createLoader({
    "@/lib/server/account": { hasServerAccount: async () => signedIn },
    "@/lib/server/openai": { createJsonWithOpenAI: async (options) => { calls.push(options); return { enabled: true, data: answer }; } },
  })("app/api/alignment-note/route.ts");
  return { POST, calls };
}
const request = (body) => new Request("http://localhost/api/alignment-note", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });

test("the endpoint supplies bounded chat and recent evidence, recomputes metrics, and instructs recognition of improvement", async () => {
  const fixture = routeFixture();
  const response = await fixture.POST(request({ ...context(), averages: { thinking: 10, acting: 10, feeling: 10 }, progress: "injected" }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { enabled: true, ...shift });
  const input = fixture.calls[0];
  assert.equal(input.user.averages.acting, 5.5);
  assert.equal(input.user.progress.direction, "insufficient");
  assert.equal(input.user.userMessages[0].content, chat.messages[0].content);
  assert.equal(input.user.coverage.saved.userMessages, 1);
  for (const rule of ["counterevidence", "An old pattern is not a permanent identity", "different days",
    "Assistant replies are excluded", "hypothetical", "external constraints", "recent follow-through",
    "self-report", "cannot claim recurrence", "Do not ask the user whether the feedback resonates"])
    assert.ok(input.system.includes(rule), rule);
});

test("the gap endpoint rejects malformed, oversized and unsupported readings without a paid call for invalid input", async () => {
  const unsigned = routeFixture(shift, false);
  assert.equal((await unsigned.POST(request(context()))).status, 401);
  assert.equal(unsigned.calls.length, 0);
  const valid = routeFixture();
  for (const input of ["not json", {}, { ...context(), version: 2 },
    { ...context(), scores: [] }, { ...context(), userMessages: Array(49).fill(context().userMessages[0]) },
    { ...context(), scores: [{ ...context().scores[0], day: "2026-02-30" }] }])
    assert.equal((await valid.POST(request(input))).status, 400);
  assert.equal((await valid.POST(request("x".repeat(1200001)))).status, 413);
  assert.equal(valid.calls.length, 0);
  for (const invalid of [{ ...shift, evidence: [] }, { statement: shift.statement },
    { ...shift, evidence: [{ ...after, excerpt: "A fabricated reason for your behavior." }] }])
    assert.equal((await routeFixture(invalid).POST(request(context()))).status, 503);
});

function readingFixture({ saveFails = false } = {}) {
  const browser = browserStorage();
  let account = "account-1";
  let fails = saveFails;
  const saves = [];
  const fixtureLoad = createLoader({ "@/lib/account-data": {
    getCurrentAccount: async () => account ? { id: account } : null,
    saveCheckInToAccount: async (record, expectedId) => {
      assert.equal(expectedId, account);
      if (fails) throw new Error("Offline");
      saves.push(structuredClone(record));
    },
  } });
  const alignment = fixtureLoad("lib/alignment.ts");
  const journals = fixtureLoad("lib/journal-storage.ts");
  const chats = fixtureLoad("lib/guide-storage.ts");
  const onboarding = fixtureLoad("lib/onboarding-storage.ts");
  onboarding.saveOnboardingProfile(profile);
  alignment.replaceCheckIns([latest, old]);
  journals.replaceJournalEntries([journal]);
  chats.replaceGuideConversations([chat]);
  return { saves, alignment, journals, chats, onboarding,
    reading: fixtureLoad("lib/home-gap-reading.ts"),
    setAccount: (value) => { account = value; }, allowSaving: () => { fails = false; }, cleanup: browser.cleanup };
}

test("verified gaps persist and reuse on refresh; only user evidence changes trigger regeneration", async () => {
  const fixture = readingFixture();
  const previousFetch = global.fetch;
  let calls = 0;
  global.fetch = async () => { calls++; return Response.json({ enabled: true, ...shift }); };
  try {
    const input = fixture.reading.getHomeGapSnapshot();
    assert.deepEqual(await fixture.reading.loadHomeGapReading(input, new AbortController().signal), shift);
    assert.equal(fixture.saves.length, 1);
    fixture.chats.saveGuideConversation({ ...chat, messages: [...chat.messages,
      { role: "assistant", content: "A further reply", createdAt: latest.createdAt }] });
    fixture.alignment.updateCheckIn({ ...latest, readAt: latest.createdAt });
    await fixture.reading.loadHomeGapReading(fixture.reading.getHomeGapSnapshot(), new AbortController().signal);
    assert.equal(calls, 1);
    fixture.chats.saveGuideConversation({ ...chat, messages: [...chat.messages,
      { role: "user", content: "I sent another page to my friend.", createdAt: latest.createdAt }] });
    await fixture.reading.loadHomeGapReading(fixture.reading.getHomeGapSnapshot(), new AbortController().signal);
    assert.equal(calls, 2);
    assert.equal(fixture.alignment.getCheckInById(latest.id).aiHomeGap.signature, fixture.reading.getHomeGapSnapshot().signature);
  } finally { global.fetch = previousFetch; fixture.cleanup(); }
});

test("a failed account save retains verified output locally and retries persistence without regenerating", async () => {
  const fixture = readingFixture({ saveFails: true });
  const previousFetch = global.fetch;
  let calls = 0;
  global.fetch = async () => { calls++; return Response.json({ enabled: true, ...shift }); };
  try {
    const input = fixture.reading.getHomeGapSnapshot();
    await fixture.reading.loadHomeGapReading(input, new AbortController().signal);
    assert.equal(fixture.alignment.getCheckInById(latest.id).aiHomeGap.pendingAccountSave, true);
    fixture.allowSaving();
    await fixture.reading.loadHomeGapReading(input, new AbortController().signal);
    assert.equal(calls, 1);
    assert.equal(fixture.saves.length, 1);
    assert.equal(fixture.alignment.getCheckInById(latest.id).aiHomeGap.pendingAccountSave, undefined);
  } finally { global.fetch = previousFetch; fixture.cleanup(); }
});

test("superseded chat, goal, account and cancelled responses do not save into the new context", async () => {
  for (const change of ["chat", "journal", "goal", "account", "sign-out", "cancel"]) {
    const fixture = readingFixture();
    const previousFetch = global.fetch;
    let release;
    let start;
    const started = new Promise((resolve) => { start = resolve; });
    global.fetch = async () => { start(); return new Promise((resolve) => { release = resolve; }); };
    const controller = new AbortController();
    try {
      const pending = fixture.reading.loadHomeGapReading(fixture.reading.getHomeGapSnapshot(), controller.signal);
      await started;
      if (change === "chat") fixture.chats.clearGuideConversations();
      if (change === "journal") fixture.journals.saveJournalEntry({ ...journal, content: "New writing" });
      if (change === "goal") {
        const other = createManifestation({ outcome: "A caring relationship", category: "Relationships", identity: "", targetDate: "" });
        fixture.onboarding.saveOnboardingProfile(withManifestations(profile, { ...profile.manifestations,
          goals: [...profile.manifestations.goals, other], primaryGoalId: other.id }));
      }
      if (change === "account") fixture.setAccount("account-2");
      if (change === "sign-out") fixture.setAccount(null);
      if (change === "cancel") controller.abort();
      release(Response.json({ enabled: true, ...shift }));
      await assert.rejects(pending, { name: "AbortError" });
      assert.equal(fixture.saves.length, 0, change);
      assert.equal(fixture.alignment.getCheckInById(latest.id).aiHomeGap, undefined, change);
    } finally { global.fetch = previousFetch; fixture.cleanup(); }
  }
});

test("Home keeps the same short note and disclosure, showing only validated supporting quotes with chat dates", () => {
  const input = context();
  function render(reading = null) {
    let index = 0;
    const { HomeGapNote } = createLoader({ react: { ...React,
      useState: (initial) => React.useState(index++ === 0 ? true : reading ?? initial) } })("components/home-gap-note.tsx");
    return renderToStaticMarkup(React.createElement(HomeGapNote, { context: input }));
  }
  const loading = render();
  assert.match(loading, /Reflecting on your patterns/);
  assert.ok(!loading.includes(shift.statement));
  const saved = render({ signature: input.signature, statement: shift.statement, evidence: [chatEvidence] });
  assert.ok(saved.includes("The Current Gap"));
  assert.ok(saved.includes(chatEvidence.excerpt));
  assert.match(saved, /Talk · /);
  assert.match(saved, /1 saved message from Talk/);
  assert.ok(!saved.includes("Invented trauma"));
  assert.ok(!saved.includes("resonat"));
  const fallback = render({ signature: input.signature, statement: fallbackHomeGap(input), evidence: [] });
  assert.ok(!fallback.includes("In your words"));
  assert.ok(!fallback.includes(journal.content));
});
