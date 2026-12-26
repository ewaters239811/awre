import { test } from "node:test";
import assert from "node:assert/strict";
import { PostgrestClient } from "@supabase/postgrest-js";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { browserStorage, createLoader } from "./load-module.mjs";

const load = createLoader();
const { buildResult } = load("lib/alignment.ts");
const { migrateManifestations } = load("lib/manifestations.ts");
const { getBlockingCheckIn, mergeCheckInAction, isActionComplete } = load("lib/check-in-actions.ts");
const { buildPatternAnalysisContext } = load("lib/pattern-analysis.ts");
const profile = migrateManifestations({
  ...load("lib/onboarding-storage.ts").createEmptyOnboardingProfile(),
  primaryGoal: "Share meaningful work", createdAt: "2026-11-01", updatedAt: "2026-11-01",
});
const goal = profile.manifestations.goals[0];
const record = {
  ...buildResult({ manifestationId: goal.id, thinkingScore: 7, willingScore: 4, feelingScore: 6,
    dominantThought: "", avoidedAction: "", currentFeeling: "", highestBeingChoice: "", checkInJournal: "I keep polishing instead of sharing." }),
  id: "check-one", createdAt: "2026-12-01T12:00:00Z", requiresAction: true,
};
const analysis = { title: "Preparation may be replacing sharing.", reason: "Your writing returns to polishing.", nextMove: "Send one small draft.", nextDetail: "Choose one paragraph and send it to a trusted reader." };
const action = { title: analysis.nextMove, detail: analysis.nextDetail, source: "patterns", assignedAt: "2026-12-01T12:01:00Z", patternSignature: "saved-pattern" };

test("Home points to unfinished follow-through instead of announcing a completed day", () => {
  const { getHomeNextAction } = load("lib/home-alignment.ts");
  assert.equal(getHomeNextAction({ hasFocus: true, checkedIn: false, readToday: false, meditated: false, pendingAction: true }).label, "Complete your action");
  assert.equal(getHomeNextAction({ hasFocus: true, checkedIn: true, readToday: true, meditated: true, pendingAction: true }).kind, "action");
  assert.equal(getHomeNextAction({ hasFocus: true, checkedIn: true, readToday: true, meditated: true, pendingAction: false }).kind, "complete");
});

test("the gate is goal-specific, survives a new day, and never creates a legacy backlog", () => {
  assert.equal(getBlockingCheckIn([{ ...record, requiresAction: undefined }], goal.id), null);
  assert.equal(getBlockingCheckIn([record], "another-goal"), null);
  assert.equal(getBlockingCheckIn([record], goal.id, record.id), null);
  assert.equal(getBlockingCheckIn([record], goal.id).id, record.id);
  assert.equal(getBlockingCheckIn([{ ...record, gapAction: action }], goal.id).id, record.id);
  const complete = { ...record, gapAction: { ...action, completedAt: "2026-12-02T12:00:00Z" } };
  assert.equal(getBlockingCheckIn([complete], goal.id), null);
  assert.equal(isActionComplete({ ...record, gapAction: { ...action, completedAt: "not-a-date" } }), false);
  assert.equal(getBlockingCheckIn([complete, { ...record, id: "older", createdAt: "2026-11-30" }], goal.id).id, "older");
});

test("partial or outdated updates cannot replace an assigned action or remove completion", () => {
  const completed = { ...action, completedAt: "2026-12-02T12:00:00Z" };
  assert.deepEqual(mergeCheckInAction(completed, undefined), completed);
  assert.deepEqual(mergeCheckInAction(completed, action), completed);
  assert.deepEqual(mergeCheckInAction(action, completed), completed);
  assert.deepEqual(mergeCheckInAction(completed, { ...action, assignedAt: "2026-12-03T12:00:00Z", title: "A replacement" }), completed);
});

function fixture() {
  const storage = browserStorage();
  let accountId = "account-one";
  let failSave = false;
  let failGeneration = false;
  let generationCalls = 0;
  let writes = 0;
  let beforePatch;
  const records = new Map([[record.id, structuredClone(record)]]);
  let modules;
  const client = new PostgrestClient("https://example.test/rest/v1", { fetch: async (input, options) => {
    const url = new URL(input);
    assert.equal(url.pathname, "/rest/v1/check_ins");
    assert.equal(options.method, "PATCH");
    const id = url.searchParams.get("id").slice(3);
    const expected = JSON.parse(url.searchParams.get("data").slice(3));
    const current = records.get(id);
    if (beforePatch) { const callback = beforePatch; beforePatch = undefined; callback(current); }
    if (failSave) return Response.json({ message: "Connection lost", code: "OFFLINE" }, { status: 503 });
    if (JSON.stringify(expected) !== JSON.stringify(records.get(id)))
      return Response.json([]);
    const next = JSON.parse(options.body).data;
    records.set(id, structuredClone(next));
    writes++;
    return Response.json([{ data: next }]);
  } });
  modules = createLoader({
    "@/lib/account-data": {
      getCurrentAccount: async () => accountId ? { id: accountId } : null,
      fetchRemoteCheckInById: async (id) => accountId === "account-one" ? structuredClone(records.get(id) ?? null) : null,
    },
    "@/lib/supabase/client": { createSupabaseBrowserClient: () => client },
    "@/lib/pattern-reading": {
      getPatternAnalysisSnapshot: () => buildPatternAnalysisContext(modules("lib/alignment.ts").getCheckIns(), [], [], modules("lib/onboarding-storage.ts").getOnboardingProfile()),
      loadPatternReading: async () => { generationCalls++; if (failGeneration) throw new Error("Service unavailable"); return { analysis, saved: true }; },
    },
  });
  modules("lib/onboarding-storage.ts").saveOnboardingProfile(profile);
  const alignment = modules("lib/alignment.ts");
  alignment.replaceCheckIns([record]);
  return {
    records, alignment, modules,
    ...modules("lib/check-in-action-account.ts"),
    setAccount: (value) => { accountId = value; },
    failSaving: (value) => { failSave = value; },
    failPreparing: (value) => { failGeneration = value; },
    beforePatch: (callback) => { beforePatch = callback; },
    get generationCalls() { return generationCalls; },
    get writes() { return writes; },
    cleanup: storage.cleanup,
  };
}

test("Patterns guidance becomes one saved action; reloads and refreshed readings cannot replace it", async () => {
  const env = fixture();
  try {
    const first = await env.prepareCheckInAction(record.id, new AbortController().signal);
    assert.equal(first.title, analysis.nextMove);
    assert.equal(first.detail, analysis.nextDetail);
    assert.equal(first.source, "patterns");
    assert.equal(env.generationCalls, 1);
    assert.deepEqual(env.records.get(record.id).gapAction, first);
    assert.deepEqual(env.alignment.getCheckInById(record.id).gapAction, first);
    const second = await env.prepareCheckInAction(record.id, new AbortController().signal, { analysis: { ...analysis, nextMove: "A different task" }, signature: "changed" });
    assert.deepEqual(second, first);
    assert.equal(env.generationCalls, 1);
    assert.equal(env.writes, 1);
    const done = await env.completeCheckInAction(record.id, first.assignedAt);
    assert.ok(done.completedAt);
    assert.equal(getBlockingCheckIn(env.alignment.getCheckIns(), goal.id), null);
    const again = await env.completeCheckInAction(record.id, first.assignedAt);
    assert.equal(again.completedAt, done.completedAt);
    assert.equal(env.writes, 2);
  } finally { env.cleanup(); }
});

test("a supplied current Patterns reading is reused without a second model request", async () => {
  const env = fixture();
  try {
    const context = buildPatternAnalysisContext([record], [], [], profile);
    await env.prepareCheckInAction(record.id, new AbortController().signal, { analysis, signature: context.signature });
    assert.equal(env.generationCalls, 0);
  } finally { env.cleanup(); }
});

test("a compare-and-set retry preserves a concurrent reading and adopts an action assigned by another device", async () => {
  const env = fixture();
  try {
    env.beforePatch((current) => { current.aiAlignment = { summary: "A concurrent reading" }; });
    const first = await env.prepareCheckInAction(record.id, new AbortController().signal);
    assert.equal(env.records.get(record.id).aiAlignment.summary, "A concurrent reading");
    env.records.get(record.id).gapAction.completedAt = "2026-12-02T13:00:00Z";
    await env.prepareCheckInAction(record.id, new AbortController().signal);
    assert.equal(env.alignment.getCheckInById(record.id).gapAction.completedAt, "2026-12-02T13:00:00Z");
    assert.equal(getBlockingCheckIn(env.alignment.getCheckIns(), goal.id), null);
    assert.equal(env.records.get(record.id).gapAction.assignedAt, first.assignedAt);
  } finally { env.cleanup(); }
});

test("generation and save failures leave the gate closed; a chosen action provides a non-AI recovery path", async () => {
  const env = fixture();
  try {
    env.failPreparing(true);
    await assert.rejects(env.prepareCheckInAction(record.id, new AbortController().signal));
    assert.equal(env.records.get(record.id).gapAction, undefined);
    assert.ok(getBlockingCheckIn(env.alignment.getCheckIns(), goal.id));
    await assert.rejects(env.chooseCheckInAction(record.id, " "));
    await assert.rejects(env.chooseCheckInAction(record.id, "x".repeat(201)));
    const chosen = await env.chooseCheckInAction(record.id, "Send one paragraph to a reader.");
    assert.equal(chosen.source, "chosen");
    env.failSaving(true);
    await assert.rejects(env.completeCheckInAction(record.id, chosen.assignedAt));
    assert.equal(env.alignment.getCheckInById(record.id).gapAction.completedAt, undefined);
    assert.ok(getBlockingCheckIn(env.alignment.getCheckIns(), goal.id));
    env.failSaving(false);
    await env.completeCheckInAction(record.id, chosen.assignedAt);
    assert.equal(getBlockingCheckIn(env.alignment.getCheckIns(), goal.id), null);
  } finally { env.cleanup(); }
});

test("cancelled generation, a changed account, or a changed goal cannot update the current browser", async () => {
  for (const change of ["cancel", "account", "goal"]) {
    const env = fixture();
    try {
      const controller = new AbortController();
      if (change === "cancel") controller.abort();
      if (change === "account") env.beforePatch(() => env.setAccount("account-two"));
      if (change === "goal") env.beforePatch(() => env.modules("lib/onboarding-storage.ts").saveOnboardingProfile({ ...profile, manifestations: { ...profile.manifestations, primaryGoalId: null } }));
      await assert.rejects(env.prepareCheckInAction(record.id, controller.signal), { name: "AbortError" });
      assert.equal(env.alignment.getCheckInById(record.id).gapAction, undefined, change);
    } finally { env.cleanup(); }
  }
});

test("assigned actions do not churn Patterns; completion becomes self-reported evidence", () => {
  const original = buildPatternAnalysisContext([record], [], [], profile);
  const assigned = buildPatternAnalysisContext([{ ...record, gapAction: action }], [], [], profile);
  const completed = buildPatternAnalysisContext([{ ...record, gapAction: { ...action, completedAt: "2026-12-02T13:00:00Z" } }], [], [], profile);
  assert.equal(original.signature, assigned.signature);
  assert.notEqual(original.signature, completed.signature);
  assert.equal(completed.reflections[0].completedAction.title, action.title);
  assert.deepEqual(load("lib/pattern-analysis.ts").parsePatternAnalysisContext(completed), completed);
});

test("the action UI has preparation, completion, and completed states without generic advice", () => {
  const { CheckInAction } = load("components/check-in-action.tsx");
  const render = (result) => renderToStaticMarkup(React.createElement(CheckInAction, { result }));
  assert.match(render(record), /Preparing your action/);
  const ready = render({ ...record, gapAction: action });
  assert.ok(ready.includes(action.title));
  assert.match(ready, /I&#x27;ve done this/);
  const done = render({ ...record, gapAction: { ...action, completedAt: "2026-12-02T13:00:00Z" } });
  assert.match(done, /Completed/);
  assert.doesNotMatch(done, /I&#x27;ve done this/);
  assert.equal(render({ ...record, requiresAction: undefined }), "");
});

test("the next check-in page shows the pending action instead of rating sliders", () => {
  let cursor = 0;
  const initial = [{ thinkingScore: 5, willingScore: 5, feelingScore: 5 }, "", "", false, null, false, { ...record, gapAction: action }, true];
  const { default: CheckInPage } = createLoader({
    react: { ...React, useState: (value) => React.useState(cursor < initial.length ? initial[cursor++] : value) },
    "next/navigation": { useRouter: () => ({ push() {} }) },
    "@/lib/use-manifestations": { useManifestations: () => ({ primary: goal, state: {} }) },
    "@/lib/use-current-check-in-date-key": { useCurrentCheckInDateKey: () => "2026-12-02" },
  })("app/check-in/page.tsx");
  const html = renderToStaticMarkup(React.createElement(CheckInPage));
  assert.match(html, /Finish your last step/);
  assert.ok(html.includes(action.title));
  assert.doesNotMatch(html, /role="slider"|See My Alignment/);
});
