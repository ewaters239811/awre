import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { enableCheckInReminder, disableCheckInReminder, inspectCheckInReminder, reminderSupport } from "../platform/reminders";

export function CheckInReminder({ userId }: { userId: string }) {
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState("");
  const supported = reminderSupport() === "supported";
  useEffect(() => {
    let active = true;
    void inspectCheckInReminder(userId).then((result) => { if (active) setEnabled(result.enabled); })
      .catch(() => { if (active) setMessage("Could not load your reminder."); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [userId]);
  return <article className="aura-glass rounded-lg p-5 md:p-6">
    <div className="flex items-center gap-3"><Bell className="h-5 w-5 text-primary" aria-hidden /><h2 className="text-xs uppercase text-primary">Reminders</h2></div>
    <div className="mt-5 flex items-center justify-between gap-5">
      <div><p id="native-reminder-label" className="font-medium">Daily check-in</p><p className="mt-1 text-sm text-muted-foreground">6:00 PM, your local time.</p></div>
      <button type="button" role="switch" aria-checked={enabled} aria-labelledby="native-reminder-label" disabled={busy || !supported}
        className={`flex h-11 w-14 shrink-0 items-center rounded-full border p-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50 ${enabled ? "border-primary bg-primary" : "border-border bg-muted"}`}
        onClick={() => {
          setBusy(true); setMessage("");
          void (enabled ? disableCheckInReminder() : enableCheckInReminder(userId))
            .then(() => setEnabled(!enabled)).catch((error) => setMessage(error instanceof Error ? error.message : "Please try again."))
            .finally(() => setBusy(false));
        }}><span className={`h-7 w-7 rounded-full bg-white shadow-sm transition-transform dark:bg-foreground ${enabled ? "translate-x-4" : ""}`} /></button>
    </div>
    <p className="mt-3 text-sm leading-6 text-muted-foreground" role="status">{message || (!supported ? "Available in the installed app." : enabled ? "On for this device." : "Off for this device.")}</p>
    <div className="mt-6 border-t border-border/60 pt-4">
      <p className="text-sm font-medium">Guidance privacy</p>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">Your guidance uses OpenAI. You can ask to review your sharing choice again.</p>
      <Button variant="secondary" className="mt-3" onClick={() => {
        localStorage.removeItem(`clearpth.mobileGuidanceConsent.${userId}`);
        setMessage("Your sharing choice will be requested before the next guidance request.");
      }}>Reset sharing permission</Button>
    </div>
  </article>;
}
