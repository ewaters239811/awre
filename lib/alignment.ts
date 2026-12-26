import type { CheckInDraft, CheckInResult, PillarName } from "@/lib/types";
import { createId } from "@/lib/id";
import { toCheckInDateKey } from "@/lib/date-key";
import { normalizePillarName } from "@/lib/pillars";
import { getOnboardingProfile } from "@/lib/onboarding-storage";
import { goalIdForRecord, primaryManifestation } from "@/lib/manifestations";
import { mergeCheckInAction } from "@/lib/check-in-actions";

const STORAGE_KEY = "aura.checkIns.v1";
export const CHECK_INS_CHANGED_EVENT = "clearpth:check-ins-changed";

type PillarScore = {
  name: PillarName;
  score: number;
};

export function buildResult(draft: CheckInDraft): CheckInResult {
  for (const score of [
    draft.thinkingScore,
    draft.willingScore,
    draft.feelingScore,
  ]) {
    if (!Number.isInteger(score) || score < 1 || score > 10)
      throw new Error("Alignment scores must be whole numbers from 1 to 10.");
  }
  const pillars: PillarScore[] = [
    { name: "Thinking", score: draft.thinkingScore },
    { name: "Doing", score: draft.willingScore },
    { name: "Feeling", score: draft.feelingScore },
  ];
  const beingScore = roundToTenth(
    (draft.thinkingScore + draft.willingScore + draft.feelingScore) / 3,
  );
  const strongestPillar = [...pillars].sort((a, b) => b.score - a.score)[0]
    .name;
  const weakestPillar = [...pillars].sort((a, b) => a.score - b.score)[0].name;

  return {
    ...draft,
    id: createId("check-in"),
    createdAt: new Date().toISOString(),
    checkInDate: toCheckInDateKey(new Date()),
    beingScore,
    stateLabel: getStateLabel(beingScore),
    strongestPillar,
    weakestPillar,
    prescription: buildPrescription(draft, weakestPillar),
  };
}

export function getStateLabel(score: number) {
  if (score < 4) return "Fragmented State";
  if (score < 6) return "Unstable State";
  if (score < 7.5) return "Awakening State";
  if (score < 9) return "Aligned State";
  return "Magnetic State";
}

export function getAllCheckIns(): CheckInResult[] {
  if (!isBrowser()) return [];

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(normalizeCheckIn) : [];
  } catch {
    return [];
  }
}

export function getCheckIns(
  goalId = primaryManifestation(getOnboardingProfile())?.id,
): CheckInResult[] {
  const profile = getOnboardingProfile();
  if (profile?.manifestations && !goalId) return [];
  return getAllCheckIns().filter(
    (item) => !goalId || goalIdForRecord(item, profile) === goalId,
  );
}

export function saveCheckIn(result: CheckInResult) {
  if (!isBrowser()) return;
  const resultDate = getCheckInDateKey(result);
  const profile = getOnboardingProfile();
  const existing = getAllCheckIns().filter(
    (item) =>
      getCheckInDateKey(item) !== resultDate ||
      goalIdForRecord(item, profile) !== goalIdForRecord(result, profile),
  );

  localStorage.setItem(STORAGE_KEY, JSON.stringify([result, ...existing]));
  emitStorageEvent(CHECK_INS_CHANGED_EVENT);
}

export function getCheckInById(id: string) {
  return getAllCheckIns().find((item) => item.id === id) ?? null;
}

export function getCheckInForDate(date: string, goalId?: string) {
  return (
    getCheckIns(goalId).find((item) => getCheckInDateKey(item) === date) ?? null
  );
}

export function getTodaysCheckIn() {
  return getCheckInForDate(toCheckInDateKey(new Date()));
}

export function getLatestCheckIn() {
  return getCheckIns()[0] ?? null;
}

export function updateCheckIn(updated: CheckInResult) {
  if (!isBrowser()) return;
  const next = getAllCheckIns().map((item) =>
    item.id === updated.id
      ? {
          ...item,
          ...updated,
          readAt: updated.readAt ?? item.readAt,
          aiQuote: updated.aiQuote ?? item.aiQuote,
          aiAlignment: updated.aiAlignment ?? item.aiAlignment,
          aiHomeGap: updated.aiHomeGap ?? item.aiHomeGap,
          aiPatternAnalysis: updated.aiPatternAnalysis ?? item.aiPatternAnalysis,
          requiresAction: updated.requiresAction || item.requiresAction || undefined,
          gapAction: mergeCheckInAction(item.gapAction, updated.gapAction),
        }
      : item,
  );
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  emitStorageEvent(CHECK_INS_CHANGED_EVENT);
}

export function clearCheckIns(goalId?: string) {
  if (isBrowser()) {
    if (goalId) {
      const profile = getOnboardingProfile();
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(
          getAllCheckIns().filter(
            (item) => goalIdForRecord(item, profile) !== goalId,
          ),
        ),
      );
    } else localStorage.removeItem(STORAGE_KEY);
    emitStorageEvent(CHECK_INS_CHANGED_EVENT);
  }
}

export function replaceCheckIns(results: CheckInResult[]) {
  if (!isBrowser()) return;
  const sorted = [...results].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(sorted.map(normalizeCheckIn)),
  );
  emitStorageEvent(CHECK_INS_CHANGED_EVENT);
}

export function getCheckInDateKey(checkIn: CheckInResult) {
  const createdAtDate = new Date(checkIn.createdAt);

  if (!Number.isNaN(createdAtDate.getTime())) {
    return toCheckInDateKey(createdAtDate);
  }

  return checkIn.checkInDate ?? toCheckInDateKey(new Date());
}

function buildPrescription(
  draft: CheckInDraft,
  weakestPillar: PillarName,
): CheckInResult["prescription"] {
  if (draft.checkInJournal) {
    return {
      thoughtCorrection:
        "Notice which thoughts support your desired reality and which deserve a second look.",
      actionStep:
        "Choose one small, realistic action that supports what you want.",
      embodimentPractice:
        "Take a few comfortable breaths and notice how you feel without needing to change it.",
      identityAffirmation:
        "I can reflect honestly and choose how I move forward.",
    };
  }
  const highestChoice =
    draft.highestBeingChoice.trim() || "one clear, honorable move";

  const byWeakest: Record<PillarName, CheckInResult["prescription"]> = {
    Thinking: {
      thoughtCorrection:
        "Replace the dominant thought with a cleaner command: I can see this clearly and choose the next true step.",
      actionStep: `Give ${highestChoice} a visible form within the next hour.`,
      embodimentPractice:
        "Stand tall, slow your breath, and let your eyes soften before making the next decision.",
      identityAffirmation:
        "I am the one who brings my mind into order before my day demands it.",
    },
    Doing: {
      thoughtCorrection:
        "Stop negotiating with avoided action; reduce it to the smallest honorable movement.",
      actionStep:
        "Take a ten-minute first pass on the action you named, before seeking more clarity.",
      embodimentPractice:
        "Put both feet on the floor, exhale fully, and move before the old pattern finishes speaking.",
      identityAffirmation:
        "I am the one who converts inner knowing into clean action.",
    },
    Feeling: {
      thoughtCorrection:
        "Let the feeling inform you without appointing it as your ruler.",
      actionStep: `Choose ${highestChoice} while carrying the feeling with steadiness.`,
      embodimentPractice:
        "Breathe into the center of the chest for ninety seconds and relax the jaw and shoulders.",
      identityAffirmation:
        "I am the one who charges my identity with faith, restraint, and presence.",
    },
  };

  return byWeakest[weakestPillar];
}

function normalizeCheckIn(checkIn: CheckInResult): CheckInResult {
  const profile = getOnboardingProfile();
  const manifestationId = goalIdForRecord(checkIn, profile);
  const goal = profile?.manifestations?.goals.find(
    (item) => item.id === manifestationId,
  );
  const strongestPillar = normalizePillarName(
    checkIn.strongestPillar as PillarName | "Willing",
  );
  const weakestPillar = normalizePillarName(
    checkIn.weakestPillar as PillarName | "Willing",
  );

  return {
    ...checkIn,
    manifestationId,
    desiredReality: checkIn.desiredReality ?? goal?.outcome,
    strongestPillar,
    weakestPillar,
  };
}

function roundToTenth(value: number) {
  return Math.round(value * 10) / 10;
}

function isBrowser() {
  return typeof window !== "undefined";
}

function emitStorageEvent(name: string) {
  window.dispatchEvent(new Event(name));
}
