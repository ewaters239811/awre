import { getCheckInById, updateCheckIn } from "@/lib/alignment";
import { fetchRemoteCheckInById, getCurrentAccount } from "@/lib/account-data";
import { getOnboardingProfile } from "@/lib/onboarding-storage";
import { primaryManifestation } from "@/lib/manifestations";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { getPatternAnalysisSnapshot, loadPatternReading } from "@/lib/pattern-reading";
import { actionFromPattern, validCheckInAction } from "@/lib/check-in-actions";
import type { CheckInAction, CheckInResult, PatternAnalysis } from "@/lib/types";

type PatternSource = { analysis: PatternAnalysis; signature: string };

async function actionContext(id: string, signal?: AbortSignal) {
  const user = await getCurrentAccount();
  if (!user) throw new Error("Sign in to save your action.");
  const result = await fetchRemoteCheckInById(id);
  if (!result?.requiresAction) throw new Error("This check-in does not need an action.");
  const assertCurrent = async () => {
    if (signal?.aborted || (await getCurrentAccount())?.id !== user.id ||
      primaryManifestation(getOnboardingProfile())?.id !== result.manifestationId)
      throw new DOMException("The active account or desired reality changed.", "AbortError");
  };
  await assertCurrent();
  return { result, assertCurrent };
}

function updateLocal(result: CheckInResult) {
  const local = getCheckInById(result.id);
  if (local && JSON.stringify(local.gapAction) !== JSON.stringify(result.gapAction)) updateCheckIn(result);
}

// Compare-and-set protects completion and other saved fields from a concurrent reading or device.
async function saveAction(
  id: string,
  transform: (result: CheckInResult) => CheckInAction,
  assertCurrent: () => Promise<void>,
) {
  for (let attempt = 0; attempt < 3; attempt++) {
    await assertCurrent();
    const current = await fetchRemoteCheckInById(id);
    await assertCurrent();
    if (!current?.requiresAction) throw new Error("The check-in is no longer available.");
    const action = transform(current);
    if (JSON.stringify(action) === JSON.stringify(current.gapAction)) {
      updateLocal(current);
      return action;
    }
    const next = { ...current, gapAction: action };
    const { data, error } = await createSupabaseBrowserClient().from("check_ins")
      .update({ data: next }).eq("id", id).eq("data", JSON.stringify(current))
      .select("data");
    if (error) throw error;
    await assertCurrent();
    if (data?.[0]?.data) {
      updateLocal(data[0].data as CheckInResult);
      return action;
    }
  }
  throw new Error("Your check-in changed while saving. Please try again.");
}

export async function prepareCheckInAction(id: string, signal: AbortSignal, pattern?: PatternSource) {
  const { result, assertCurrent } = await actionContext(id, signal);
  const existing = validCheckInAction(result.gapAction);
  if (existing) { updateLocal(result); return existing; }
  const context = getPatternAnalysisSnapshot();
  if (context.goal?.id !== result.manifestationId)
    throw new DOMException("The desired reality changed.", "AbortError");
  const reading = pattern?.signature === context.signature
    ? pattern
    : { ...(await loadPatternReading(context, signal)), signature: context.signature };
  await assertCurrent();
  // Do not attach a response based on older writing after the source changes.
  if (getPatternAnalysisSnapshot().signature !== reading.signature)
    throw new Error("Your reflections changed. Please try again.");
  const next = actionFromPattern(reading.analysis, reading.signature);
  if (!validCheckInAction(next)) throw new Error("The action could not be prepared.");
  return saveAction(id, (current) => validCheckInAction(current.gapAction) ?? next, assertCurrent);
}

export async function chooseCheckInAction(id: string, title: string) {
  const clean = title.trim();
  if (!clean || clean.length > 200) throw new Error("Use a short action of 200 characters or fewer.");
  const { assertCurrent } = await actionContext(id);
  const next: CheckInAction = { title: clean, detail: "", source: "chosen", assignedAt: new Date().toISOString() };
  return saveAction(id, (current) => validCheckInAction(current.gapAction) ?? next, assertCurrent);
}

export async function completeCheckInAction(id: string, assignedAt: string) {
  const { assertCurrent } = await actionContext(id);
  return saveAction(id, (current) => {
    const action = validCheckInAction(current.gapAction);
    if (!action || action.assignedAt !== assignedAt)
      throw new Error("The action changed. Please refresh before marking it complete.");
    return action.completedAt ? action : { ...action, completedAt: new Date().toISOString() };
  }, assertCurrent);
}
