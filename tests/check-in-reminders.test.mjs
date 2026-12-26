import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { createECDH, randomBytes } from "node:crypto";
import * as webpush from "web-push";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PostgrestClient } from "@supabase/postgrest-js";
import { createLoader, browserStorage } from "./load-module.mjs";

const subscription = {
  endpoint: "https://web.push.apple.com/test-device",
  keys: { p256dh: "B".repeat(87), auth: "A".repeat(22) },
};
const load = createLoader();
const validation = load("lib/check-in-reminder.ts");

test("the installed push library accepts the delivery configuration without making a network call", () => {
  const pair = webpush.generateVAPIDKeys();
  const receiver = createECDH("prime256v1");
  receiver.generateKeys();
  const details = webpush.generateRequestDetails({
    endpoint: subscription.endpoint,
    keys: { p256dh: receiver.getPublicKey().toString("base64url"), auth: randomBytes(16).toString("base64url") },
  }, JSON.stringify({ date: "2026-12-02" }), {
    vapidDetails: { ...pair, subject: "https://www.clearpth.io" },
    TTL: 3600, urgency: "normal", timeout: 8000, topic: "checkin-2026-12-02",
  });
  assert.equal(details.method, "POST");
  assert.equal(details.headers.TTL, 3600);
  assert.equal(details.headers.Topic, "checkin-2026-12-02");
});

function configuration() {
  const values = {
    WEB_PUSH_PUBLIC_KEY: "B".repeat(87), WEB_PUSH_PRIVATE_KEY: "A".repeat(43),
    WEB_PUSH_SUBJECT: "https://www.clearpth.io", CHECK_IN_REMINDERS_CRON_SECRET: "test-cron-secret",
  };
  const previous = Object.fromEntries(Object.keys(values).map((key) => [key, process.env[key]]));
  Object.assign(process.env, values);
  return () => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
}

test("reminder subscriptions accept only supported HTTPS push services and bounded keys", () => {
  assert.deepEqual(validation.parseReminderSubscription({ ...subscription, ignored: "private" }), subscription);
  for (const endpoint of [
    "http://web.push.apple.com/path", "https://localhost/path", "https://127.0.0.1/path",
    "https://web.push.apple.com.evil.test/path", "https://evil.test@web.push.apple.com/path",
    "https://web.push.apple.com:444/path", "https://web.push.apple.com/path#fragment", "https://web.push.apple.com/",
  ]) assert.equal(validation.parseReminderSubscription({ ...subscription, endpoint }), null, endpoint);
  assert.equal(validation.parseReminderSubscription({ ...subscription, keys: { auth: "bad", p256dh: "bad" } }), null);
  for (const endpoint of ["https://fcm.googleapis.com/fcm/send/test", "https://updates.push.services.mozilla.com/wpush/v2/test", "https://wns2-db5p.notify.windows.com/test"])
    assert.equal(validation.validReminderEndpoint(endpoint), true);
  assert.equal(validation.validReminderTimeZone("America/New_York"), true);
  assert.equal(validation.validReminderTimeZone("Asia/Kolkata"), true);
  assert.equal(validation.validReminderTimeZone("Not/A_Zone"), false);
});

function apiFixture() {
  let signedIn = true;
  let available = true;
  const calls = [];
  const client = {
    from(table) {
      const chain = {
        select(columns) { calls.push([table, "select", columns]); return chain; },
        delete() { calls.push([table, "delete"]); return chain; },
        eq(column, value) { calls.push([column, value]); return chain; },
        limit() { return { error: null }; },
        maybeSingle() { return { data: { timezone: "America/New_York" }, error: null }; },
        then(resolve) { return Promise.resolve({ error: null }).then(resolve); },
      };
      return chain;
    },
    async rpc(name, body) { calls.push([name, body]); return { error: null }; },
  };
  const api = createLoader({
    "@/lib/server/reminder-account": { getReminderAccount: async () => signedIn ? { client, user: { id: "account" } } : null },
    "@/lib/server/check-in-reminders": { reminderConfiguration: () => available ? { publicKey: "public-only", privateKey: "never-public" } : null },
  })("app/api/check-in-reminder/route.ts");
  const request = (body, origin = "https://www.clearpth.io") => new Request("https://www.clearpth.io/api/check-in-reminder", {
    method: "POST", headers: { origin }, body: JSON.stringify(body),
  });
  return { api, calls, request, signOut: () => { signedIn = false; }, unavailable: () => { available = false; } };
}

test("reminder settings require sign-in, reject cross-origin requests, and never expose private keys", async () => {
  const fixture = apiFixture();
  const response = await fixture.api.GET();
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), { available: true, publicKey: "public-only" });
  assert.equal((await fixture.api.POST(fixture.request({ endpoint: subscription.endpoint, action: "disable" }, "https://evil.test"))).status, 403);
  fixture.signOut();
  assert.equal((await fixture.api.GET()).status, 401);
  assert.equal((await fixture.api.POST(fixture.request({ endpoint: subscription.endpoint, action: "disable" }))).status, 401);
});

test("reminders stay unavailable until configured and enable only validated account-bound subscriptions", async () => {
  const fixture = apiFixture();
  for (const body of [null, {}, { endpoint: subscription.endpoint, action: "enable", subscription, timezone: "bad" },
    { endpoint: subscription.endpoint, action: "enable", subscription, timezone: "UTC", padding: "x".repeat(5000) }]) {
    assert.equal((await fixture.api.POST(fixture.request(body))).status, 400);
  }
  const enabled = await fixture.api.POST(fixture.request({ endpoint: subscription.endpoint, action: "enable", subscription, timezone: "Asia/Tokyo" }));
  assert.deepEqual(await enabled.json(), { enabled: true });
  assert.deepEqual(fixture.calls, [["enable_check_in_reminder", { p_subscription: subscription, p_timezone: "Asia/Tokyo" }]]);
  fixture.unavailable();
  assert.deepEqual(await (await fixture.api.GET()).json(), { available: false });
  assert.equal((await fixture.api.POST(fixture.request({ endpoint: subscription.endpoint, action: "enable", subscription, timezone: "UTC" }))).status, 503);
});

test("status and disabling operate on the current account's endpoint under RLS", async () => {
  const fixture = apiFixture();
  const status = await fixture.api.POST(fixture.request({ endpoint: subscription.endpoint, action: "status" }));
  assert.deepEqual(await status.json(), { enabled: true, timezone: "America/New_York" });
  const disabled = await fixture.api.POST(fixture.request({ endpoint: subscription.endpoint, action: "disable" }));
  assert.deepEqual(await disabled.json(), { enabled: false });
  assert.deepEqual(fixture.calls, [
    ["check_in_reminders", "select", "timezone"], ["endpoint", subscription.endpoint],
    ["check_in_reminders", "delete"], ["endpoint", subscription.endpoint],
  ]);
});

async function deliveryFixture({ checkedIn = false, failure = 0, queryFailure = false } = {}) {
  const restore = configuration();
  const sends = [];
  const requests = [];
  const claim = {
    endpoint: subscription.endpoint, subscription, user_id: "account", local_date: "2026-12-02",
    day_start: "2026-12-02T09:00:00Z", day_end: "2026-12-03T09:00:00Z", claim_token: "lease-token",
  };
  const { dispatchCheckInReminders } = createLoader({
    "web-push": { async sendNotification(...args) {
      sends.push(args);
      if (failure) throw Object.assign(new Error("fake push failure"), { statusCode: failure });
    } },
  })("lib/server/check-in-reminders.ts");
  const client = new PostgrestClient("https://example.test/rest/v1", {
    fetch: async (url, options = {}) => {
      const parsed = new URL(url);
      requests.push({ resource: parsed.pathname.split("/").at(-1), params: parsed.searchParams, method: options.method ?? "GET", body: options.body });
      if (parsed.pathname.includes("/rpc/")) return Response.json([claim]);
      if (parsed.pathname.endsWith("check_ins")) return queryFailure
        ? Response.json({ message: "unavailable" }, { status: 503 })
        : Response.json(checkedIn ? [{ id: "today" }] : []);
      return new Response(null, { status: 204 });
    },
  });
  try { return { result: await dispatchCheckInReminders(client), sends, requests }; }
  finally { restore(); }
}

test("delivery rechecks this user's day, sends generic data with a short TTL, and records a token-scoped success", async () => {
  const { result, sends, requests } = await deliveryFixture();
  assert.deepEqual(result, { delivered: 1, failed: 0 });
  assert.equal(sends.length, 1);
  assert.deepEqual(JSON.parse(sends[0][1]), { date: "2026-12-02" });
  assert.equal(sends[0][2].TTL, 3600);
  assert.equal(sends[0][2].topic, "checkin-2026-12-02");
  const query = requests.find((request) => request.resource === "check_ins");
  assert.equal(query.params.get("user_id"), "eq.account");
  assert.deepEqual(query.params.getAll("created_at"), ["gte.2026-12-02T09:00:00Z", "lt.2026-12-03T09:00:00Z"]);
  const saved = requests.at(-1);
  assert.equal(saved.method, "PATCH");
  assert.equal(saved.params.get("claim_token"), "eq.lease-token");
  assert.deepEqual(JSON.parse(saved.body), { last_sent_on: "2026-12-02", claim_token: null, claim_until: null });
});

test("a check-in completed while queued suppresses the reminder without reading any journal text", async () => {
  const { result, sends, requests } = await deliveryFixture({ checkedIn: true });
  assert.deepEqual(result, { delivered: 0, failed: 0 });
  assert.equal(sends.length, 0);
  assert.equal(requests[1].params.get("select"), "id");
  assert.equal(requests.at(-1).method, "PATCH");
});

test("expired subscriptions are removed and temporary delivery or database failures remain retryable", async () => {
  for (const failure of [404, 410]) {
    const { result, requests } = await deliveryFixture({ failure });
    assert.deepEqual(result, { delivered: 0, failed: 0 });
    assert.equal(requests.at(-1).method, "DELETE");
    assert.equal(requests.at(-1).params.get("claim_token"), "eq.lease-token");
  }
  for (const options of [{ failure: 503 }, { queryFailure: true }]) {
    const { result, requests } = await deliveryFixture(options);
    assert.deepEqual(result, { delivered: 0, failed: 1 });
    assert.equal(requests.some((request) => request.method === "PATCH"), false);
  }
});

test("only the delivery secret can run the notification worker", async () => {
  const restore = configuration();
  let runs = 0;
  const { POST } = createLoader({
    "@/lib/server/check-in-reminders": {
      createReminderDeliveryClient: () => ({}),
      dispatchCheckInReminders: async () => { runs++; return { delivered: 1, failed: 0 }; },
    },
  })("app/api/check-in-reminder/deliver/route.ts");
  try {
    const request = (secret) => new Request("https://www.clearpth.io/api/check-in-reminder/deliver", { headers: { authorization: secret } });
    assert.equal((await POST(request("Bearer wrong"))).status, 401);
    assert.equal(runs, 0);
    assert.equal((await POST(request("Bearer test-cron-secret"))).status, 200);
    assert.equal(runs, 1);
  } finally { restore(); }
});

function browserFixture({ ios = false, standalone = false, denied = false } = {}) {
  const storage = browserStorage();
  const originals = { navigator: Object.getOwnPropertyDescriptor(globalThis, "navigator"), Notification: globalThis.Notification, fetch: globalThis.fetch };
  const calls = [];
  const key = "B".repeat(87);
  let current = null;
  let failSave = false;
  const fresh = () => ({
    endpoint: subscription.endpoint, options: { applicationServerKey: Uint8Array.from(atob(key.replace(/-/g, "+")), (character) => character.charCodeAt(0)).buffer },
    toJSON: () => subscription,
    async unsubscribe() { calls.push("unsubscribe"); current = null; return true; },
  });
  const registration = { pushManager: {
    async getSubscription() { return current; },
    async subscribe(options) { calls.push(["subscribe", options.userVisibleOnly]); current = fresh(); return current; },
  } };
  window.isSecureContext = true;
  window.PushManager = function() {};
  window.matchMedia = () => ({ matches: standalone });
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: {
    userAgent: ios ? "iPhone" : "desktop", platform: "test", maxTouchPoints: 0,
    serviceWorker: { getRegistration: async () => registration, register: async () => registration, ready: Promise.resolve(registration) },
  } });
  globalThis.Notification = window.Notification = {
    permission: denied ? "denied" : "granted",
    requestPermission: async () => { calls.push("permission"); return denied ? "denied" : "granted"; },
  };
  globalThis.fetch = async (_url, options = {}) => {
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push(body || "configuration");
    if (body?.action === "enable" && failSave) return Response.json({ error: "Save failed" }, { status: 503 });
    return Response.json(body ? { enabled: body.action !== "disable", timezone: Intl.DateTimeFormat().resolvedOptions().timeZone } : { available: true, publicKey: key });
  };
  const client = createLoader()("lib/check-in-reminder-client.ts");
  return {
    client, calls, storage, key,
    setSubscription: () => { current = fresh(); }, failSave: () => { failSave = true; },
    cleanup() {
      storage.cleanup();
      if (originals.navigator) Object.defineProperty(globalThis, "navigator", originals.navigator);
      else delete globalThis.navigator;
      if (originals.Notification) globalThis.Notification = originals.Notification;
      else delete globalThis.Notification;
      globalThis.fetch = originals.fetch;
    },
  };
}

test("iPhone reminders require Home Screen installation and never request permission just on page load", async () => {
  const safari = browserFixture({ ios: true });
  try {
    assert.equal(safari.client.reminderSupport(), "install");
    await safari.client.syncCheckInReminderAccount("account");
    assert.deepEqual(safari.calls, []);
  } finally { safari.cleanup(); }
  const installed = browserFixture({ ios: true, standalone: true });
  try {
    assert.equal(installed.client.reminderSupport(), "supported");
    await installed.client.inspectCheckInReminder("account");
    assert.equal(installed.calls.includes("permission"), false);
  } finally { installed.cleanup(); }
});

test("enabling requests permission first, saves the device and timezone, and sign-out unsubscribes", async () => {
  const fixture = browserFixture();
  try {
    await fixture.client.enableCheckInReminder("account", fixture.key);
    assert.equal(fixture.calls[0], "permission");
    assert.deepEqual(fixture.calls[1], ["subscribe", true]);
    assert.equal(fixture.calls[2].action, "enable");
    assert.equal(typeof fixture.calls[2].timezone, "string");
    assert.equal(localStorage.getItem("clearpth.reminderOwner.v1"), "account");
    await fixture.client.syncCheckInReminderAccount(null);
    assert.equal(fixture.calls.at(-2).action, "disable");
    assert.equal(fixture.calls.at(-1), "unsubscribe");
    assert.equal(localStorage.getItem("clearpth.reminderOwner.v1"), null);
  } finally { fixture.cleanup(); }
});

test("a denied permission or failed account save cannot report an enabled reminder", async () => {
  const denied = browserFixture({ denied: true });
  try {
    await assert.rejects(denied.client.enableCheckInReminder("account", denied.key), /Allow notifications/);
    assert.deepEqual(denied.calls, ["permission"]);
  } finally { denied.cleanup(); }
  const failed = browserFixture();
  try {
    failed.failSave();
    await assert.rejects(failed.client.enableCheckInReminder("account", failed.key), /Save failed/);
    assert.equal(failed.calls.at(-1), "unsubscribe");
    assert.equal(localStorage.getItem("clearpth.reminderOwner.v1"), null);
  } finally { failed.cleanup(); }
});

test("switching accounts never inherits the previous account's subscribed device", async () => {
  const fixture = browserFixture();
  try {
    fixture.setSubscription();
    localStorage.setItem("clearpth.reminderOwner.v1", "previous-account");
    const state = await fixture.client.inspectCheckInReminder("different-account");
    assert.equal(state.enabled, false);
    assert.equal(fixture.calls.includes("unsubscribe"), true);
    assert.equal(fixture.calls.some((call) => call?.action === "enable"), false);
  } finally { fixture.cleanup(); }
});

test("notification worker shows only fixed text and opens the authenticated check-in route", async () => {
  const handlers = {};
  const shown = [];
  const navigated = [];
  const scope = {
    addEventListener: (name, handler) => { handlers[name] = handler; },
    location: { origin: "https://www.clearpth.io" },
    registration: { showNotification: async (...args) => shown.push(args) },
    clients: {
      matchAll: async () => [{ url: "https://www.clearpth.io/", navigate: async (url) => navigated.push(url), focus: async () => navigated.push("focus") }],
      openWindow: async (url) => navigated.push(url),
    },
  };
  vm.runInNewContext(fs.readFileSync(new URL("../public/reminder-sw.js", import.meta.url), "utf8"), { self: scope, URL });
  let pending;
  handlers.push({ data: { json: () => ({ date: "2026-12-02", body: "private writing", url: "https://evil.test" }) }, waitUntil: (value) => { pending = value; } });
  await pending;
  assert.equal(shown[0][0], "Time for your check-in");
  assert.equal(shown[0][1].tag, "clearpth-check-in-2026-12-02");
  assert.equal(JSON.stringify(shown).includes("private writing"), false);
  handlers.notificationclick({ notification: { close() {} }, waitUntil: (value) => { pending = value; } });
  await pending;
  assert.deepEqual(navigated, ["https://www.clearpth.io/check-in", "focus"]);
});

test("the reminder control is accessible and existing check-in rules and navigation are untouched", () => {
  const { CheckInReminder } = createLoader()("components/check-in-reminder.tsx");
  const markup = renderToStaticMarkup(React.createElement(CheckInReminder, { userId: "account" }));
  assert.match(markup, /role="switch"/);
  assert.match(markup, /aria-checked="false"/);
  assert.match(markup, /6:00 PM, your local time/);
  assert.doesNotMatch(markup, /Morning check-in|Evening journal/);
});
