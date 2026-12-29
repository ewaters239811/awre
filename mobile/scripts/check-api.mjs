import fs from "node:fs/promises";
import { parseEnv } from "node:util";
import { validatePublicConfiguration } from "./config.mjs";

let local = {};
try { local = parseEnv(await fs.readFile(new URL("../.env.local", import.meta.url), "utf8")); } catch {}
const env = { ...local, ...process.env };
const origin = env.VITE_API_ORIGIN?.replace(/\/+$/, "");
const failures = validatePublicConfiguration({ VITE_API_ORIGIN: origin });
if (!origin) failures.push("VITE_API_ORIGIN is not configured.");
if (failures.length) {
  console.error(failures.join("\n"));
  process.exitCode = 1;
} else {
  const probe = async (path, options = {}) => {
    const response = await fetch(`${origin}${path}`, { ...options, redirect: "error", signal: AbortSignal.timeout(15000) });
    return { response, body: await response.text() };
  };
  const check = (ok, description) => {
    console.log(`${ok ? "PASS" : "FAIL"}: ${description}`);
    if (!ok) process.exitCode = 1;
  };
  try {
    const { response, body } = await probe("/api/mobile/health", { headers: { Origin: "capacitor://localhost" } });
    const health = JSON.parse(body);
    check(response.status === 200 && health.mobileApiVersion === 1 && health.aiConfigured && health.authConfigured && health.apiOnly, "API-only preview is reachable and services are configured");
    check(response.headers.get("access-control-allow-origin") === "capacitor://localhost", "Native origin is allowed without cookies");
    const preflight = await probe("/api/mobile/guide", { method: "OPTIONS", headers: { Origin: "capacitor://localhost", "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "authorization,content-type" } });
    check(preflight.response.status === 204 && /authorization/i.test(preflight.response.headers.get("access-control-allow-headers") ?? ""), "Authorization preflight succeeds");
    const denied = await probe("/api/mobile/guide", { method: "POST", headers: { Origin: "capacitor://localhost", "Content-Type": "application/json" }, body: "{}" });
    check(denied.response.status === 401, "Unauthenticated guidance is rejected before AI runs");
    const hostile = await probe("/api/mobile/guide", { method: "OPTIONS", headers: { Origin: "https://untrusted.example" } });
    check(hostile.response.status === 403, "Untrusted browser origin is rejected");
    for (const path of ["/", "/api/guide", "/api/onboarding", "/api/mobile/unknown"]) {
      const result = await probe(path);
      check(result.response.status === 404, `${path} is not exposed by the mobile preview`);
    }
  } catch (error) {
    console.error(`FAIL: Mobile API check could not finish (${error.message}).`);
    process.exitCode = 1;
  }
}
