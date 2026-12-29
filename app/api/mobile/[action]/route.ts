import { NextResponse } from "next/server";
import { POST as guide } from "@/app/api/guide/route";
import { POST as onboarding } from "@/app/api/onboarding/route";
import { POST as personalize } from "@/app/api/personalize/route";
import { POST as alignmentNote } from "@/app/api/alignment-note/route";
import { POST as beingAnalysis } from "@/app/api/being-analysis/route";
import { POST as teachingQuote } from "@/app/api/teaching-quote/route";
import { allowMobileRequest, mobileAccount, mobileOriginAllowed, MOBILE_API_VERSION, readMobileBody } from "@/lib/server/mobile-api";

export const runtime = "nodejs";
export const maxDuration = 50;
const handlers = new Map<string, (request: Request) => Promise<Response>>([
  ["guide", guide], ["onboarding", onboarding], ["personalize", personalize],
  ["alignment-note", alignmentNote], ["being-analysis", beingAnalysis], ["teaching-quote", teachingQuote],
]);
type Context = { params: Promise<{ action: string }> };

function cors(request: Request, response: Response) {
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "no-store");
  headers.set("Vary", "Origin");
  const origin = request.headers.get("origin");
  if (origin && mobileOriginAllowed(origin)) headers.set("Access-Control-Allow-Origin", origin);
  headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
  return new Response(response.body, { status: response.status, headers });
}
function error(request: Request, message: string, status: number) {
  return cors(request, NextResponse.json({ enabled: false, error: message }, { status }));
}

export async function OPTIONS(request: Request) {
  if (!mobileOriginAllowed(request.headers.get("origin"))) return error(request, "Origin is not allowed.", 403);
  return cors(request, new Response(null, { status: 204 }));
}

export async function GET(request: Request, context: Context) {
  if (!mobileOriginAllowed(request.headers.get("origin"))) return error(request, "Origin is not allowed.", 403);
  if ((await context.params).action !== "health") return error(request, "Not found.", 404);
  return cors(request, NextResponse.json({
    mobileApiVersion: MOBILE_API_VERSION,
    aiConfigured: Boolean(process.env.OPENAI_API_KEY),
    authConfigured: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)),
    apiOnly: process.env.CLEARPTH_MOBILE_API_ONLY === "true",
  }));
}

export async function POST(request: Request, context: Context) {
  if (!mobileOriginAllowed(request.headers.get("origin"))) return error(request, "Origin is not allowed.", 403);
  const handler = handlers.get((await context.params).action);
  if (!handler) return error(request, "Not found.", 404);
  try {
    const user = await mobileAccount(request);
    if (!user) return error(request, "Sign in to continue.", 401);
    if (!allowMobileRequest(user.id)) return error(request, "Please pause a moment before trying again.", 429);
    let body: string;
    try { body = await readMobileBody(request); }
    catch { return error(request, "The request is invalid or too large.", 400); }
    return cors(request, await handler(new Request(request.url, { method: "POST", headers: request.headers, body, signal: request.signal })));
  } catch {
    return error(request, "Your reflection could not be completed. Please try again.", 503);
  }
}
