import { NextResponse } from "next/server";
import { parseReminderSubscription, validReminderEndpoint, validReminderTimeZone } from "@/lib/check-in-reminder";
import { getReminderAccount } from "@/lib/server/reminder-account";
import { reminderConfiguration } from "@/lib/server/check-in-reminders";

export const runtime = "nodejs";

function json(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET() {
  const account = await getReminderAccount();
  if (!account) return json({ error: "Sign in to manage reminders." }, 401);
  const config = reminderConfiguration();
  if (!config) return json({ available: false });
  const { error } = await account.client.from("check_in_reminders").select("endpoint").limit(0);
  return json({ available: !error, publicKey: error ? undefined : config.publicKey });
}

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin)
    return json({ error: "Invalid request origin." }, 403);
  const account = await getReminderAccount();
  if (!account) return json({ error: "Sign in to manage reminders." }, 401);
  try {
    if (Number(request.headers.get("content-length")) > 5000) return json({ error: "Invalid reminder." }, 400);
    const text = await request.text();
    if (text.length > 5000) return json({ error: "Invalid reminder." }, 400);
    let body;
    try { body = JSON.parse(text); } catch { return json({ error: "Invalid reminder." }, 400); }
    if (!body || typeof body !== "object") return json({ error: "Invalid reminder." }, 400);
    if (!validReminderEndpoint(body.endpoint)) return json({ error: "Invalid reminder." }, 400);
    if (body.action === "status") {
      const { data, error } = await account.client.from("check_in_reminders").select("timezone")
        .eq("endpoint", body.endpoint).maybeSingle();
      if (error) throw error;
      return json({ enabled: Boolean(data), timezone: data?.timezone });
    }
    if (body.action === "disable") {
      const { error } = await account.client.from("check_in_reminders").delete().eq("endpoint", body.endpoint);
      if (error) throw error;
      return json({ enabled: false });
    }
    const subscription = parseReminderSubscription(body.subscription);
    if (body.action !== "enable" || !subscription || subscription.endpoint !== body.endpoint ||
        !validReminderTimeZone(body.timezone)) return json({ error: "Invalid reminder." }, 400);
    if (!reminderConfiguration()) return json({ error: "Reminders are not available yet." }, 503);
    const { error } = await account.client.rpc("enable_check_in_reminder", {
      p_subscription: subscription, p_timezone: body.timezone,
    });
    if (error) throw error;
    return json({ enabled: true });
  } catch {
    return json({ error: "Could not update your reminder. Please try again." }, 503);
  }
}
