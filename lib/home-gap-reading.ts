import { getCheckInById, getCheckIns, updateCheckIn } from "@/lib/alignment";
import { getJournalEntries } from "@/lib/journal-storage";
import { getGuideConversations } from "@/lib/guide-storage";
import { getOnboardingProfile } from "@/lib/onboarding-storage";
import { getCurrentAccount, saveCheckInToAccount } from "@/lib/account-data";
import { buildHomeAlignmentContext, cleanHomeGapReading } from "@/lib/home-alignment";
import type { HomeAlignmentContext } from "@/lib/home-alignment";

export function getHomeGapSnapshot() {
  return buildHomeAlignmentContext(
    getCheckIns(), getJournalEntries(), getOnboardingProfile(), getGuideConversations(),
  );
}

export async function loadHomeGapReading(context: HomeAlignmentContext, signal: AbortSignal) {
  const user = await getCurrentAccount();
  if (!user) throw new Error("Sign in to view your reflection.");
  const assertCurrent = async () => {
    const current = await getCurrentAccount();
    const snapshot = getHomeGapSnapshot();
    if (signal.aborted || current?.id !== user.id || snapshot.signature !== context.signature ||
      snapshot.resultId !== context.resultId)
      throw new DOMException("The reflection context changed.", "AbortError");
  };
  await assertCurrent();
  if (!context.goalId || !context.resultId) throw new Error("Complete a check-in to begin.");
  const saved = getCheckInById(context.resultId)?.aiHomeGap;
  let reading = saved?.signature === context.signature ? cleanHomeGapReading(saved, context) : null;
  const cached = Boolean(reading);
  if (reading && !saved?.pendingAccountSave) return reading;
  if (!reading) {
    const response = await fetch("/api/alignment-note", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(context), signal,
    });
    const payload = await response.json();
    reading = response.ok && payload.enabled ? cleanHomeGapReading(payload, context) : null;
  }
  if (!reading) throw new Error("Your reflection is unavailable right now.");
  await assertCurrent();
  const latest = getCheckInById(context.resultId);
  if (!latest) throw new DOMException("The check-in was removed.", "AbortError");
  const aiHomeGap = {
    signature: context.signature, ...reading,
    generatedAt: cached ? saved!.generatedAt : new Date().toISOString(),
  };
  try {
    await saveCheckInToAccount({ ...latest, aiHomeGap }, user.id);
    await assertCurrent();
    updateCheckIn({ ...getCheckInById(latest.id)!, aiHomeGap });
  } catch (error) {
    await assertCurrent();
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    // Keep verified output through a save failure, without paying to generate it again.
    updateCheckIn({ ...getCheckInById(latest.id)!, aiHomeGap: { ...aiHomeGap, pendingAccountSave: true } });
  }
  return reading;
}
