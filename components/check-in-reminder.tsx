"use client";

import { useEffect, useState } from "react";
import { Bell, LoaderCircle } from "lucide-react";
import {
  disableCheckInReminder, enableCheckInReminder, inspectCheckInReminder, reminderSupport,
} from "@/lib/check-in-reminder-client";

export function CheckInReminder({ userId }: { userId: string }) {
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(true);
  const [publicKey, setPublicKey] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const support = reminderSupport();
        if (support === "install") {
          setMessage("On iPhone, add ClearPth to your Home Screen and open it there to turn on reminders.");
          return;
        }
        if (support !== "supported") {
          setMessage("Notifications are not supported in this browser.");
          return;
        }
        const result = await inspectCheckInReminder(userId);
        if (cancelled) return;
        setEnabled(result.enabled);
        setPublicKey(result.available ? result.publicKey ?? "" : "");
        if (!result.available) setMessage("Evening reminders are not available yet.");
        else if (Notification.permission === "denied")
          setMessage("Notifications are blocked. Allow them in your device or browser settings.");
      } catch {
        if (!cancelled) setMessage("Could not load your reminder. Please try again later.");
      } finally {
        if (!cancelled) setBusy(false);
      }
    };
    void load();
    return () => { cancelled = true; };
  }, [userId]);

  const toggle = async () => {
    setBusy(true);
    setMessage("");
    try {
      if (enabled) await disableCheckInReminder();
      else await enableCheckInReminder(userId, publicKey);
      setEnabled(!enabled);
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Could not update your reminder.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="aura-glass rounded-lg p-5 md:p-6">
      <div className="flex items-center gap-3">
        <Bell className="h-5 w-5 text-primary" aria-hidden />
        <h2 className="text-xs uppercase text-primary">Reminders</h2>
      </div>
      <div className="mt-5 flex items-center justify-between gap-5">
        <div className="min-w-0">
          <p id="evening-reminder-label" className="font-medium">Daily check-in</p>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">6:00 PM, your local time.</p>
        </div>
        <button
          type="button" role="switch" aria-checked={enabled}
          aria-labelledby="evening-reminder-label" aria-describedby="evening-reminder-status"
          disabled={busy || (!publicKey && !enabled)} onClick={() => void toggle()}
          className="flex h-11 w-14 shrink-0 items-center justify-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span className={`relative flex h-7 w-12 items-center rounded-full border transition-colors ${enabled ? "border-primary bg-primary" : "border-border bg-muted"}`}>
            <span className={`ml-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-white shadow-sm transition-transform motion-reduce:transition-none dark:bg-foreground ${enabled ? "translate-x-5" : "translate-x-0"}`}>
              {busy ? <LoaderCircle className="h-3 w-3 animate-spin text-background" aria-hidden /> : null}
            </span>
          </span>
        </button>
      </div>
      <p id="evening-reminder-status" role="status" className="mt-3 text-sm leading-6 text-muted-foreground">
        {message || (enabled ? "On for this device. If you've already checked in, we'll leave you to your evening." : "Off for this device.")}
      </p>
    </article>
  );
}
