import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { parseEnv } from "node:util";
import { validatePublicConfiguration } from "./config.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const release = process.argv.includes("--release");
let local = {};
try { local = parseEnv(await fs.readFile(path.join(root, ".env.local"), "utf8")); } catch {}
const env = { ...local, ...process.env };
const failures = [];
const warnings = [];
const requireValue = (name, check) => {
  if (!env[name] || !check(env[name])) (release ? failures : warnings).push(`${name} is missing or invalid.`);
};
if (Number(process.versions.node.split(".")[0]) !== 22) warnings.push("Use the pinned Node 22 runtime for Capacitor and CI.");
for (const file of ["capacitor.config.ts", "ios/App/App.xcodeproj/project.pbxproj", "ios/App/App.xcodeproj/xcshareddata/xcschemes/App.xcscheme"])
  try { await fs.access(path.join(root, file)); } catch { failures.push(`${file} is missing.`); }
for (const problem of validatePublicConfiguration(env, release)) (release ? failures : warnings).push(problem);
if (!release) for (const name of ["VITE_SUPABASE_URL", "VITE_SUPABASE_PUBLISHABLE_KEY", "VITE_API_ORIGIN"])
  if (!env[name]) warnings.push(`${name} is not configured yet.`);
if (release) {
  requireValue("MOBILE_OWNER_TEAM_ID", (value) => /^[A-Z0-9]{10}$/.test(value));
  requireValue("APP_STORE_APPLE_ID", (value) => /^\d+$/.test(value));
  requireValue("MOBILE_RELEASE_READY", (value) => value === "true");
  requireValue("MOBILE_PRIVACY_URL", (value) => /^https:\/\//.test(value));
  if (!failures.length) {
    try {
      const response = await fetch(`${env.VITE_API_ORIGIN.replace(/\/+$/, "")}/api/mobile/health`, { signal: AbortSignal.timeout(10000), redirect: "error" });
      const health = await response.json();
      if (!response.ok || health.mobileApiVersion !== 1 || !health.aiConfigured) throw new Error();
    } catch { failures.push("The preview mobile API must be reachable and AI-configured before a signed build."); }
  }
}
for (const message of warnings) console.warn(`SETUP: ${message}`);
for (const message of failures) console.error(`BLOCKED: ${message}`);
if (failures.length) process.exitCode = 1;
else console.log(release ? "Release configuration checks passed. Device acceptance is still required." : "Native project files are present. Signing and service setup are separate checks.");
