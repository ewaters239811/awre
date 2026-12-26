"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Mail } from "lucide-react";
import { createSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { getWeeklyLetterWeeks, WEEKLY_LETTERS_CHANGED_EVENT } from "@/lib/weekly-letters";

export function WeeklyLetterLink() {
  const [hasUnread, setHasUnread] = useState(false);

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const client = createSupabaseBrowserClient();
    let active = true;
    let requestId = 0;
    let edition = getWeeklyLetterWeeks()[0];
    const refresh = async () => {
      if (document.hidden) return;
      const id = ++requestId;
      const weeks = getWeeklyLetterWeeks();
      if (weeks[0] !== edition) {
        edition = weeks[0];
        if (active) setHasUnread(false);
      }
      try {
        const { data, error } = await client.from("weekly_letters").select("week_of")
          .in("week_of", [...weeks]).is("read_at", null).limit(1);
        // A slower pre-acknowledgment response must not restore an outdated glow.
        if (active && id === requestId && !error) setHasUnread(Boolean(data?.length));
      } catch {
        // A failed refresh does not pretend an unread letter has been read.
      }
    };
    void refresh();
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    window.addEventListener(WEEKLY_LETTERS_CHANGED_EVENT, refresh);
    window.addEventListener("clearpth:account-data-synced", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener(WEEKLY_LETTERS_CHANGED_EVENT, refresh);
      window.removeEventListener("clearpth:account-data-synced", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  return (
    <Link
      href="/letters"
      aria-label={hasUnread ? "Weekly letters, unread letter available" : "Weekly letters"}
      className={`mt-6 flex items-center gap-3 rounded-xl border border-border/65 bg-card/45 px-4 py-3 transition-[border-color,background-color,box-shadow] duration-500 hover:border-primary/45 hover:bg-card/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none ${hasUnread ? "clearpth-letter-unread" : ""}`}
    >
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
        <Mail className="h-5 w-5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1 font-medium">Weekly letters</span>
    </Link>
  );
}
