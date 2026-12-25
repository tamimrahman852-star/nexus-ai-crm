import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";

import { getSession } from "@/lib/auth/session";
import { encrypt } from "@/lib/commerce/woocommerce";
import { googleToken, youtube } from "@/lib/commerce/youtube";
import { createAdminClient } from "@/lib/supabase/admin";

const COOKIE = "yt_oauth_state";
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Without a code this starts Google sign-in; Google then sends the owner back here with one. */
export async function GET(request: Request) {
  const session = await getSession();
  if (session?.mode !== "user" || (session.role !== "owner" && session.role !== "admin")) return fail("Only owners and admins can do this.", 403);
  const key = process.env.STORE_ENCRYPTION_KEY;
  const db = createAdminClient();
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!key || !db || !clientId || !process.env.GOOGLE_CLIENT_SECRET) return fail("Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, STORE_ENCRYPTION_KEY and SUPABASE_SERVICE_ROLE_KEY first.", 503);

  const url = new URL(request.url);
  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? url.origin).replace(/\/+$/, "");
  const redirectUri = `${site}/api/automation/youtube`;
  const code = url.searchParams.get("code");

  if (!code) {
    const state = randomBytes(16).toString("hex");
    const response = NextResponse.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, response_type: "code", scope: "https://www.googleapis.com/auth/youtube.force-ssl", access_type: "offline", prompt: "consent", state })}`);
    response.cookies.set(COOKIE, state, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 600 });
    return response;
  }

  // The state proves this browser started the sign-in.
  const expected = request.headers.get("cookie")?.match(new RegExp(`${COOKIE}=([a-f0-9]+)`))?.[1];
  if (!expected || url.searchParams.get("state") !== expected) return fail("The sign-in expired. Start again.", 400);
  try {
    const tokens = await googleToken({ grant_type: "authorization_code", code, redirect_uri: redirectUri });
    const channel = (await youtube<{ items?: { id: string }[] }>(tokens.access_token, "channels?part=id&mine=true")).items?.[0]?.id;
    if (!channel || !tokens.refresh_token) return fail("No YouTube channel was returned for that Google account.", 400);
    const { data: owner } = await db.from("social_pages").select("workspace_id").eq("page_id", channel).maybeSingle();
    if (owner && owner.workspace_id !== session.workspaceId) return fail("This channel is connected to another workspace.", 409);
    const saved = await db.from("social_pages").upsert({ page_id: channel, workspace_id: session.workspaceId, platform: "youtube", encrypted: encrypt(tokens.refresh_token, key) });
    if (saved.error) return fail("The channel was not saved.", 500);
    return NextResponse.redirect(`${site}/dashboard/autopilot`);
  } catch (cause) {
    return fail(cause instanceof Error ? cause.message : "YouTube could not be connected.", 502);
  }
}
