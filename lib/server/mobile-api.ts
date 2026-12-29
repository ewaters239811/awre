import { createClient } from "@supabase/supabase-js";

export const MOBILE_API_VERSION = 1;
export const MOBILE_ACTIONS = ["guide", "onboarding", "personalize", "alignment-note", "being-analysis", "teaching-quote"] as const;
export const MOBILE_BODY_LIMIT = 128 * 1024;

export function mobileOriginAllowed(origin: string | null) {
  if (!origin) return true; // Native HTTP does not always send an Origin header.
  // Temporary owner-approved synthetic test origin; remove after verification.
  if (process.env.VERCEL_ENV === "preview" && process.env.CLEARPTH_MOBILE_API_ONLY === "true" && origin === "http://127.0.0.1:5174") return true;
  const configured = process.env.CLEARPTH_MOBILE_ORIGINS ?? "capacitor://localhost,http://localhost:5173,http://127.0.0.1:5173";
  return configured.split(",").map((item) => item.trim()).filter(Boolean).includes(origin);
}

export async function mobileAccount(request: Request) {
  const authorization = request.headers.get("authorization") ?? "";
  if (!/^Bearer [A-Za-z0-9._~-]+$/.test(authorization)) return null;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/(auth|rest)\/v1\/?$/i, "").replace(/\/+$/, "");
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  const client = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
  const { data, error } = await client.auth.getUser(authorization.slice(7));
  return error ? null : data.user;
}

const requests = new Map<string, { count: number; resetsAt: number }>();
// A process-local brake for the private beta, not a distributed production limit.
export function allowMobileRequest(userId: string, now = Date.now()) {
  for (const [key, entry] of requests) if (entry.resetsAt <= now) requests.delete(key);
  const entry = requests.get(userId) ?? { count: 0, resetsAt: now + 60_000 };
  if (entry.count >= 20) return false;
  entry.count++;
  requests.set(userId, entry);
  return true;
}

export async function readMobileBody(request: Request) {
  if (!request.body || !request.headers.get("content-type")?.startsWith("application/json"))
    throw new Error("Invalid JSON request.");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > MOBILE_BODY_LIMIT) { await reader.cancel(); throw new Error("Request is too large."); }
    chunks.push(value);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  const json = JSON.parse(text);
  if (!json || typeof json !== "object" || Array.isArray(json)) throw new Error("Invalid JSON request.");
  return JSON.stringify(json);
}
