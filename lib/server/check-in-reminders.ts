import { PostgrestClient } from "@supabase/postgrest-js";
import * as webpush from "web-push";
import { parseReminderSubscription, type ReminderSubscription } from "@/lib/check-in-reminder";

export function reminderConfiguration() {
  const publicKey = process.env.WEB_PUSH_PUBLIC_KEY?.trim();
  const privateKey = process.env.WEB_PUSH_PRIVATE_KEY?.trim();
  const subject = process.env.WEB_PUSH_SUBJECT?.trim();
  if (!publicKey || !privateKey || !subject ||
      !/^[A-Za-z0-9_-]{87}$/.test(publicKey) ||
      !/^[A-Za-z0-9_-]{43}$/.test(privateKey) ||
      !/^(mailto:[^\s@]+@[^\s@]+|https:\/\/[^\s]+)$/.test(subject)) return null;
  return { publicKey, privateKey, subject };
}

export function createReminderDeliveryClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
    .replace(/\/(rest|auth)\/v1\/?$/i, "").replace(/\/+$/, "");
  const key = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY)?.replace(/\s/g, "");
  if (!url || !key) return null;
  const headers = new Headers({ apikey: key });
  if (!key.startsWith("sb_secret_")) headers.set("Authorization", `Bearer ${key}`);
  return new PostgrestClient(`${url}/rest/v1`, { headers, schema: "public" });
}

type ReminderClaim = {
  endpoint: string;
  user_id: string;
  subscription: ReminderSubscription;
  local_date: string;
  day_start: string;
  day_end: string;
  claim_token: string;
};

export async function dispatchCheckInReminders(client: PostgrestClient) {
  const config = reminderConfiguration();
  if (!config) throw new Error("Reminders are not configured.");
  const { data, error } = await client.rpc("claim_check_in_reminders");
  if (error) throw error;
  const outcomes = await Promise.allSettled(((data ?? []) as ReminderClaim[]).map(async (claim) => {
    const subscription = parseReminderSubscription(claim.subscription);
    if (!subscription || subscription.endpoint !== claim.endpoint) throw new Error("Invalid subscription.");

    // Recheck after the claim so a just-completed check-in is not needlessly prompted.
    const { data: checkIns, error: checkError } = await client.from("check_ins").select("id")
      .eq("user_id", claim.user_id).gte("created_at", claim.day_start).lt("created_at", claim.day_end).limit(1);
    if (checkError) throw checkError;
    if (!checkIns?.length) {
      try {
        await webpush.sendNotification(subscription, JSON.stringify({ date: claim.local_date }), {
          vapidDetails: config, TTL: 3600, urgency: "normal", timeout: 8000,
          topic: `checkin-${claim.local_date}`,
        });
      } catch (cause) {
        const status = (cause as { statusCode?: number })?.statusCode;
        if (status === 404 || status === 410) {
          const { error: removeError } = await client.from("check_in_reminders").delete()
            .eq("endpoint", claim.endpoint).eq("claim_token", claim.claim_token);
          if (removeError) throw removeError;
          return false;
        }
        throw cause;
      }
    }
    const { error: saveError } = await client.from("check_in_reminders").update({
      last_sent_on: claim.local_date, claim_token: null, claim_until: null,
    }).eq("endpoint", claim.endpoint).eq("claim_token", claim.claim_token);
    if (saveError) throw saveError;
    return !checkIns?.length;
  }));
  return {
    delivered: outcomes.filter((outcome) => outcome.status === "fulfilled" && outcome.value).length,
    failed: outcomes.filter((outcome) => outcome.status === "rejected").length,
  };
}
