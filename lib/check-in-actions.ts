import type { CheckInAction, CheckInResult, PatternAnalysis } from "@/lib/types";

export const ACTION_REQUIRED_MESSAGE = "Complete your previous action before checking in again.";

export class CheckInActionRequiredError extends Error {
  constructor(public readonly checkInId: string) {
    super(ACTION_REQUIRED_MESSAGE);
    this.name = "CheckInActionRequiredError";
  }
}

export function validCheckInAction(value: CheckInAction | undefined): CheckInAction | null {
  if (!value || typeof value.title !== "string" || !value.title.trim() || value.title.length > 200 ||
    typeof value.detail !== "string" || value.detail.length > 650 ||
    !["patterns", "chosen"].includes(value.source) || !validDate(value.assignedAt)) return null;
  return value;
}

export function isActionComplete(result: CheckInResult) {
  const action = validCheckInAction(result.gapAction);
  return Boolean(action && validDate(action.completedAt));
}

export function getBlockingCheckIn(items: CheckInResult[], goalId: string | undefined, excludingId?: string) {
  if (!goalId) return null;
  return [...items].filter((item) => item.manifestationId === goalId && item.requiresAction &&
    item.id !== excludingId && !isActionComplete(item),
  ).sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id))[0] ?? null;
}

export function actionFromPattern(analysis: PatternAnalysis, signature: string): CheckInAction {
  return {
    title: analysis.nextMove, detail: analysis.nextDetail, source: "patterns",
    patternSignature: signature, assignedAt: new Date().toISOString(),
  };
}

// An assigned action stays fixed; a stale reading must never erase its completion.
export function mergeCheckInAction(stored?: CheckInAction, incoming?: CheckInAction) {
  if (!stored) return incoming;
  if (!incoming || stored.assignedAt !== incoming.assignedAt) return stored;
  return { ...stored, ...(stored.completedAt || incoming.completedAt
    ? { completedAt: stored.completedAt || incoming.completedAt } : {}) };
}

function validDate(value: unknown) {
  return typeof value === "string" && value.length > 0 && Number.isFinite(Date.parse(value));
}
