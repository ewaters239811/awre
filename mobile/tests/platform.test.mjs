import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { spawnSync } from "node:child_process";
import ts from "typescript";
import { XMLParser, XMLValidator } from "fast-xml-parser";
import YAML from "yaml";
import { isPublicSupabaseKey, validatePublicConfiguration } from "../scripts/config.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const requireNative = createRequire(import.meta.url);
function load(relative, stubs = {}) {
  const source = ts.transpileModule(fs.readFileSync(path.join(root, relative), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  new Function("require", "module", "exports", source)((id) => id in stubs ? stubs[id] : requireNative(id), module, module.exports);
  return module.exports;
}

test("mobile deep links accept only the app's two PKCE routes, never an arbitrary redirect", () => {
  const { mobileLinkPath } = load("src/platform/deep-links.ts");
  assert.equal(mobileLinkPath("clearpth://auth/reset-password?code=abc-123"), "/reset-password?code=abc-123");
  assert.equal(mobileLinkPath("clearpth://auth/callback?code=abc"), "/auth/callback?code=abc");
  for (const url of ["https://evil.test/reset-password?code=x", "clearpth://evil/reset-password?code=x", "clearpth://auth/anything?code=x", "clearpth://auth/reset-password", "clearpth://auth/reset-password?code=x#access_token=private", "clearpth://user@auth/callback?code=x"])
    assert.equal(mobileLinkPath(url), null, url);
});

test("public build configuration rejects service-role credentials, userinfo and non-HTTPS production gateways", () => {
  const jwt = (role) => `header.${Buffer.from(JSON.stringify({ role })).toString("base64url")}.signature`;
  assert.equal(isPublicSupabaseKey(jwt("anon")), true);
  assert.equal(isPublicSupabaseKey(jwt("service_role")), false);
  assert.equal(isPublicSupabaseKey("sb_secret_do-not-bundle-this-value"), false);
  const valid = { VITE_SUPABASE_URL: "https://example.supabase.co", VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_preview-only-key", VITE_API_ORIGIN: "https://preview.example.test" };
  assert.deepEqual(validatePublicConfiguration(valid, true), []);
  assert.equal(validatePublicConfiguration({ ...valid, VITE_API_ORIGIN: "https://user:password@preview.example.test" }, true).length, 1);
  assert.equal(validatePublicConfiguration({ ...valid, VITE_API_ORIGIN: "http://localhost:3000" }, true).length, 1);
  assert.deepEqual(validatePublicConfiguration({ ...valid, VITE_API_ORIGIN: "http://localhost:3000" }, true, true), []);
  assert.equal(validatePublicConfiguration({}, true).length, 3);
});

test("native reminders stay at 6 PM, skip completed days and retain the next evening after a 1 AM check-in", () => {
  const { buildNativeReminderSchedule } = load("src/platform/reminders.ts", {
    "@capacitor/core": { Capacitor: { isNativePlatform: () => false } },
    "@capacitor/local-notifications": { LocalNotifications: {} },
    "@/lib/alignment": {}, "@/lib/date-key": {},
  });
  const now = new Date(2026, 11, 2, 1);
  const entries = buildNativeReminderSchedule(now, () => false);
  assert.equal(entries.length, 30);
  assert.equal(new Set(entries.map((item) => item.id)).size, 30);
  assert.equal(entries[0].schedule.at.getDate(), 2);
  for (const item of entries) { assert.equal(item.schedule.at.getHours(), 18); assert.equal(item.schedule.at.getMinutes(), 0); }
  const skipped = buildNativeReminderSchedule(now, (at) => at.getDate() === 2);
  assert.equal(skipped[0].schedule.at.getDate(), 3);
  const evening = buildNativeReminderSchedule(new Date(2026, 11, 2, 19), () => false);
  assert.equal(evening[0].schedule.at.getDate(), 3);
});

test("the API adapter adds only the user's access token, not refresh tokens or cookies, to allowed mobile requests", async () => {
  const originalWindow = global.window;
  const originalStorage = global.localStorage;
  const calls = [];
  global.localStorage = { getItem: () => "granted" };
  global.window = { location: { origin: "capacitor://localhost" }, fetch: async (...args) => { calls.push(args); return Response.json({ enabled: true }); } };
  const signal = new AbortController().signal;
  const { installMobileApiTransport } = load("src/platform/api.ts", {
    "./config": { mobileConfiguration: { apiOrigin: "https://preview.example.test" } },
    "./supabase": { isSupabaseConfigured: () => true, createSupabaseBrowserClient: () => ({ auth: { getSession: async () => ({ data: { session: { access_token: "access-only", refresh_token: "never-send", user: { id: "account" } } }, error: null }) } }) },
  });
  try {
    const restore = installMobileApiTransport();
    await window.fetch("/api/guide", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", signal });
    assert.equal(calls[0][0], "https://preview.example.test/api/mobile/guide");
    assert.equal(calls[0][1].headers.get("Authorization"), "Bearer access-only");
    assert.equal(calls[0][1].credentials, "omit");
    assert.equal(calls[0][1].signal, signal);
    assert.equal(JSON.stringify(calls).includes("never-send"), false);
    await window.fetch("https://third-party.test/resource");
    assert.equal(calls[1][0], "https://third-party.test/resource");
    assert.equal(calls[1][1], undefined);
    restore();
  } finally { global.window = originalWindow; global.localStorage = originalStorage; }
});

test("native sessions use a private, non-iCloud Keychain namespace and native recovery callbacks", async () => {
  const vault = new Map();
  const calls = [];
  const redirects = [];
  const auth = {
    resetPasswordForEmail: async (_email, options) => { redirects.push(options.redirectTo); return {}; },
    signUp: async (credentials) => { redirects.push(credentials.options.emailRedirectTo); return {}; },
  };
  const native = load("src/platform/supabase.ts", {
    "@capacitor/core": { Capacitor: { isNativePlatform: () => true } },
    "@aparajita/capacitor-secure-storage": {
      KeychainAccess: { afterFirstUnlockThisDeviceOnly: 3 },
      SecureStorage: {
        setKeyPrefix: async (value) => calls.push(["prefix", value]),
        setSynchronize: async (value) => calls.push(["cloud", value]),
        setDefaultKeychainAccess: async (value) => calls.push(["access", value]),
        get: async (key) => vault.get(key), set: async (key, value) => vault.set(key, value), remove: async (key) => vault.delete(key),
      },
    },
    "@supabase/supabase-js": { createClient: (_url, _key, options) => {
      assert.equal(options.auth.flowType, "pkce");
      assert.equal(options.auth.detectSessionInUrl, false);
      return { auth };
    } },
    "./config": { mobileConfiguration: { supabaseUrl: "https://example.supabase.co", supabaseKey: "public" }, MOBILE_AUTH_CALLBACK: "clearpth://auth/callback", MOBILE_RECOVERY_CALLBACK: "clearpth://auth/reset-password" },
  });
  await native.mobileSessionStorage.setItem("session", "synthetic-session");
  assert.equal(await native.mobileSessionStorage.getItem("session"), "synthetic-session");
  await native.mobileSessionStorage.removeItem("session");
  assert.equal(await native.mobileSessionStorage.getItem("session"), null);
  assert.deepEqual(calls, [["prefix", "clearpth.auth."], ["cloud", false], ["access", 3]]);
  const client = native.createSupabaseBrowserClient();
  await client.auth.resetPasswordForEmail("preview@example.test", { redirectTo: "https://wrong.test/" });
  await client.auth.signUp({ email: "preview@example.test", password: "not-a-real-password" });
  assert.deepEqual(redirects, ["clearpth://auth/reset-password", "clearpth://auth/callback"]);
});

test("signed builds fail closed until owner and backend configuration is supplied", () => {
  const result = spawnSync(process.execPath, [path.join(root, "scripts/preflight.mjs"), "--release"], {
    encoding: "utf8", env: { ...process.env, VITE_SUPABASE_URL: "", VITE_SUPABASE_PUBLISHABLE_KEY: "", VITE_API_ORIGIN: "", MOBILE_RELEASE_READY: "", MOBILE_OWNER_TEAM_ID: "", APP_STORE_APPLE_ID: "", MOBILE_PRIVACY_URL: "" },
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /MOBILE_RELEASE_READY/);
  assert.match(result.stderr, /VITE_API_ORIGIN/);
});

test("connected API checks reject missing public client settings before any requests", () => {
  const result = spawnSync(process.execPath, [path.join(root, "scripts/check-api.mjs")], {
    encoding: "utf8", env: { ...process.env, VITE_SUPABASE_URL: "", VITE_SUPABASE_PUBLISHABLE_KEY: "", VITE_API_ORIGIN: "" },
  });
  assert.equal(result.status, 1);
  for (const name of ["VITE_SUPABASE_URL", "VITE_SUPABASE_PUBLISHABLE_KEY", "VITE_API_ORIGIN"])
    assert.match(result.stderr, new RegExp(name));
  assert.doesNotMatch(result.stdout, /PASS:/);
});

test("iOS project XML is valid and the cloud shared scheme points to its actual App target", () => {
  const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "" });
  for (const file of ["ios/App/App/Info.plist", "ios/App/App.xcodeproj/xcshareddata/xcschemes/App.xcscheme", "ios/App/App/Base.lproj/LaunchScreen.storyboard"]) {
    const text = fs.readFileSync(path.join(root, file), "utf8");
    assert.equal(XMLValidator.validate(text), true, file);
  }
  const scheme = parser.parse(fs.readFileSync(path.join(root, "ios/App/App.xcodeproj/xcshareddata/xcschemes/App.xcscheme"), "utf8"));
  const target = scheme.Scheme.BuildAction.BuildActionEntries.BuildActionEntry.BuildableReference.BlueprintIdentifier;
  const project = fs.readFileSync(path.join(root, "ios/App/App.xcodeproj/project.pbxproj"), "utf8");
  assert.ok(project.includes(`${target} /* App */ = {`));
  assert.ok(project.includes("io.clearpth.app"));
  assert.equal((project.match(/VERSIONING_SYSTEM = "apple-generic"/g) ?? []).length, 2);
  assert.equal(project.includes("DEVELOPMENT_TEAM ="), false);
});

test("Codemagic workflows are manual, build from bundled assets, and do not publish to the App Store", () => {
  const yaml = YAML.parse(fs.readFileSync(path.join(root, "../codemagic.yaml"), "utf8"));
  assert.deepEqual(Object.keys(yaml.workflows), ["ios-simulator", "ios-testflight"]);
  for (const workflow of Object.values(yaml.workflows)) {
    assert.equal(workflow.triggering, undefined);
    assert.equal(workflow.environment.node, "22.22.0");
    assert.equal(String(workflow.environment.xcode), "26.2");
    assert.deepEqual(workflow.environment.groups, ["clearpth-mobile"]);
    assert.ok(workflow.scripts.some(({ script }) => script.includes("npx cap sync ios")));
  }
  assert.equal(yaml.workflows["ios-simulator"].environment.ios_signing, undefined);
  assert.ok(yaml.workflows["ios-simulator"].scripts.some(({ script }) => script.includes("npm run api:check")));
  const signed = yaml.workflows["ios-testflight"];
  assert.equal(signed.environment.ios_signing.bundle_identifier, "io.clearpth.app");
  assert.equal(signed.publishing.app_store_connect.submit_to_app_store, false);
  assert.equal(signed.publishing.app_store_connect.submit_to_testflight, true);
  assert.ok(signed.scripts.some(({ script }) => script.includes("release:check")));
  const config = fs.readFileSync(path.join(root, "capacitor.config.ts"), "utf8");
  assert.match(config, /webDir: "dist"/);
  assert.doesNotMatch(config, /server:\s*\{/);
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  assert.equal(manifest.scripts.test, 'node --test "tests/*.test.mjs"');
  for (const workflow of Object.values(yaml.workflows))
    assert.ok(workflow.scripts.some(({ script }) => script.includes('node --test "tests/*.test.mjs"')));
});

test("the local signed-in diagnostic stays separate from app history and the production entry", () => {
  const diagnostic = fs.readFileSync(path.join(root, "src/api-test.ts"), "utf8");
  assert.match(diagnostic, /!import\.meta\.env\.DEV/);
  assert.match(diagnostic, /conversationMemory: "", onboardingProfile: null/);
  assert.match(diagnostic, /response\.status !== 200 \|\| payload\.enabled !== true/);
  assert.match(diagnostic, /signOut\(\{ scope: "local" \}\)/);
  assert.doesNotMatch(diagnostic, /account-data|guide-storage|onboarding-storage|MobileApp/);
  for (const file of ["src/main.tsx", "index.html"])
    assert.doesNotMatch(fs.readFileSync(path.join(root, file), "utf8"), /api-test/);
});
