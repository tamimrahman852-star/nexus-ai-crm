import { NextResponse, type NextRequest } from "next/server";

import { GUEST_COOKIE, GUEST_COOKIE_MAX_AGE_SECONDS } from "@/lib/auth/constants";

/** One-click guest demo: sets a marker cookie and opens the dashboard with in-memory sample data. */
export function GET(request: NextRequest) {
  const response = NextResponse.redirect(new URL("/dashboard", request.url));
  response.cookies.set(GUEST_COOKIE, "1", {
    path: "/",
    maxAge: GUEST_COOKIE_MAX_AGE_SECONDS,
    sameSite: "lax",
    secure: request.nextUrl.protocol === "https:",
  });
  return response;
}
