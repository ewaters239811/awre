import { goalIdForRecord, primaryManifestation } from "@/lib/manifestations";
import { isActionComplete } from "@/lib/check-in-actions";
import type {
  CheckInResult,
  GuideConversation,
  JournalEntry,
  OnboardingProfile,
  PatternAnalysis,
} from "@/lib/types";

export const PATTERN_CONTEXT_VERSION = 1;
const MAX_SCORES = 5000;
const MAX_REFLECTIONS = 32;
const MAX_JOURNALS = 32;
const MAX_MESSAGES = 48;

type Score = { id: string; date: string; thinking: number; acting: number; feeling: number };
type Reflection = {
  id: string; date: string; thought: string; action: string;
  feelingText: string; choice: string; journal: string;
  completedAction?: { title: string; detail: string; completedAt: string };
};
type Journal = { id: string; date: string; content: string; action: string; completed: boolean };
type ChatMessage = { id: string; date: string; content: string };

export type PatternAnalysisContext = {
  version: number;
  signature: string;
  resultId: string | null;
  goal: { id: string; desiredReality: string; identity: string; innerFoundation: string } | null;
  counts: { checkIns: number; journals: number; userMessages: number };
  scores: Score[];
  reflections: Reflection[];
  journals: Journal[];
  userMessages: ChatMessage[];
};

export function buildPatternAnalysisContext(
  checkIns: CheckInResult[],
  journals: JournalEntry[],
  conversations: GuideConversation[],
  profile: OnboardingProfile | null,
): PatternAnalysisContext {
  const primary = primaryManifestation(profile);
  const goal = primary ? {
    id: primary.id,
    desiredReality: primary.outcome,
    identity: primary.identity ?? "",
    innerFoundation: profile?.manifestations?.innerFoundation ?? "",
  } : null;
  const items = checkIns.filter((item) => goal &&
    goalIdForRecord(item, profile) === goal.id && validDate(item.createdAt) &&
    [item.thinkingScore, item.willingScore, item.feelingScore].every(validScore),
  ).sort(byDate);
  const scores = items.map((item) => ({
    id: item.id, date: item.createdAt,
    thinking: item.thinkingScore, acting: item.willingScore, feeling: item.feelingScore,
  }));
  const reflections = items.map((item) => ({
    id: item.id, date: item.createdAt,
    thought: text(item.dominantThought), action: text(item.avoidedAction),
    feelingText: text(item.currentFeeling), choice: text(item.highestBeingChoice),
    journal: text(item.checkInJournal),
    ...(isActionComplete(item) ? { completedAction: {
      title: item.gapAction!.title, detail: item.gapAction!.detail, completedAt: item.gapAction!.completedAt!,
    } } : {}),
  }));
  const entries = journals.filter((entry) => goal &&
    goalIdForRecord(entry, profile) === goal.id && validDate(entry.date) && text(entry.content),
  ).map((entry) => ({
    id: entry.id, date: entry.date, content: text(entry.content),
    action: text(entry.alignedAction), completed: Boolean(entry.alignedActionCompletedAt),
  })).sort(byDate);
  // Only the person's own words are evidence. Earlier model replies are not facts.
  const userMessages = conversations.flatMap((conversation) =>
    Array.isArray(conversation.messages) ? conversation.messages.flatMap((message, index) =>
      message?.role === "user" && text(message.content) && validDate(message.createdAt)
        ? [{ id: `${conversation.id}:${index}`, date: message.createdAt, content: text(message.content) }]
        : [],
    ) : [],
  ).sort(byDate);
  const counts = { checkIns: scores.length, journals: entries.length, userMessages: userMessages.length };
  const selectedReflections = sampleHistory(reflections, MAX_REFLECTIONS);
  const selectedScores = scores.length <= MAX_SCORES ? scores : [
    ...new Map([
      ...sampleHistory(scores, MAX_SCORES - MAX_REFLECTIONS),
      ...selectedReflections.map((item) => scores.find((score) => score.id === item.id)!),
    ].map((item) => [item.id, item])).values(),
  ].sort(byDate);
  // Hash all saved input, not cached readings, read markers, or conversation timestamps.
  const signature = contentSignature(JSON.stringify({
    version: PATTERN_CONTEXT_VERSION, goal, scores, reflections, entries, userMessages,
  }));
  return {
    version: PATTERN_CONTEXT_VERSION, signature, goal, counts,
    resultId: scores[0]?.id ?? null,
    scores: selectedScores,
    reflections: selectedReflections.map((item) => ({
      ...item, thought: item.thought.slice(0, 500), action: item.action.slice(0, 500),
      feelingText: item.feelingText.slice(0, 500), choice: item.choice.slice(0, 500), journal: item.journal.slice(0, 1800),
    })),
    journals: sampleHistory(entries, MAX_JOURNALS).map((item) => ({
      ...item, content: item.content.slice(0, 1800), action: item.action.slice(0, 500),
    })),
    userMessages: sampleHistory(userMessages, MAX_MESSAGES).map((item) => ({ ...item, content: item.content.slice(0, 1200) })),
  };
}

// Keep recent context and evenly spaced earlier entries, rather than silently ignoring older history.
function sampleHistory<T>(items: T[], limit: number): T[] {
  if (items.length <= limit) return items;
  const recentCount = Math.floor(limit / 2);
  const recent = items.slice(0, recentCount);
  const older = items.slice(recentCount);
  const remaining = limit - recentCount;
  return [...recent, ...Array.from({ length: remaining }, (_, index) =>
    older[Math.round(index * (older.length - 1) / (remaining - 1))],
  )];
}

export function patternScoreSummary(scores: Score[]) {
  if (!scores.length) return null;
  const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const overall = (score: Score) => (score.thinking + score.acting + score.feeling) / 3;
  const recent = scores.slice(0, 7);
  const previous = scores.slice(7, 14);
  return {
    count: scores.length,
    thinking: average(scores.map((item) => item.thinking)),
    acting: average(scores.map((item) => item.acting)),
    feeling: average(scores.map((item) => item.feeling)),
    overall: average(scores.map(overall)),
    recentAverage: average(recent.map(overall)),
    previousAverage: previous.length ? average(previous.map(overall)) : null,
    recentCount: recent.length, previousCount: previous.length,
  };
}

export function cleanPatternAnalysis(value: unknown): PatternAnalysis | null {
  if (!record(value)) return null;
  const result: Record<string, string> = {};
  for (const [key, max] of [["title", 200], ["reason", 650], ["nextMove", 200], ["nextDetail", 650]] as const) {
    if (typeof value[key] !== "string") return null;
    const cleaned = value[key].replace(/\*\*|__/g, "").replace(/\s+/g, " ").trim();
    if (!cleaned || cleaned.length > max) return null;
    result[key] = cleaned;
  }
  return result as PatternAnalysis;
}

export function parsePatternAnalysisContext(value: unknown): PatternAnalysisContext | null {
  if (!record(value) || value.version !== PATTERN_CONTEXT_VERSION ||
    !record(value.goal) || !boundedString(value.goal.id, 200) ||
    !boundedString(value.goal.desiredReality, 2000) ||
    !boundedString(value.goal.identity, 2000, true) ||
    !boundedString(value.goal.innerFoundation, 2000, true) ||
    !boundedString(value.signature, 100) || !boundedString(value.resultId, 200) ||
    !record(value.counts)) return null;
  const counts = value.counts;
  if (![counts.checkIns, counts.journals, counts.userMessages].every((count) =>
    Number.isSafeInteger(count) && (count as number) >= 0 && (count as number) <= 100000,
  )) return null;
  const scores = value.scores;
  const reflections = value.reflections;
  const journals = value.journals;
  const messages = value.userMessages;
  if (!Array.isArray(scores) || scores.length < 1 || scores.length > MAX_SCORES ||
    !Array.isArray(reflections) || reflections.length > MAX_REFLECTIONS ||
    !Array.isArray(journals) || journals.length > MAX_JOURNALS ||
    !Array.isArray(messages) || messages.length > MAX_MESSAGES) return null;
  const source = (item: unknown): item is Record<string, unknown> => record(item) &&
    boundedString(item.id, 250) && validDate(item.date);
  if (!scores.every((item) => source(item) && [item.thinking, item.acting, item.feeling].every(validScore)) ||
    !reflections.every((item) => source(item) &&
      [item.thought, item.action, item.feelingText, item.choice].every((part) => boundedString(part, 500, true)) && boundedString(item.journal, 1800, true) &&
      (item.completedAction === undefined || (record(item.completedAction) && boundedString(item.completedAction.title, 200) &&
        boundedString(item.completedAction.detail, 650, true) && validDate(item.completedAction.completedAt)))) ||
    !journals.every((item) => source(item) && boundedString(item.content, 1800) && boundedString(item.action, 500, true) && typeof item.completed === "boolean") ||
    !messages.every((item) => source(item) && boundedString(item.content, 1200))) return null;
  if ((counts.checkIns as number) < scores.length ||
    (counts.journals as number) < journals.length || (counts.userMessages as number) < messages.length ||
    scores[0].id !== value.resultId || new Set(scores.map((score) => score.id)).size !== scores.length) return null;
  const scoreIds = new Set(scores.map((score) => score.id));
  if (!reflections.every((item) => scoreIds.has(item.id))) return null;
  // Whitelist fields so extra client-supplied instructions and calculated metrics are discarded.
  return {
    version: PATTERN_CONTEXT_VERSION, signature: value.signature, resultId: value.resultId,
    goal: { id: value.goal.id, desiredReality: value.goal.desiredReality, identity: value.goal.identity, innerFoundation: value.goal.innerFoundation },
    counts: { checkIns: counts.checkIns as number, journals: counts.journals as number, userMessages: counts.userMessages as number },
    scores: scores.map(({ id, date, thinking, acting, feeling }) => ({ id, date, thinking, acting, feeling })).sort(byDate),
    reflections: reflections.map(({ id, date, thought, action, feelingText, choice, journal, completedAction }) => ({
      id, date, thought, action, feelingText, choice, journal,
      ...(completedAction ? { completedAction: { title: completedAction.title, detail: completedAction.detail, completedAt: completedAction.completedAt } } : {}),
    })),
    journals: journals.map(({ id, date, content, action, completed }) => ({ id, date, content, action, completed })),
    userMessages: messages.map(({ id, date, content }) => ({ id, date, content })),
  };
}

function byDate(a: { date?: string; createdAt?: string; id: string }, b: { date?: string; createdAt?: string; id: string }) {
  return (b.date ?? b.createdAt ?? "").localeCompare(a.date ?? a.createdAt ?? "") || a.id.localeCompare(b.id);
}
function text(value: unknown) { return typeof value === "string" ? value.trim() : ""; }
function validScore(value: unknown) { return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 10; }
function validDate(value: unknown): value is string {
  return typeof value === "string" && value.length <= 40 && /^\d{4}-\d{2}-\d{2}(T|$)/.test(value) && Number.isFinite(Date.parse(value));
}
function boundedString(value: unknown, max: number, empty = false): value is string {
  return typeof value === "string" && value.length <= max && (empty || value.trim().length > 0);
}
function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
function contentSignature(value: string) {
  let first = 2166136261;
  let second = 5381;
  for (let index = 0; index < value.length; index++) {
    first = Math.imul(first ^ value.charCodeAt(index), 16777619);
    second = Math.imul(second, 33) ^ value.charCodeAt(index);
  }
  return `patterns-v1-${value.length}-${(first >>> 0).toString(16)}-${(second >>> 0).toString(16)}`;
}
