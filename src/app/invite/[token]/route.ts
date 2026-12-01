import { NextResponse, type NextRequest } from "next/server";

import { WORKSPACE_COOKIE, WORKSPACE_COOKIE_MAX_AGE_SECONDS } from "@/lib/auth/constants";
import { getSupabaseConfig } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function problem(request: NextRequest, message: string) {
  const url = new URL("/invite/problem", request.url);
  url.searchParams.set("message", message);
  return NextResponse.redirect(url);
}

/** Opens an invite link: signs the person in if needed, then adds them to the workspace. */
export async function GET(request: NextRequest, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  if (!UUID.test(token)) return problem(request, "This invite link is not valid.");
  if (!getSupabaseConfig()) return problem(request, "Accounts are not enabled on this deployment.");

  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) {
    const login = new URL("/login", request.url);
    login.searchParams.set("next", `/invite/${token}`);
    return NextResponse.redirect(login);
  }

  const { data: workspaceId, error } = await supabase.rpc("accept_workspace_invite", { p_token: token });
  if (error || typeof workspaceId !== "string") {
    return problem(request, error?.message || "The invite could not be accepted.");
  }

  const response = NextResponse.redirect(new URL("/dashboard/team", request.url));
  response.cookies.set(WORKSPACE_COOKIE, workspaceId, {
    path: "/",
    maxAge: WORKSPACE_COOKIE_MAX_AGE_SECONDS,
    sameSite: "lax",
    secure: request.nextUrl.protocol === "https:",
  });
  return response;
}
