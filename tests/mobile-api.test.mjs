import assert from "node:assert/strict";
import test from "node:test";
import { createLoader } from "./load-module.mjs";
import { NextRequest } from "next/server.js";

test("API-only preview blocks website pages and legacy endpoints without changing the default web mode", () => {
  const before = process.env.CLEARPTH_MOBILE_API_ONLY;
  const { proxy } = createLoader()("proxy.ts");
  const request = (path) => new NextRequest(`https://preview.test${path}`);
  try {
    delete process.env.CLEARPTH_MOBILE_API_ONLY;
    assert.equal(proxy(request("/")).headers.get("x-middleware-next"), "1");
    assert.equal(proxy(request("/api/guide")).headers.get("x-middleware-next"), "1");
    process.env.CLEARPTH_MOBILE_API_ONLY = "true";
    for (const path of ["/api/mobile/health", "/api/mobile/guide", "/api/mobile/onboarding", "/api/mobile/personalize", "/api/mobile/alignment-note", "/api/mobile/being-analysis", "/api/mobile/teaching-quote"])
      assert.equal(proxy(request(path)).headers.get("x-middleware-next"), "1", path);
    for (const path of ["/", "/login", "/account", "/api/guide", "/api/onboarding", "/api/mobile/guide/extra", "/api/mobile/unknown", "/api/mobile/constructor", "/_next/static/test.js", "/favicon.ico"])
      assert.equal(proxy(request(path)).status, 404, path);
  } finally {
    if (before === undefined) delete process.env.CLEARPTH_MOBILE_API_ONLY;
    else process.env.CLEARPTH_MOBILE_API_ONLY = before;
  }
});

test("mobile server validation limits origins, body sizes and per-user beta bursts", async () => {
  const mobile = createLoader()("lib/server/mobile-api.ts");
  assert.equal(mobile.mobileOriginAllowed("capacitor://localhost"), true);
  assert.equal(mobile.mobileOriginAllowed("https://evil.test"), false);
  assert.equal(mobile.mobileOriginAllowed(null), true);
  for (let i = 0; i < 20; i++) assert.equal(mobile.allowMobileRequest("test-user", 1000), true);
  assert.equal(mobile.allowMobileRequest("test-user", 1000), false);
  assert.equal(mobile.allowMobileRequest("test-user", 61000), true);
  const body = (value) => new Request("https://preview.test/api/mobile/guide", { method: "POST", headers: { "Content-Type": "application/json" }, body: value });
  assert.equal(await mobile.readMobileBody(body('{"messages":[]}')), '{"messages":[]}');
  await assert.rejects(mobile.readMobileBody(body("[]")));
  await assert.rejects(mobile.readMobileBody(body(JSON.stringify({ text: "x".repeat(128 * 1024) }))));
});

test("temporary local test origin is restricted to the isolated API preview", () => {
  const before = { preview: process.env.VERCEL_ENV, apiOnly: process.env.CLEARPTH_MOBILE_API_ONLY };
  const { mobileOriginAllowed } = createLoader()("lib/server/mobile-api.ts");
  try {
    process.env.VERCEL_ENV = "preview";
    delete process.env.CLEARPTH_MOBILE_API_ONLY;
    assert.equal(mobileOriginAllowed("http://127.0.0.1:5174"), false);
    process.env.CLEARPTH_MOBILE_API_ONLY = "true";
    assert.equal(mobileOriginAllowed("http://127.0.0.1:5174"), true);
    assert.equal(mobileOriginAllowed("https://evil.test"), false);
    process.env.VERCEL_ENV = "production";
    assert.equal(mobileOriginAllowed("http://127.0.0.1:5174"), false);
  } finally {
    for (const [name, value] of [["VERCEL_ENV", before.preview], ["CLEARPTH_MOBILE_API_ONLY", before.apiOnly]]) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
  }
});

test("the mobile gateway rejects unsigned and disallowed requests before calling any paid handler", async () => {
  const calls = [];
  let signedIn = false;
  const stubs = {};
  for (const name of ["guide", "onboarding", "personalize", "alignment-note", "being-analysis", "teaching-quote"])
    stubs[`@/app/api/${name}/route`] = { POST: async (request) => { calls.push([name, request.headers.get("authorization"), await request.json()]); return Response.json({ enabled: true, data: "Test guidance" }); } };
  stubs["@/lib/server/mobile-api"] = {
    ...createLoader()("lib/server/mobile-api.ts"),
    mobileAccount: async () => signedIn ? { id: "test-account" } : null,
  };
  const api = createLoader(stubs)("app/api/mobile/[action]/route.ts");
  const request = (origin = "capacitor://localhost") => new Request("https://preview.test/api/mobile/guide", { method: "POST", headers: { origin, "Content-Type": "application/json", Authorization: "Bearer test-token" }, body: '{"messages":[]}' });
  const context = { params: Promise.resolve({ action: "guide" }) };
  assert.equal((await api.POST(request(), context)).status, 401);
  assert.equal((await api.POST(request("https://evil.test"), context)).status, 403);
  assert.equal(calls.length, 0);
  signedIn = true;
  const allowed = await api.POST(request(), context);
  assert.equal(allowed.status, 200);
  assert.equal(allowed.headers.get("Access-Control-Allow-Origin"), "capacitor://localhost");
  assert.equal(allowed.headers.get("Access-Control-Allow-Credentials"), null);
  assert.deepEqual(calls, [["guide", "Bearer test-token", { messages: [] }]]);
  assert.equal((await api.POST(request(), { params: Promise.resolve({ action: "weekly-letters/deliver" }) })).status, 404);
  assert.equal((await api.POST(request(), { params: Promise.resolve({ action: "constructor" }) })).status, 404);
  assert.equal((await api.OPTIONS(request())).status, 204);
});

test("server account checks preserve web cookies and validate a mobile bearer token without creating a session", async () => {
  const before = { url: process.env.NEXT_PUBLIC_SUPABASE_URL, key: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY };
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "test-public-key";
  const calls = [];
  let token = null;
  const { hasServerAccount } = createLoader({
    "next/headers": { cookies: async () => ({ getAll: () => [], set: () => assert.fail("must not set a cookie") }), headers: async () => new Headers(token ? { authorization: token } : {}) },
    "@supabase/ssr": { createServerClient: () => ({ auth: { getUser: async (...args) => { calls.push(args); return { data: { user: { id: "owner" } }, error: null }; } } }) },
  })("lib/server/account.ts");
  try {
    assert.equal(await hasServerAccount(), true);
    token = "Bearer mobile-access-token";
    assert.equal(await hasServerAccount(), true);
    assert.deepEqual(calls, [[], ["mobile-access-token"]]);
  } finally {
    for (const [name, value] of [["NEXT_PUBLIC_SUPABASE_URL", before.url], ["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", before.key]]) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
  }
});
