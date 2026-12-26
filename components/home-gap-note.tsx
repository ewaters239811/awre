"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { ArrowRight, ChevronDown } from "lucide-react";
import {
  fallbackHomeGap,
  homeGapEvidenceSource,
} from "@/lib/home-alignment";
import { loadHomeGapReading } from "@/lib/home-gap-reading";
import type { HomeAlignmentContext } from "@/lib/home-alignment";
import type { HomeGapEvidence } from "@/lib/types";

export function HomeGapNote({ context }: { context: HomeAlignmentContext }) {
  const serialized = JSON.stringify(context);
  const detailsId = useId();
  const [expanded, setExpanded] = useState(false);
  const [reading, setReading] = useState<{
    signature: string;
    statement: string;
    evidence?: HomeGapEvidence[];
  } | null>(null);
  useEffect(() => {
    const input: HomeAlignmentContext = JSON.parse(serialized);
    if (!input.resultId || !input.goalId) {
      queueMicrotask(() =>
        setReading({
          signature: input.signature,
          statement: fallbackHomeGap(input),
        }),
      );
      return;
    }
    const controller = new AbortController();
    loadHomeGapReading(input, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setReading({
          signature: input.signature,
          statement: result.statement,
          evidence: result.evidence,
        });
      })
      .catch((error) => {
        if (!controller.signal.aborted && !(error instanceof DOMException && error.name === "AbortError"))
          setReading((current) =>
            current?.signature === input.signature
              ? current
              : {
                  signature: input.signature,
                  statement: fallbackHomeGap(input),
                },
          );
      });
    return () => controller.abort();
  }, [serialized]);

  const statement =
    reading?.signature === context.signature ? reading.statement : null;
  const evidence =
    reading?.signature === context.signature ? reading.evidence ?? [] : [];
  const formatDate = (value: string) => {
    const date = new Date(value.length === 10 ? `${value}T12:00:00` : value);
    return Number.isNaN(date.getTime())
      ? "Saved reflection"
      : date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  };
  return (
    <div className="mx-auto mt-6 min-h-[5rem] max-w-lg text-center sm:mt-8">
      {statement ? (
        <>
          <button
            type="button"
            className="w-full rounded-md px-1 py-2 outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-expanded={expanded}
            aria-controls={detailsId}
            onClick={() => setExpanded((value) => !value)}
            title="About this reflection"
          >
            <span className="flex items-center justify-center gap-1.5 text-[11px] uppercase tracking-[0.18em] text-primary dark:text-primary/80">
              The Current Gap
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${expanded ? "rotate-180" : ""}`}
                aria-hidden
              />
            </span>
            <span className="mt-3 block text-[17px] leading-8 text-foreground/85 sm:text-xl sm:leading-8" aria-live="polite">
              {statement}
            </span>
          </button>
          <div
            id={detailsId}
            hidden={!expanded}
            className="mt-3 border-t border-border/50 pt-4 text-left text-sm leading-6 text-muted-foreground"
          >
            {context.checkInCount > 0 ? (
              <>
                <p>
                  Considers {context.checkInCount} {context.checkInCount === 1 ? "check-in" : "check-ins"}, {context.journalCount} {context.journalCount === 1 ? "journal entry" : "journal entries"}, and {context.userMessageCount} saved {context.userMessageCount === 1 ? "message" : "messages"} from Talk. Recent and earlier excerpts are compared; only relevant messages inform this reflection.
                </p>
                {evidence.length > 0 && (
                  <p className="mb-2 mt-3 text-xs">
                    In your words
                  </p>
                )}
                {evidence.length > 0 ? (
                  evidence.map((item) => {
                    const source = homeGapEvidenceSource(item, context);
                    return (
                      <blockquote
                        key={`${item.source}-${item.sourceId}`}
                        className="mb-3 border-l border-primary/35 pl-3"
                      >
                        <p className="break-words text-foreground/85">
                          &ldquo;{item.excerpt}&rdquo;
                        </p>
                        <footer className="mt-1 text-xs">
                          {item.source === "chat" ? "Talk · " : ""}{source ? formatDate(source.date) : "Saved reflection"}
                        </footer>
                      </blockquote>
                    );
                  })
                ) : null}
                <p className="text-xs">
                  A perspective to consider, not a conclusion about who you are.
                </p>
                <Link
                  href="/dashboard"
                  className="mt-2 inline-flex min-h-11 items-center gap-1.5 text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Explore your patterns
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                </Link>
              </>
            ) : (
              <p>
                Your check-ins and writing will help this reflection become more personal.
                There is no gap to assume before you begin.
              </p>
            )}
          </div>
        </>
      ) : (
        <>
          <p className="text-[11px] uppercase tracking-[0.18em] text-primary dark:text-primary/80">
            The Current Gap
          </p>
          <div
            className="mx-auto mt-4 space-y-2"
            role="status"
            aria-label="Reflecting on your patterns"
          >
            <div className="mx-auto h-3 w-5/6 animate-pulse rounded-full bg-muted" />
            <div className="mx-auto h-3 w-2/3 animate-pulse rounded-full bg-muted" />
          </div>
        </>
      )}
    </div>
  );
}
