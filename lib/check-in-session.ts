import { buildResult, replaceCheckIns, saveCheckIn } from "@/lib/alignment";
import {
  fetchRemoteCheckIns,
  getCurrentAccount,
  saveCheckInToAccount,
  saveJournalEntryToAccount,
} from "@/lib/account-data";
import { CheckInActionRequiredError, getBlockingCheckIn } from "@/lib/check-in-actions";
import {
  createEmptyJournalEntry,
  saveJournalEntry,
} from "@/lib/journal-storage";
import type {
  CheckInDraft,
  CheckInResult,
  JournalEntry,
  ManifestationGoal,
} from "@/lib/types";

export const CHECK_IN_JOURNAL_LIMIT = 8000;

export type CheckInSession = { result: CheckInResult; journal: JournalEntry };

export function createJournalReflection({
  content,
  goalId,
  journalDate,
  existingJournal,
}: {
  content: string;
  goalId: string;
  journalDate: string;
  existingJournal: JournalEntry | null;
}): JournalEntry {
  const text = content.trim();
  if (!text)
    throw new Error("Write a little about your day before continuing.");
  if (text.length > CHECK_IN_JOURNAL_LIMIT)
    throw new Error("Please keep your entry to 8,000 characters or fewer.");
  if (
    existingJournal &&
    (existingJournal.date !== journalDate ||
      (existingJournal.manifestationId &&
        existingJournal.manifestationId !== goalId))
  )
    throw new Error(
      "This journal belongs to a different day or desired reality.",
    );
  const base = existingJournal ?? createEmptyJournalEntry(journalDate);
  return {
    ...base,
    manifestationId: goalId,
    date: journalDate,
    content: base.content.trim()
      ? `${base.content.trimEnd()}\n\n${text}`
      : text,
    updatedAt: new Date().toISOString(),
  };
}

export function createCheckInSession({
  scores,
  content,
  goal,
  innerFoundation,
  existingJournal,
  journalDate,
}: {
  scores: Pick<CheckInDraft, "thinkingScore" | "willingScore" | "feelingScore">;
  content: string;
  goal: ManifestationGoal;
  innerFoundation?: string;
  existingJournal: JournalEntry | null;
  journalDate: string;
}): CheckInSession {
  const text = content.trim();
  const journal = createJournalReflection({
    content,
    goalId: goal.id,
    journalDate,
    existingJournal,
  });
  const result = buildResult({
    ...scores,
    manifestationId: goal.id,
    desiredReality: goal.outcome,
    innerFoundation,
    checkInJournal: text,
    journalEntryId: journal.id,
    // Retain the old fields so historical records and existing consumers stay compatible.
    dominantThought: "",
    avoidedAction: "",
    currentFeeling: "",
    highestBeingChoice: "",
  });
  result.requiresAction = true;
  return { result, journal };
}

export async function saveCheckInSession(session: CheckInSession) {
  let accountId: string | undefined;
  if (session.result.requiresAction) {
    const account = await getCurrentAccount();
    if (!account) throw new Error("Please sign in to save your check-in.");
    accountId = account.id;
    const history = await fetchRemoteCheckIns();
    if ((await getCurrentAccount())?.id !== accountId)
      throw new Error("The signed-in account changed before saving.");
    replaceCheckIns(history);
    const pending = getBlockingCheckIn(history, session.result.manifestationId, session.result.id);
    if (pending) {
      throw new CheckInActionRequiredError(pending.id);
    }
  }
  // Save the writing first. A failed check-in can retry the same IDs without appending it twice.
  await saveJournalEntryToAccount(session.journal, accountId);
  if (accountId && (await getCurrentAccount())?.id !== accountId)
    throw new Error("The signed-in account changed before saving.");
  saveJournalEntry(session.journal);
  const saved = await saveCheckInToAccount(session.result, accountId);
  if (accountId && (await getCurrentAccount())?.id !== accountId)
    throw new Error("The signed-in account changed before saving.");
  saveCheckIn(saved ?? session.result);
}
