"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { BarChart3, CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HistoryCalendar } from "@/components/history-calendar";
import { CHECK_INS_CHANGED_EVENT, getCheckInDateKey, getCheckIns } from "@/lib/alignment";
import { buildBeingDashboardData } from "@/lib/being-analysis";
import { getJournalEntries, JOURNAL_CHANGED_EVENT } from "@/lib/journal-storage";
import { GUIDE_CONVERSATIONS_CHANGED_EVENT } from "@/lib/guide-storage";
import { ONBOARDING_CHANGED_EVENT } from "@/lib/onboarding-storage";
import { getPatternAnalysisSnapshot } from "@/lib/pattern-reading";
import { PatternReading } from "@/components/pattern-reading";
import type { PatternAnalysisContext } from "@/lib/pattern-analysis";
import { displayPillarName } from "@/lib/pillars";
import { ManifestationFocus } from "@/components/manifestation-focus";
import { useManifestations } from "@/lib/use-manifestations";
import type { CheckInResult, JournalEntry } from "@/lib/types";

export function BeingDashboard() {
  const { primary } = useManifestations();
  const [checkIns, setCheckIns] = useState<CheckInResult[]>([]);
  const [selectedCheckIn, setSelectedCheckIn] = useState<CheckInResult | null>(
    null,
  );
  const [loaded, setLoaded] = useState(false);
  const [journals, setJournals] = useState<JournalEntry[]>([]);
  const [context, setContext] = useState<PatternAnalysisContext | null>(null);

  useEffect(() => {
    const refresh = () => {
      const savedCheckIns = getCheckIns();
      setCheckIns(savedCheckIns);
      setSelectedCheckIn((selected) => savedCheckIns.find((item) => item.id === selected?.id) ?? savedCheckIns[0] ?? null);
      setJournals(getJournalEntries());
      setContext(getPatternAnalysisSnapshot());
      setLoaded(true);
    };
    const events = [CHECK_INS_CHANGED_EVENT, JOURNAL_CHANGED_EVENT, GUIDE_CONVERSATIONS_CHANGED_EVENT,
      ONBOARDING_CHANGED_EVENT, "clearpth:account-data-synced", "storage", "focus"];
    queueMicrotask(refresh);
    events.forEach((event) => window.addEventListener(event, refresh));
    return () => events.forEach((event) => window.removeEventListener(event, refresh));
  }, [primary?.id]);

  const dashboard = useMemo(
    () => buildBeingDashboardData(checkIns, journals),
    [checkIns, journals],
  );

  return (
    <main className="clearpth-page-shell">
      <section className="mx-auto max-w-5xl">
        <h1 className="clearpth-page-title">Patterns</h1>
        <p className="mt-4 max-w-2xl text-[15px] leading-7 text-muted-foreground md:text-base">
          See what repeats in your thoughts, feelings, and actions.
        </p>
      </section>

      <div className="mx-auto max-w-5xl">
        <ManifestationFocus compact />
      </div>
      {!loaded ? (
        <div
          role="status"
          className="mx-auto max-w-5xl py-10 text-sm text-muted-foreground"
        >
          Loading your patterns...
        </div>
      ) : checkIns.length === 0 ? (
        <section className="mx-auto mt-9 max-w-5xl border-b border-border/45 pb-8">
          <h2 className="font-serif text-3xl font-semibold">No pattern yet.</h2>
          <p className="mt-3 max-w-2xl text-muted-foreground">
            Complete a check-in to begin seeing what repeats.
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Button asChild>
              <Link href="/check-in">Begin Check In</Link>
            </Button>
          </div>
        </section>
      ) : (
        <>
          {context?.goal && <PatternReading context={context} result={checkIns.find((item) => item.id === context.resultId)} />}

          <section
            className="mx-auto mt-8 max-w-5xl border-b border-border/45 pb-8 md:mt-10 md:pb-10"
            aria-labelledby="alignment-trend-heading"
          >
            <div className="flex items-center gap-3">
              <BarChart3 className="h-5 w-5 text-primary" aria-hidden />
              <h2
                id="alignment-trend-heading"
                className="font-serif text-2xl font-semibold"
              >
                Alignment Trend
              </h2>
            </div>
            <ScoreTrendChart timeline={dashboard.timeline} />
          </section>

          <section className="mx-auto mt-9 max-w-5xl">
            <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-[11px] uppercase tracking-[0.18em] text-primary md:text-xs md:tracking-[0.24em]">
                  Check-In History
                </p>
                <h2 className="mt-2 font-serif text-3xl font-semibold leading-tight">
                  Recorded Days
                </h2>
              </div>
            </div>
            <HistoryCalendar
              items={checkIns}
              selectedId={selectedCheckIn?.id}
              onSelect={setSelectedCheckIn}
            />
            <SelectedPatternDay item={selectedCheckIn} />
          </section>
        </>
      )}
    </main>
  );
}

function SelectedPatternDay({ item }: { item: CheckInResult | null }) {
  if (!item) return null;

  return (
    <section className="mt-6 rounded-2xl border border-border/65 bg-card/35 p-4 md:aura-glass md:rounded-lg md:p-6">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex items-center gap-3">
            <CalendarDays className="h-5 w-5 text-primary" aria-hidden />
            <p className="text-[11px] uppercase tracking-[0.18em] text-primary md:text-xs md:tracking-[0.24em]">
              Selected Day
            </p>
          </div>
          <h2 className="mt-3 font-serif text-3xl font-semibold">
            {formatDateKey(getCheckInDateKey(item))}
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {item.stateLabel}
          </p>
        </div>
        <Button asChild>
          <Link href={`/results?id=${item.id}`}>View Detail</Link>
        </Button>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3 sm:mt-6 lg:grid-cols-5">
        <MiniStat label="Score" value={item.beingScore.toFixed(1)} />
        <MiniStat label="Thinking" value={String(item.thinkingScore)} />
        <MiniStat label="Acting" value={String(item.willingScore)} />
        <MiniStat label="Feeling" value={String(item.feelingScore)} />
        <MiniStat label="Focus" value={displayPillarName(item.weakestPillar)} />
      </div>
    </section>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <article className="min-w-0 rounded-2xl border border-border/70 bg-card/45 p-3 md:rounded-md md:p-4">
      <p className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground md:text-xs md:tracking-[0.18em]">
        {label}
      </p>
      <p className="mt-2 truncate text-lg font-medium text-foreground md:text-xl">
        {value}
      </p>
    </article>
  );
}

function ScoreTrendChart({
  timeline,
}: {
  timeline: Array<{ date: string; score: number }>;
}) {
  if (timeline.length === 0) {
    return (
      <div className="mt-6 rounded-md border border-border/70 bg-card/45 p-6 text-sm text-muted-foreground">
        Complete check-ins to build your score graph.
      </div>
    );
  }

  const chart = buildChartPoints(timeline);
  const latest = timeline[timeline.length - 1];

  return (
    <div className="mt-6">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <p className="text-xs text-muted-foreground">
            {timeline.length} recorded day{timeline.length === 1 ? "" : "s"}
          </p>
        </div>
        <div className="rounded-md border border-border bg-background/60 px-3 py-2 text-right">
          <p className="text-xs text-muted-foreground">Latest</p>
          <p className="font-serif text-2xl font-semibold">
            {latest.score.toFixed(1)}
          </p>
        </div>
      </div>

      <MobileScoreTrend timeline={timeline} />

      <div className="hidden lg:block">
        <svg
          viewBox="0 0 720 280"
          className="h-auto min-h-[260px] w-full text-foreground"
          role="img"
          aria-label="Score line graph over time"
        >
          {[0, 2.5, 5, 7.5, 10].map((score) => {
            const y = scoreToY(score);

            return (
              <g key={score}>
                <line
                  x1="56"
                  x2="688"
                  y1={y}
                  y2={y}
                  className="stroke-border"
                  strokeDasharray={score === 0 ? "0" : "4 6"}
                />
                <text
                  x="22"
                  y={y + 4}
                  className="fill-muted-foreground text-[12px]"
                >
                  {score}
                </text>
              </g>
            );
          })}

          <line x1="56" x2="56" y1="28" y2="240" className="stroke-border" />
          <line x1="56" x2="688" y1="240" y2="240" className="stroke-border" />

          {chart.areaPath ? (
            <path d={chart.areaPath} className="fill-primary/10" />
          ) : null}
          {chart.linePath ? (
            <path
              d={chart.linePath}
              className="fill-none stroke-primary"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}

          {chart.points.map((point, index) => (
            <g key={`${point.date}-${index}`}>
              <circle
                cx={point.x}
                cy={point.y}
                r="5"
                className="fill-background stroke-primary"
                strokeWidth="3"
              />
              {showChartLabel(index, chart.points.length) ? (
                <text
                  x={point.x}
                  y={point.y - 12}
                  textAnchor="middle"
                  className="fill-foreground text-[12px]"
                >
                  {point.score.toFixed(1)}
                </text>
              ) : null}
            </g>
          ))}

          {chart.points.map((point, index) =>
            showChartLabel(index, chart.points.length) ? (
              <text
                key={`${point.date}-${index}-label`}
                x={point.x}
                y="264"
                textAnchor="middle"
                className="fill-muted-foreground text-[11px]"
              >
                {formatShortDate(point.date)}
              </text>
            ) : null,
          )}
        </svg>
      </div>
    </div>
  );
}

function MobileScoreTrend({
  timeline,
}: {
  timeline: Array<{ date: string; score: number }>;
}) {
  const recent = timeline.slice(-7).reverse();

  return (
    <div className="divide-y divide-border/40 lg:hidden">
      {recent.map((point, index) => (
        <div
          key={`${point.date}-${index}`}
          className="grid min-w-0 grid-cols-[5.5rem_minmax(0,1fr)_2.5rem] items-center gap-3 py-3"
        >
          <span className="text-xs text-muted-foreground">{point.date}</span>
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary"
              style={{ width: `${Math.min(point.score * 10, 100)}%` }}
            />
          </div>
          <span className="text-right text-sm font-medium tabular-nums">
            {point.score.toFixed(1)}
          </span>
        </div>
      ))}
    </div>
  );
}

function showChartLabel(index: number, length: number) {
  return (
    index === 0 ||
    index === length - 1 ||
    index % Math.max(1, Math.ceil(length / 6)) === 0
  );
}

function buildChartPoints(timeline: Array<{ date: string; score: number }>) {
  const left = 72;
  const right = 672;
  const width = right - left;
  const points = timeline.map((point, index) => {
    const x =
      timeline.length === 1
        ? left + width / 2
        : left + (index / (timeline.length - 1)) * width;

    return {
      ...point,
      x,
      y: scoreToY(point.score),
    };
  });
  const linePath = points
    .map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`)
    .join(" ");
  const areaPath =
    points.length > 1
      ? `${linePath} L ${points[points.length - 1].x} 240 L ${points[0].x} 240 Z`
      : "";

  return { points, linePath, areaPath };
}

function scoreToY(score: number) {
  const top = 28;
  const bottom = 240;
  const clamped = Math.max(0, Math.min(score, 10));
  return bottom - (clamped / 10) * (bottom - top);
}

function formatShortDate(date: string) {
  const parts = date.split("/");

  if (parts.length >= 2) {
    return `${parts[0]}/${parts[1]}`;
  }

  return date;
}

function formatDateKey(dateKey: string) {
  return new Date(`${dateKey}T12:00:00`).toLocaleDateString();
}
