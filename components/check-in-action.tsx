"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, CheckCircle2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { chooseCheckInAction, completeCheckInAction, prepareCheckInAction } from "@/lib/check-in-action-account";
import { isActionComplete, validCheckInAction } from "@/lib/check-in-actions";
import type { CheckInResult, PatternAnalysis } from "@/lib/types";

export function CheckInAction({ result, pattern, waitForPattern = false, showHeading = true }: {
  result: CheckInResult;
  pattern?: { analysis: PatternAnalysis; signature: string };
  waitForPattern?: boolean;
  showHeading?: boolean;
}) {
  const [error, setError] = useState("");
  const [preparationFailed, setPreparationFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [saving, setSaving] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [chosenAction, setChosenAction] = useState("");
  const busy = useRef(false);
  const active = useRef(true);
  const activeId = useRef(result.id);
  const inputId = useId();
  const action = validCheckInAction(result.gapAction);
  const hasAction = Boolean(action);
  const completed = isActionComplete(result);
  const serializedPattern = JSON.stringify(pattern ?? null);

  useEffect(() => {
    active.current = true;
    activeId.current = result.id;
    return () => { active.current = false; };
  }, [result.id]);
  useEffect(() => {
    const refresh = () => setRetry((value) => value + 1);
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);
  useEffect(() => {
    if (!result.requiresAction || (waitForPattern && !hasAction)) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      prepareCheckInAction(result.id, controller.signal, JSON.parse(serializedPattern) ?? undefined)
        .then(() => { if (!controller.signal.aborted) { setError(""); setPreparationFailed(false); } })
        .catch((cause: unknown) => {
          if (controller.signal.aborted || (cause instanceof DOMException && cause.name === "AbortError")) return;
          setPreparationFailed(!hasAction);
          setError(hasAction ? "Your action couldn't be refreshed. You can try completing it below." : "Your action couldn't be prepared. Try again or choose one small step.");
        });
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [result.id, result.requiresAction, hasAction, completed, waitForPattern, serializedPattern, retry]);

  if (!result.requiresAction) return null;
  const save = async (kind: "complete" | "choose") => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setError("");
    const targetId = result.id;
    try {
      if (kind === "complete" && action) await completeCheckInAction(result.id, action.assignedAt);
      else await chooseCheckInAction(result.id, chosenAction);
      if (active.current && activeId.current === targetId) { setChoosing(false); setChosenAction(""); }
    } catch {
      if (active.current && activeId.current === targetId) setError("Your action couldn't be saved. Please try again.");
    } finally {
      busy.current = false;
      if (active.current && activeId.current === targetId) setSaving(false);
    }
  };

  return (
    <section aria-label="Your check-in action" className={showHeading ? "border-t border-border/40 py-7" : ""}>
      {showHeading && <h2 className="text-sm font-medium text-primary">Your action</h2>}
      {action ? <>
        <p className="mt-4 break-words font-serif text-2xl font-semibold leading-snug">{action.title}</p>
        {action.detail && <p className="mt-3 break-words text-[15px] leading-7 text-muted-foreground">{action.detail}</p>}
        {completed ? <p role="status" className="mt-5 flex items-center gap-2 text-sm text-primary"><Check className="h-4 w-4" aria-hidden />Completed</p> : <>
          <p className="mt-4 text-xs leading-6 text-muted-foreground">Complete this before your next check-in.</p>
          <Button className="mt-3 min-h-11 w-full sm:w-auto" disabled={saving} onClick={() => void save("complete")}>
            <CheckCircle2 className="h-4 w-4" aria-hidden />{saving ? "Saving..." : "I've done this"}
          </Button>
        </>}
      </> : !preparationFailed ? <div className="mt-5 space-y-3 motion-safe:animate-pulse" role="status" aria-label="Preparing your action">
        <div className="h-5 w-4/5 rounded bg-muted" /><div className="h-3 w-full rounded bg-muted" />
      </div> : null}
      {error && <p role="alert" className="mt-4 text-sm leading-6 text-muted-foreground">{error}</p>}
      {preparationFailed && !action && <div className="mt-3 flex flex-wrap gap-3">
        <Button variant="secondary" disabled={saving} onClick={() => { setError(""); setPreparationFailed(false); setRetry((value) => value + 1); }}><RefreshCw className="h-4 w-4" aria-hidden />Try again</Button>
        <Button variant="ghost" disabled={saving} onClick={() => setChoosing(true)}>Choose my action</Button>
      </div>}
      {choosing && !action && <div className="mt-5 space-y-3">
        <label htmlFor={inputId} className="text-sm">One small step toward your desired reality</label>
        <Textarea id={inputId} value={chosenAction} maxLength={200} disabled={saving} onChange={(event) => setChosenAction(event.target.value)} />
        <Button disabled={saving || !chosenAction.trim()} onClick={() => void save("choose")}><Check className="h-4 w-4" aria-hidden />{saving ? "Saving..." : "Set my action"}</Button>
      </div>}
    </section>
  );
}
