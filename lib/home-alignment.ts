import { goalIdForRecord, primaryManifestation } from "@/lib/manifestations";
import { getCheckInDateKey } from "@/lib/alignment";
import { toCheckInDateKey, toDateKey } from "@/lib/date-key";
import { buildPatternAnalysisContext, parsePatternAnalysisContext, PATTERN_CONTEXT_VERSION } from "@/lib/pattern-analysis";
import type { PatternAnalysisContext } from "@/lib/pattern-analysis";
import type {
  CheckInResult,
  GuideConversation,
  HomeGapEvidence,
  HomeGapKind,
  JournalEntry,
  OnboardingProfile,
} from "@/lib/types";

export function getHomeNextAction({
  hasFocus,
  checkedIn,
  readToday,
  meditated,
  pendingAction = false,
}: {
  hasFocus: boolean;
  checkedIn: boolean;
  readToday: boolean;
  meditated: boolean;
  pendingAction?: boolean;
}) {
  if (!hasFocus)
    return {
      kind: "focus",
      label: "Choose Your Desired Reality",
      href: "/manifestations",
    } as const;
  if (!checkedIn && pendingAction)
    return { kind: "action", label: "Complete your action", href: "/check-in" } as const;
  if (!checkedIn)
    return { kind: "check-in", label: "Check in", href: "/check-in" } as const;
  if (!readToday)
    return {
      kind: "read",
      label: "Read your reflection",
      href: "/review",
    } as const;
  if (!meditated)
    return {
      kind: "tune-in",
      label: "Start your Tune In",
      href: "/tune-in",
    } as const;
  if (pendingAction)
    return { kind: "action", label: "Complete your action", href: "/check-in" } as const;
  return { kind: "complete", label: "Your day is complete" } as const;
}

export function buildHomeScoreInsight(
  checkIns: CheckInResult[],
  profile: OnboardingProfile | null,
  todayKey: string,
) {
  const goal = primaryManifestation(profile);
  const day = new Date(`${todayKey}T12:00:00`);
  if (!goal || Number.isNaN(day.getTime())) return null;
  const start = new Date(day);
  start.setDate(start.getDate() - 6);
  const previousStart = new Date(start);
  previousStart.setDate(previousStart.getDate() - 7);
  const recentStart = toDateKey(start);
  const olderStart = toDateKey(previousStart);
  const days = new Map<string, number>();
  // One reflection per goal/day; duplicate imports must not inflate the comparison.
  const sorted = [...checkIns].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  for (const item of sorted) {
    if (
      goalIdForRecord(item, profile) !== goal.id ||
      Number.isNaN(new Date(item.createdAt).getTime())
    ) continue;
    const scores = [item.thinkingScore, item.willingScore, item.feelingScore];
    if (!scores.every((score) => Number.isFinite(score) && score >= 1 && score <= 10))
      continue;
    const key = getCheckInDateKey(item);
    if (key < olderStart || key > todayKey || days.has(key)) continue;
    days.set(key, scores.reduce((sum, score) => sum + score, 0) / 3);
  }
  const recent: number[] = [];
  const previous: number[] = [];
  for (const [key, score] of days)
    (key >= recentStart ? recent : previous).push(score);
  if (recent.length < 3 || previous.length < 3) return null;
  const average = (scores: number[]) =>
    scores.reduce((sum, score) => sum + score, 0) / scores.length;
  const currentAverage = average(recent);
  const previousAverage = average(previous);
  const difference = Math.round((currentAverage - previousAverage) * 10) / 10;
  return {
    text:
      Math.abs(difference) < 0.2
        ? "Your average is similar to last week."
        : `Your average is ${Math.abs(difference).toFixed(1)} ${difference > 0 ? "higher" : "lower"} than last week.`,
    currentAverage,
    previousAverage,
    currentCount: recent.length,
    previousCount: previous.length,
  };
}

export function buildHomeAlignmentContext(
  checkIns: CheckInResult[],
  journals: JournalEntry[],
  profile: OnboardingProfile | null,
  conversations: GuideConversation[] = [],
) {
  const history = buildPatternAnalysisContext(checkIns, journals, conversations, profile);
  const days = new Map<string, string>();
  for (const item of checkIns)
    days.set(`check-in:${item.id}`, getCheckInDateKey(item));
  for (const entry of journals) days.set(`journal:${entry.id}`, entry.date.slice(0, 10));
  for (const message of history.userMessages)
    days.set(`chat:${message.id}`, toCheckInDateKey(new Date(message.date)));
  // The shared history signature covers all input, including unsampled older writing.
  // Day keys preserve the person's local 4am boundary on a UTC server.
  const included = new Set([
    ...history.scores.map((item) => `check-in:${item.id}`),
    ...history.journals.map((item) => `journal:${item.id}`),
    ...history.userMessages.map((item) => `chat:${item.id}`),
  ]);
  const daySignature = [...days].filter(([key]) => included.has(key)).sort(([a], [b]) => a.localeCompare(b));
  let hash = 2166136261;
  for (const char of JSON.stringify(daySignature)) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return homeContext(history, days, `home-gap-v3-${history.signature}-${(hash >>> 0).toString(16)}`);
}

function homeContext(history: PatternAnalysisContext, days: Map<string, string>, signature: string) {
  const reflections = history.reflections.map(({ journal, ...item }) => ({
    ...item, day: days.get(`check-in:${item.id}`)!, checkInJournal: journal,
  }));
  const seenWriting = new Set(reflections.map((item) => normalize(item.checkInJournal)).filter(Boolean));
  // A check-in journal snapshot and its saved journal copy are one observation.
  const journals = history.journals.filter((entry) => {
    const content = normalize(entry.content);
    if (seenWriting.has(content)) return false;
    seenWriting.add(content);
    return true;
  }).map((entry) => ({ ...entry, day: days.get(`journal:${entry.id}`)! }));
  const scores = history.scores.map((item) => ({ ...item, day: days.get(`check-in:${item.id}`)! }));
  const averages = pillarAverages(distinctScoreDays(scores));
  return {
    version: 3 as const, signature, resultId: history.resultId,
    goalId: history.goal?.id ?? null,
    desiredReality: history.goal?.desiredReality ?? "",
    identity: history.goal?.identity ?? "",
    innerFoundation: history.goal?.innerFoundation ?? "",
    checkInCount: history.counts.checkIns, journalCount: history.counts.journals,
    userMessageCount: history.counts.userMessages,
    averages, scores, reflections, journals,
    userMessages: history.userMessages.map((item) => ({ ...item, day: days.get(`chat:${item.id}`)! })),
  };
}

export type HomeAlignmentContext = ReturnType<typeof buildHomeAlignmentContext>;

export function parseHomeAlignmentContext(value: unknown): HomeAlignmentContext | null {
  if (!record(value) || value.version !== 3 || !Array.isArray(value.reflections) ||
    !Array.isArray(value.scores) || !Array.isArray(value.journals) || !Array.isArray(value.userMessages) ||
    typeof value.signature !== "string" || !value.signature.startsWith("home-gap-v3-")) return null;
  const history = parsePatternAnalysisContext({
    version: PATTERN_CONTEXT_VERSION, signature: value.signature, resultId: value.resultId,
    goal: { id: value.goalId, desiredReality: value.desiredReality, identity: value.identity, innerFoundation: value.innerFoundation },
    counts: { checkIns: value.checkInCount, journals: value.journalCount, userMessages: value.userMessageCount },
    scores: value.scores,
    reflections: value.reflections.map((item) => record(item) ? { ...item, journal: item.checkInJournal } : item),
    journals: value.journals, userMessages: value.userMessages,
  });
  if (!history) return null;
  const days = new Map<string, string>();
  for (const [source, items] of [["check-in", value.scores], ["check-in", value.reflections],
    ["journal", value.journals], ["chat", value.userMessages]] as const) {
    for (const item of items) {
      if (!record(item) || typeof item.id !== "string" || !validDay(item.day)) return null;
      const key = `${source}:${item.id}`;
      if (days.has(key) && days.get(key) !== item.day) return null;
      days.set(key, item.day);
    }
  }
  // Ignore client-supplied averages, trends, instructions, and model output.
  return homeContext(history, days, value.signature);
}

type GapScore = PatternAnalysisContext["scores"][number] & { day: string };
function distinctScoreDays(scores: GapScore[]) {
  return [...new Map([...scores].sort((a, b) => a.day.localeCompare(b.day) ||
    a.date.localeCompare(b.date)).map((score) => [score.day, score])).values()]
    .sort((a, b) => b.day.localeCompare(a.day));
}
function pillarAverages(scores: GapScore[]) {
  const average = (key: "thinking" | "acting" | "feeling") => scores.length
    ? scores.reduce((sum, item) => sum + item[key], 0) / scores.length : 0;
  return { thinking: average("thinking"), acting: average("acting"), feeling: average("feeling") };
}

export function homeGapProgress(context: HomeAlignmentContext) {
  const days = distinctScoreDays(context.scores);
  const summarize = (items: GapScore[]) => {
    const pillars = pillarAverages(items);
    return { days: items.length, from: items.at(-1)?.day ?? null, to: items[0]?.day ?? null,
      ...pillars, overall: items.length ? (pillars.thinking + pillars.acting + pillars.feeling) / 3 : null };
  };
  const recent = summarize(days.slice(0, 7));
  const previous = summarize(days.slice(7, 14));
  const enough = recent.days >= 3 && previous.days >= 3;
  const difference = enough ? Math.round((recent.overall! - previous.overall!) * 10) / 10 : null;
  const anchor = [days[0]?.day, ...context.journals.map((entry) => entry.day)].filter(Boolean).sort().at(-1);
  const start = anchor ? new Date(`${anchor}T12:00:00Z`) : null;
  if (start) start.setUTCDate(start.getUTCDate() - 6);
  return {
    recent, previous, difference,
    direction: difference === null ? "insufficient" : Math.abs(difference) < 0.2 ? "similar" : difference > 0 ? "higher" : "lower",
    recentEvidenceSince: start?.toISOString().slice(0, 10) ?? null,
    completedActions: context.reflections.flatMap((entry) => entry.completedAction ? [{
      checkInId: entry.id, ...entry.completedAction,
    }] : []),
  };
}

export function cleanHomeGapEvidence(
  value: unknown,
  context: HomeAlignmentContext,
): HomeGapEvidence[] {
  if (!Array.isArray(value)) return [];
  const evidence: HomeGapEvidence[] = [];
  const quotedWriting: string[] = [];
  for (const candidate of value.slice(0, 8)) {
    if (
      !candidate ||
      typeof candidate.sourceId !== "string" ||
      typeof candidate.excerpt !== "string"
    ) continue;
    const excerpt = normalize(candidate.excerpt);
    if (
      excerpt.length < 12 ||
      excerpt.length > 200 ||
      evidence.some((item) =>
        normalize(item.excerpt).toLowerCase() === excerpt.toLowerCase() ||
        (item.source === candidate.source && item.sourceId === candidate.sourceId),
      )
    ) continue;
    const reflection =
      candidate.source === "check-in"
        ? context.reflections.find((item) => item.id === candidate.sourceId)
        : null;
    const journal =
      candidate.source === "journal"
        ? context.journals.find((item) => item.id === candidate.sourceId)
        : null;
    const message = candidate.source === "chat"
      ? context.userMessages.find((item) => item.id === candidate.sourceId) : null;
    const sources = reflection
      ? [
          reflection.thought,
          reflection.action,
          reflection.feelingText,
          reflection.choice,
          reflection.checkInJournal ?? "",
        ]
      : journal ? [journal.content] : message ? [message.content] : [];
    const matching = sources.map(normalize).filter((text) => text.includes(excerpt));
    if (!matching.length || quotedWriting.some((text) => text.includes(excerpt))) continue;
    evidence.push({ source: candidate.source, sourceId: candidate.sourceId, excerpt });
    quotedWriting.push(...matching);
    if (evidence.length === 3) break;
  }
  return evidence;
}

export function homeGapEvidenceSource(item: HomeGapEvidence, context: HomeAlignmentContext) {
  return item.source === "chat" ? context.userMessages.find((source) => source.id === item.sourceId)
    : item.source === "journal" ? context.journals.find((source) => source.id === item.sourceId)
      : context.reflections.find((source) => source.id === item.sourceId);
}

export type HomeGapReading = {
  statement: string;
  kind: HomeGapKind;
  evidence: HomeGapEvidence[];
  counterEvidence: HomeGapEvidence[];
};

export function cleanHomeGapReading(value: unknown, context: HomeAlignmentContext): HomeGapReading | null {
  if (!record(value) || !["pattern", "shift", "strength", "snapshot", "unclear"].includes(value.kind as string)) return null;
  if (value.kind === "unclear") return { kind: "unclear", statement: fallbackHomeGap(context), evidence: [], counterEvidence: [] };
  const statement = cleanHomeGap(value.statement);
  const evidence = cleanHomeGapEvidence(value.evidence, context);
  const counterEvidence = cleanHomeGapEvidence(value.counterEvidence, context);
  const days = evidence.map((item) => homeGapEvidenceSource(item, context)!.day).sort();
  const since = homeGapProgress(context).recentEvidenceSince;
  if (!statement || !days.length || (since && days.at(-1)! < since)) return null;
  // Several quotes or linked copies from one day cannot establish recurrence or improvement.
  if (value.kind !== "snapshot" && new Set(days).size < 2) return null;
  if (value.kind === "pattern" && counterEvidence.some((item) =>
    homeGapEvidenceSource(item, context)!.day > days.at(-1)!,
  )) return null;
  return { statement, kind: value.kind as HomeGapKind, evidence, counterEvidence };
}

export function fallbackHomeGap(context: HomeAlignmentContext) {
  if (!context.resultId)
    return "Your first check-in is the starting point for seeing the distance between your current state and desired reality.";
  const progress = homeGapProgress(context);
  if (progress.direction === "higher")
    return "Your recent alignment ratings are rising; your writing can help reveal what is changing.";
  const sorted = Object.entries({ thinking: progress.recent.thinking,
    acting: progress.recent.acting, feeling: progress.recent.feeling }).sort((a, b) => a[1] - b[1]);
  if (sorted[0][1] >= 8.5)
    return "Your recent ratings suggest strong inner alignment; your writing can show what is supporting it.";
  if (sorted[2][1] - sorted[0][1] < 0.5)
    return "No single gap stands apart yet; your reflections are still bringing the pattern into focus.";
  if (sorted[0][0] === "acting")
    return "You rated action lower than thoughts and feelings; that may be a useful place to reflect.";
  if (sorted[0][0] === "thinking")
    return "You rated thoughts lower than feelings and actions; notice which beliefs support your desired reality.";
  return "You rated feelings lower than thoughts and actions; notice what would help you feel more supported.";
}

export function cleanHomeGap(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/[*#`]/g, "").replace(/\s+/g, " ").trim();
  const sentence = text.split(/(?<=[.!?])\s+/)[0];
  if (
    !sentence ||
    sentence.length > 180 ||
    sentence.split(/\s+/).length > 22 ||
    sentence.split(/\s+/).length < 5 ||
    /<[^>]+>/.test(sentence)
  )
    return null;
  return sentence;
}

function normalize(value: string) { return value.replace(/\s+/g, " ").trim(); }
function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
function validDay(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}
