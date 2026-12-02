import { getCheckInById, getCheckIns, updateCheckIn } from "@/lib/alignment";
import { getJournalEntries } from "@/lib/journal-storage";
import { getGuideConversations } from "@/lib/guide-storage";
import { getOnboardingProfile } from "@/lib/onboarding-storage";
import { getCurrentAccount, saveCheckInToAccount } from "@/lib/account-data";
import { buildPatternAnalysisContext, cleanPatternAnalysis } from "@/lib/pattern-analysis";
import type { PatternAnalysisContext } from "@/lib/pattern-analysis";

export function getPatternAnalysisSnapshot() {
  return buildPatternAnalysisContext(
    getCheckIns(), getJournalEntries(), getGuideConversations(), getOnboardingProfile(),
  );
}

export async function loadPatternReading(context: PatternAnalysisContext, signal: AbortSignal) {
  const user = await getCurrentAccount();
  if (!user) throw new Error("Sign in to view your patterns.");
  const assertCurrent = async () => {
    const currentUser = await getCurrentAccount();
    const current = getPatternAnalysisSnapshot();
    if (signal.aborted || currentUser?.id !== user.id ||
      current.signature !== context.signature || current.resultId !== context.resultId)
      throw new DOMException("The reflection context changed.", "AbortError");
  };
  await assertCurrent();
  if (!context.goal || !context.resultId) throw new Error("Complete a check-in to begin.");
  const result = getCheckInById(context.resultId);
  const saved = result?.aiPatternAnalysis;
  const cached = saved?.signature === context.signature ? cleanPatternAnalysis(saved.analysis) : null;
  if (cached && !saved?.pendingAccountSave) return { analysis: cached, saved: true };

  let analysis = cached;
  if (!analysis) {
    const response = await fetch("/api/being-analysis", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(context), signal,
    });
    const payload = await response.json();
    analysis = response.ok && payload.enabled ? cleanPatternAnalysis(payload.data) : null;
  }
  if (!analysis) throw new Error("Your reading is unavailable right now. Please try again.");
  await assertCurrent();
  const latest = getCheckInById(context.resultId);
  if (!latest) throw new DOMException("The check-in was removed.", "AbortError");
  const next = {
    ...latest,
    aiPatternAnalysis: { signature: context.signature, analysis, generatedAt: cached ? saved!.generatedAt : new Date().toISOString() },
  };
  // Save with the account first; never overwrite this browser after a goal/account switch.
  try {
    await saveCheckInToAccount(next, user.id);
    await assertCurrent();
    updateCheckIn({ ...getCheckInById(next.id)!, aiPatternAnalysis: next.aiPatternAnalysis });
    return { analysis, saved: true };
  } catch (error) {
    await assertCurrent();
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    // Retain the completed reading locally rather than pay to regenerate it after a network failure.
    updateCheckIn({ ...getCheckInById(next.id)!, aiPatternAnalysis: { ...next.aiPatternAnalysis, pendingAccountSave: true } });
    return { analysis, saved: false };
  }
}
