import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { GUEST_COOKIE } from "@/lib/auth/constants";
import { getSupabaseConfig } from "@/lib/supabase/env";

/**
 * Refreshes the Supabase session cookie and applies coarse route protection.
 * The dashboard layout re-checks access on the server, so this is not the only gate.
 */
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  let response = NextResponse.next({ request });
  let signedIn = false;

  const config = getSupabaseConfig();
  if (config) {
    const supabase = createServerClient(config.url, config.key, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (cookiesToSet) => {
          for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        },
      },
    });

    try {
      const { data } = await supabase.auth.getUser();
      signedIn = data.user !== null;
    } catch {
      signedIn = false;
    }
  }

  const { pathname, search } = request.nextUrl;
  const isGuest = request.cookies.get(GUEST_COOKIE)?.value === "1";

  function redirectTo(path: string, next?: string): NextResponse {
    const url = request.nextUrl.clone();
    url.pathname = path;
    url.search = next ? `?next=${encodeURIComponent(next)}` : "";
    const redirect = NextResponse.redirect(url);
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    return redirect;
  }

  if (pathname.startsWith("/dashboard") && !signedIn && !isGuest) {
    return redirectTo("/login", `${pathname}${search}`);
  }
  if ((pathname === "/login" || pathname === "/signup") && signedIn && request.nextUrl.searchParams.get("error") !== "workspace") {
    return redirectTo("/dashboard");
  }

  return response;
}
