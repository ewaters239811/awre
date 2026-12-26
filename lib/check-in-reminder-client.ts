"use client";

const OWNER_KEY = "clearpth.reminderOwner.v1";

export function reminderSupport(): "supported" | "install" | "unsupported" {
  if (typeof window === "undefined" || typeof navigator === "undefined") return "unsupported";
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone;
  if (ios && !standalone) return "install";
  return window.isSecureContext && "serviceWorker" in navigator && "PushManager" in window &&
    "Notification" in window ? "supported" : "unsupported";
}

async function reminderRequest(body?: object) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch("/api/check-in-reminder", {
      method: body ? "POST" : "GET",
      cache: "no-store",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Could not update your reminder.");
    return result as { available?: boolean; publicKey?: string; enabled?: boolean; timezone?: string };
  } finally {
    clearTimeout(timeout);
  }
}

function owner() {
  try { return localStorage.getItem(OWNER_KEY); } catch { return null; }
}

function rememberOwner(userId: string | null) {
  try {
    if (userId) localStorage.setItem(OWNER_KEY, userId);
    else localStorage.removeItem(OWNER_KEY);
  } catch { /* A denied storage permission must not prevent switching reminders off. */ }
}

async function currentSubscription() {
  if (!("serviceWorker" in navigator)) return null;
  const registration = await navigator.serviceWorker.getRegistration("/");
  return registration?.pushManager.getSubscription() ?? null;
}

export async function inspectCheckInReminder(userId: string) {
  const configuration = await reminderRequest();
  let subscription = await currentSubscription();
  if (subscription && owner() !== userId) {
    // A shared device must never inherit another account's notification choice.
    if (!await subscription.unsubscribe()) throw new Error("Please try turning reminders off again.");
    rememberOwner(null);
    subscription = null;
  }
  if (!subscription) return { ...configuration, enabled: false };
  if (!configuration.available) return { ...configuration, enabled: true };
  const status = await reminderRequest({ action: "status", endpoint: subscription.endpoint });
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (status.enabled && status.timezone !== timezone) {
    await reminderRequest({ action: "enable", endpoint: subscription.endpoint, subscription: subscription.toJSON(), timezone });
  }
  return { ...configuration, enabled: Boolean(status.enabled) };
}

function applicationServerKey(key: string) {
  const decoded = atob(key.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(decoded, (character) => character.charCodeAt(0));
}

export async function enableCheckInReminder(userId: string, publicKey: string) {
  // Keep the permission request directly in the user's tap handler (required on iOS).
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error("Allow notifications to turn on your evening reminder.");
  await navigator.serviceWorker.register("/reminder-sw.js", { scope: "/", updateViaCache: "none" });
  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  if (subscription && owner() !== userId) {
    if (!await subscription.unsubscribe()) throw new Error("Please try again.");
    subscription = null;
  }
  if (subscription) {
    const currentKey = subscription.options.applicationServerKey;
    const expectedKey = applicationServerKey(publicKey);
    if (!currentKey || Array.from(new Uint8Array(currentKey)).join() !== Array.from(expectedKey).join()) {
      if (!await subscription.unsubscribe()) throw new Error("Please try again.");
      subscription = null;
    }
  }
  const created = !subscription;
  subscription ??= await registration.pushManager.subscribe({
    userVisibleOnly: true, applicationServerKey: applicationServerKey(publicKey),
  });
  try {
    await reminderRequest({
      action: "enable", endpoint: subscription.endpoint, subscription: subscription.toJSON(),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
    rememberOwner(userId);
    if (owner() !== userId) throw new Error("Allow browser storage to keep your reminder on this device.");
  } catch (cause) {
    if (created || owner() !== userId) {
      await reminderRequest({ action: "disable", endpoint: subscription.endpoint }).catch(() => null);
      await subscription.unsubscribe().catch(() => false);
    }
    throw cause;
  }
}

export async function disableCheckInReminder() {
  const subscription = await currentSubscription();
  if (subscription) {
    // Even offline, revoking the browser subscription stops delivery to this device.
    await reminderRequest({ action: "disable", endpoint: subscription.endpoint }).catch(() => null);
    if (!await subscription.unsubscribe()) throw new Error("Could not turn off your reminder. Please try again.");
  }
  rememberOwner(null);
}

export async function syncCheckInReminderAccount(userId: string | null) {
  if (reminderSupport() !== "supported") return;
  if (!userId) {
    await disableCheckInReminder();
  } else if (Notification.permission === "granted") {
    await inspectCheckInReminder(userId);
  }
}
