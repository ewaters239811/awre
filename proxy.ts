import { NextResponse, type NextRequest } from "next/server";
import { MOBILE_ACTIONS } from "@/lib/server/mobile-api";

const mobilePaths = new Set([
  "/api/mobile/health",
  ...MOBILE_ACTIONS.map((action) => `/api/mobile/${action}`),
]);

export function proxy(request: NextRequest) {
  // Set only on the mobile preview branch, never on the live website.
  if (process.env.CLEARPTH_MOBILE_API_ONLY !== "true") return NextResponse.next();
  if (mobilePaths.has(request.nextUrl.pathname)) return NextResponse.next();
  return NextResponse.json({ error: "Not found." }, {
    status: 404,
    headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" },
  });
}

export const config = { matcher: "/:path*" };
