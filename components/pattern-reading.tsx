"use client";

import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CheckInAction } from "@/components/check-in-action";
import { loadPatternReading } from "@/lib/pattern-reading";
import type { PatternAnalysisContext } from "@/lib/pattern-analysis";
import type { CheckInResult, PatternAnalysis } from "@/lib/types";

export function PatternReading({ context, result }: { context: PatternAnalysisContext; result?: CheckInResult }) {
  const [reading, setReading] = useState<{ signature: string; analysis?: PatternAnalysis; error?: string; saveFailed?: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const serialized = JSON.stringify(context);
  useEffect(() => {
    const input: PatternAnalysisContext = JSON.parse(serialized);
    const controller = new AbortController();
    // Let source/account sync events settle before starting a paid reading.
    const timer = setTimeout(() => {
      loadPatternReading(input, controller.signal)
        .then(({ analysis, saved }) => {
          if (!controller.signal.aborted)
            setReading({ signature: input.signature, analysis, saveFailed: !saved });
        })
        .catch((error: unknown) => {
          if (!controller.signal.aborted && !(error instanceof DOMException && error.name === "AbortError"))
            setReading({ signature: input.signature, error: "Your reading couldn't load. Please try again." });
        });
    }, 650);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [serialized, attempt]);

  const current = reading?.signature === context.signature ? reading : null;
  const analysis = current?.analysis;
  return (
    <section className="mx-auto mt-8 max-w-5xl border-b border-border/45 pb-8 md:pb-10">
      <div className="grid gap-8 md:grid-cols-2 md:gap-12">
        <section aria-labelledby="gap-cause-heading" className="min-w-0">
          <h2 id="gap-cause-heading" className="text-sm font-medium text-primary">What&apos;s creating the gap</h2>
          {analysis ? <>
            <p className="mt-4 break-words font-serif text-2xl font-semibold leading-snug">{analysis.title}</p>
            <p className="mt-3 break-words text-[15px] leading-7 text-muted-foreground">{analysis.reason}</p>
          </> : current?.error ? (
            <div className="mt-4" role="status">
              <p className="text-sm leading-6 text-muted-foreground">{current.error}</p>
              <Button variant="secondary" className="mt-3" onClick={() => { setReading(null); setAttempt((value) => value + 1); }}>
                <RefreshCw className="mr-2 h-4 w-4" aria-hidden />Try again
              </Button>
            </div>
          ) : <ReadingSkeleton label="Reflecting on your saved writing and scores" />}
        </section>
        <section aria-labelledby="gap-help-heading" className="min-w-0">
          <h2 id="gap-help-heading" className="text-sm font-medium text-primary">What can help close the gap</h2>
          {result?.requiresAction ? <CheckInAction key={result.id} result={result} showHeading={false}
            pattern={analysis ? { analysis, signature: context.signature } : undefined}
            waitForPattern={!analysis && !current?.error} /> : analysis ? <>
            <p className="mt-4 break-words font-serif text-2xl font-semibold leading-snug">{analysis.nextMove}</p>
            <p className="mt-3 break-words text-[15px] leading-7 text-muted-foreground">{analysis.nextDetail}</p>
          </> : !current?.error ? <ReadingSkeleton /> : null}
        </section>
      </div>
      {current?.saveFailed && <div className="mt-5" role="status">
        <p className="text-xs leading-6 text-muted-foreground">This reading is saved on this device, but couldn&apos;t be saved to your account.</p>
        <Button variant="ghost" className="mt-1" onClick={() => { setReading(null); setAttempt((value) => value + 1); }}>
          <RefreshCw className="mr-2 h-4 w-4" aria-hidden />Retry saving
        </Button>
      </div>}
      <details className="mt-6 text-xs leading-6 text-muted-foreground">
        <summary className="w-fit cursor-pointer rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">What this reading draws on</summary>
        <p className="mt-2 max-w-2xl">
          {context.counts.checkIns} check-ins, {context.counts.journals} journal entries and {context.counts.userMessages} saved messages from you.
          {" "}Check-ins and journals belong to this desired reality. Chat can provide wider context; earlier replies from the Guide are not treated as facts about you.
          {" "}Includes {context.scores.length} score records and selected recent and earlier writing. Deleted or unavailable conversations aren&apos;t included.
        </p>
        <p className="mt-1">A reflection on your experience, not a diagnosis or a measure of future results.</p>
      </details>
    </section>
  );
}

function ReadingSkeleton({ label }: { label?: string }) {
  return <div className="mt-5 space-y-3 motion-safe:animate-pulse" role={label ? "status" : undefined} aria-label={label} aria-hidden={!label || undefined}>
    <div className="h-5 w-4/5 rounded bg-muted" />
    <div className="h-3 w-full rounded bg-muted" />
    <div className="h-3 w-5/6 rounded bg-muted" />
  </div>;
}
