import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createReminderDeliveryClient, dispatchCheckInReminders } from "@/lib/server/check-in-reminders";

export const runtime = "nodejs";
export const maxDuration = 50;

export async function POST(request: Request) {
  const secret = process.env.CHECK_IN_REMINDERS_CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "Reminders are not configured." }, { status: 503 });
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(request.headers.get("authorization") ?? "");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  try {
    const client = createReminderDeliveryClient();
    if (!client) throw new Error("Missing delivery configuration.");
    const report = await dispatchCheckInReminders(client);
    return NextResponse.json(report, { status: report.failed ? 503 : 200 });
  } catch {
    return NextResponse.json({ error: "Reminder delivery could not run." }, { status: 503 });
  }
}
