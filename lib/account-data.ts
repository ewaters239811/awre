"use client";

import {
  clearCheckIns,
  getCheckInById,
  getCheckInDateKey,
  replaceCheckIns,
} from "@/lib/alignment";
import { replaceJournalEntries } from "@/lib/journal-storage";
import {
  clearOnboardingProfile,
  saveOnboardingProfile,
} from "@/lib/onboarding-storage";
import {
  clearGuideConversations,
  replaceGuideConversations,
} from "@/lib/guide-storage";
import { clearMeditationCompletions } from "@/lib/meditation-storage";
import { syncCheckInReminderAccount } from "@/lib/check-in-reminder-client";
import {
  createSupabaseBrowserClient,
  isSupabaseConfigured,
} from "@/lib/supabase/client";
import { normalizePillarName } from "@/lib/pillars";
import {
  goalIdForRecord,
  migrateManifestations,
  reconcileManifestations,
} from "@/lib/manifestations";
import { getOnboardingProfile } from "@/lib/onboarding-storage";
import { mergeCheckInAction } from "@/lib/check-in-actions";
import type {
  CheckInResult,
  GuideConversation,
  JournalEntry,
  OnboardingProfile,
} from "@/lib/types";

export type AccountSyncResult = {
  checkIns: number;
  guideConversations: number;
  journalEntries: number;
  hasOnboardingProfile: boolean;
};

type JsonRow<T> = {
  data: T;
};

export async function getCurrentAccount() {
  if (!isSupabaseConfigured()) return null;
  const supabase = createSupabaseBrowserClient();
  const { data } = await supabase.auth.getUser();
  return data.user;
}

export async function signOutOfAccount() {
  const supabase = createSupabaseBrowserClient();
  await syncCheckInReminderAccount(null).catch(() => undefined);
  await supabase.auth.signOut();
  clearLocalAccountData();
}

export function clearLocalAccountData() {
  clearCheckIns();
  replaceJournalEntries([]);
  clearOnboardingProfile();
  clearGuideConversations();
  clearMeditationCompletions();

  try {
    localStorage.removeItem("clearpth.beingAnalysis.v1");
    localStorage.removeItem("aura.dailyRituals.v1");
  } catch {
    // Storage can be unavailable in private browsing modes.
  }
}

export async function updateAccountName(name: string) {
  const trimmedName = name.trim();
  if (!trimmedName) throw new Error("Name is required.");

  const supabase = createSupabaseBrowserClient();
  const { data, error } = await supabase.auth.updateUser({
    data: {
      full_name: trimmedName,
    },
  });

  if (error) throw error;
  return data.user;
}

export async function syncLocalDataToAccount(): Promise<AccountSyncResult | null> {
  if (!isSupabaseConfigured()) return null;

  const supabase = createSupabaseBrowserClient();
  const { data } = await supabase.auth.getUser();
  const user = data.user;

  if (!user) return null;

  const [
    remoteCheckIns,
    remoteJournalEntries,
    remoteProfile,
    remoteGuideConversations,
  ] = await Promise.all([
    fetchRemoteCheckIns(),
    fetchRemoteJournalEntries(),
    fetchRemoteOnboardingProfile(),
    fetchRemoteGuideConversations().catch(() => []),
  ]);

  // Persist the deterministic migration before showing goal-scoped history.
  const migratedProfile = remoteProfile
    ? migrateManifestations(remoteProfile)
    : null;
  if (remoteProfile && !remoteProfile.manifestations && migratedProfile) {
    await saveOnboardingProfileToAccount(migratedProfile);
  }
  if (migratedProfile) saveOnboardingProfile(migratedProfile);
  else clearOnboardingProfile();
  replaceCheckIns(remoteCheckIns);
  replaceJournalEntries(remoteJournalEntries);
  replaceGuideConversations(remoteGuideConversations);

  return {
    checkIns: remoteCheckIns.length,
    guideConversations: remoteGuideConversations.length,
    journalEntries: remoteJournalEntries.length,
    hasOnboardingProfile: Boolean(remoteProfile),
  };
}

export async function saveCheckInToAccount(checkIn: CheckInResult, expectedUserId?: string) {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error("Sign in before saving a check-in.");
  if (expectedUserId && userId !== expectedUserId)
    throw new Error("The signed-in account changed before saving.");
  const local = getCheckInById(checkIn.id);
  const remote = checkIn.requiresAction || local?.requiresAction
    ? await fetchRemoteCheckInById(checkIn.id)
    : null;
  checkIn = {
    ...local,
    ...checkIn,
    readAt: checkIn.readAt ?? local?.readAt,
    aiQuote: checkIn.aiQuote ?? local?.aiQuote,
    aiAlignment: checkIn.aiAlignment ?? local?.aiAlignment,
    aiHomeGap: checkIn.aiHomeGap ?? local?.aiHomeGap,
    aiPatternAnalysis: checkIn.aiPatternAnalysis ?? local?.aiPatternAnalysis,
    requiresAction: checkIn.requiresAction || local?.requiresAction || remote?.requiresAction || undefined,
    gapAction: mergeCheckInAction(remote?.gapAction, mergeCheckInAction(local?.gapAction, checkIn.gapAction)),
  };

  const supabase = createSupabaseBrowserClient();
  const { error } = await supabase.from("check_ins").upsert(
    {
      id: checkIn.id,
      user_id: userId,
      created_at: checkIn.createdAt,
      data: checkIn,
    },
    { onConflict: "id" },
  );

  if (error) throw error;
  return checkIn;
}

export async function saveJournalEntryToAccount(entry: JournalEntry, expectedUserId?: string) {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error("Sign in before saving a journal entry.");
  if (expectedUserId && userId !== expectedUserId)
    throw new Error("The signed-in account changed before saving.");

  const supabase = createSupabaseBrowserClient();
  const { error } = await supabase.from("journal_entries").upsert(
    {
      id: entry.id,
      user_id: userId,
      date: entry.date,
      created_at: entry.createdAt,
      updated_at: entry.updatedAt,
      data: entry,
    },
    { onConflict: "id" },
  );

  if (error) throw error;
}

export async function saveGuideConversationToAccount(
  conversation: GuideConversation,
) {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error("Sign in before saving guide memory.");

  const supabase = createSupabaseBrowserClient();
  const { error } = await supabase.from("guide_conversations").upsert(
    {
      id: conversation.id,
      user_id: userId,
      title: conversation.title,
      created_at: conversation.createdAt,
      updated_at: conversation.updatedAt,
      data: conversation,
    },
    { onConflict: "id" },
  );

  if (error) throw error;
}

export async function saveOnboardingProfileToAccount(
  profile: OnboardingProfile,
) {
  profile = reconcileManifestations(profile);
  const userId = await getCurrentUserId();
  if (!userId) throw new Error("Sign in before saving a setup profile.");

  const supabase = createSupabaseBrowserClient();
  const { error } = await supabase.from("onboarding_profiles").upsert(
    {
      user_id: userId,
      updated_at: profile.updatedAt,
      data: profile,
    },
    { onConflict: "user_id" },
  );

  if (error) throw error;
}

export async function fetchRemoteCheckIns() {
  const supabase = createSupabaseBrowserClient();
  const { data, error } = await supabase
    .from("check_ins")
    .select("data")
    .order("created_at", { ascending: false });

  if (error) throw error;
  return ((data ?? []) as JsonRow<CheckInResult>[]).map((row) =>
    normalizeCheckIn(row.data),
  );
}

export async function fetchRemoteCheckInById(id: string): Promise<CheckInResult | null> {
  const { data, error } = await createSupabaseBrowserClient()
    .from("check_ins").select("data").eq("id", id).maybeSingle();
  if (error) throw error;
  return (data as JsonRow<CheckInResult> | null)?.data ?? null;
}

export async function fetchRemoteJournalEntries() {
  const supabase = createSupabaseBrowserClient();
  const { data, error } = await supabase
    .from("journal_entries")
    .select("data")
    .order("date", { ascending: false });

  if (error) throw error;
  return ((data ?? []) as JsonRow<JournalEntry>[]).map((row) => row.data);
}

export async function fetchRemoteOnboardingProfile() {
  const supabase = createSupabaseBrowserClient();
  const { data, error } = await supabase
    .from("onboarding_profiles")
    .select("data")
    .maybeSingle();

  if (error) throw error;
  return (data as JsonRow<OnboardingProfile> | null)?.data ?? null;
}

export async function fetchRemoteGuideConversations() {
  const supabase = createSupabaseBrowserClient();
  const { data, error } = await supabase
    .from("guide_conversations")
    .select("data")
    .order("updated_at", { ascending: false });

  if (error) throw error;
  return ((data ?? []) as JsonRow<GuideConversation>[]).map((row) => row.data);
}

export async function clearRemoteCheckIns(goalId?: string) {
  if (!isSupabaseConfigured()) return;

  const supabase = createSupabaseBrowserClient();
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user) return;

  const query = supabase.from("check_ins").delete().eq("user_id", user.id);

  if (goalId) {
    const profile = getOnboardingProfile();
    const ids = (await fetchRemoteCheckIns())
      .filter((item) => goalIdForRecord(item, profile) === goalId)
      .map((item) => item.id);
    if (!ids.length) return;
    const { error } = await query.in("id", ids);
    if (error) throw error;
    return;
  }
  const { error } = await query;

  if (error) throw error;
}

async function getCurrentUserId() {
  if (!isSupabaseConfigured()) return null;

  const supabase = createSupabaseBrowserClient();
  const { data } = await supabase.auth.getUser();
  return data.user?.id ?? null;
}

function normalizeCheckIn(checkIn: CheckInResult): CheckInResult {
  const checkInDate = getCheckInDateKey(checkIn);

  return {
    ...checkIn,
    checkInDate,
    strongestPillar: normalizePillarName(
      checkIn.strongestPillar as CheckInResult["strongestPillar"] | "Willing",
    ),
    weakestPillar: normalizePillarName(
      checkIn.weakestPillar as CheckInResult["weakestPillar"] | "Willing",
    ),
  };
}
