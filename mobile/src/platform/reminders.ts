import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import { getCheckInForDate } from "@/lib/alignment";
import { toCheckInDateKey } from "@/lib/date-key";

const OWNER = "clearpth.nativeReminderOwner.v1";
const FIRST_ID = 618000;
const DAYS = 30;
let pending: Promise<unknown> = Promise.resolve();
function serialize<T>(operation: () => Promise<T>): Promise<T> {
  const result = pending.then(operation, operation);
  pending = result.catch(() => undefined);
  return result;
}

export function reminderSupport() { return Capacitor.isNativePlatform() ? "supported" as const : "unsupported" as const; }

async function cancelScheduledReminders() {
  const { notifications } = await LocalNotifications.getPending();
  const ours = notifications.filter((item) => item.id >= FIRST_ID && item.id < FIRST_ID + DAYS);
  if (ours.length) await LocalNotifications.cancel({ notifications: ours.map(({ id }) => ({ id })) });
}

export async function inspectCheckInReminder(userId: string) {
  if (!Capacitor.isNativePlatform()) return { enabled: false };
  const permission = await LocalNotifications.checkPermissions();
  return { enabled: permission.display === "granted" && localStorage.getItem(OWNER) === userId };
}

export function buildNativeReminderSchedule(now: Date, checkedIn: (at: Date) => boolean) {
  return Array.from({ length: DAYS }, (_, offset) => {
    const at = new Date(now);
    at.setDate(at.getDate() + offset);
    at.setHours(18, 0, 0, 0);
    if (at <= now || checkedIn(at)) return null;
    return { id: FIRST_ID + offset, title: "Time for your check-in", body: "Take a moment to reflect on your day with ClearPth.", schedule: { at }, extra: { route: "/check-in" } };
  }).filter((item) => item !== null);
}

async function schedule(userId: string) {
  await cancelScheduledReminders();
  const notifications = buildNativeReminderSchedule(new Date(), (at) => Boolean(getCheckInForDate(toCheckInDateKey(at))));
  if (notifications.length) await LocalNotifications.schedule({ notifications });
  localStorage.setItem(OWNER, userId);
}

export async function enableCheckInReminder(userId: string) {
  if (!Capacitor.isNativePlatform()) throw new Error("Reminders are available in the installed app.");
  const permission = await LocalNotifications.requestPermissions();
  if (permission.display !== "granted") throw new Error("Allow notifications in iPhone Settings to turn on reminders.");
  await serialize(() => schedule(userId));
}

export async function disableCheckInReminder() {
  await serialize(async () => {
    if (Capacitor.isNativePlatform()) await cancelScheduledReminders();
    localStorage.removeItem(OWNER);
  });
}

export async function syncCheckInReminderAccount(userId: string | null) {
  if (!Capacitor.isNativePlatform()) return;
  await serialize(async () => {
    const saved = localStorage.getItem(OWNER);
    if (saved && saved !== userId) { await cancelScheduledReminders(); localStorage.removeItem(OWNER); }
    else if (userId && saved === userId && (await LocalNotifications.checkPermissions()).display === "granted") await schedule(userId);
  });
}
