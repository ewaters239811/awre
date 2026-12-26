import { getCurrentAccount } from "@/lib/account-data";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { getWeeklyLetterWeeks, retainWeeklyLetters, WEEKLY_LETTER_COLUMNS, WEEKLY_LETTERS_CHANGED_EVENT } from "@/lib/weekly-letters";
import type { WeeklyLetter } from "@/lib/weekly-letters";

export async function fetchWeeklyLetters() {
  const weeks = getWeeklyLetterWeeks();
  const { data, error } = await createSupabaseBrowserClient().from("weekly_letters")
    .select(WEEKLY_LETTER_COLUMNS).in("week_of", [...weeks])
    .order("week_of", { ascending: false }).limit(2);
  if (error) throw error;
  return retainWeeklyLetters((data ?? []) as WeeklyLetter[], weeks);
}

export async function acknowledgeWeeklyLetter(weekOf: string) {
  const account = await getCurrentAccount();
  if (!account) throw new Error("Sign in to mark your letter read.");
  const client = createSupabaseBrowserClient();
  const { data, error } = await client.from("weekly_letters")
    .update({ read_at: new Date().toISOString() }).eq("week_of", weekOf)
    .is("read_at", null).select("week_of,read_at");
  if (error) throw error;
  // Another device may have acknowledged it first; keep the original timestamp.
  const row = data?.[0] ?? (await client.from("weekly_letters").select("week_of,read_at")
    .eq("week_of", weekOf).maybeSingle()).data;
  if (!row?.read_at) throw new Error("The letter could not be marked read.");
  if ((await getCurrentAccount())?.id !== account.id)
    throw new Error("The signed-in account changed.");
  if (typeof window !== "undefined") window.dispatchEvent(new Event(WEEKLY_LETTERS_CHANGED_EVENT));
  return row.read_at as string;
}
