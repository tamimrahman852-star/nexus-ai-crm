import "server-only";

import { decrypt } from "@/lib/commerce/woocommerce";
import type { createAdminClient } from "@/lib/supabase/admin";

type Db = NonNullable<ReturnType<typeof createAdminClient>>;

export async function googleToken(params: Record<string, string>) {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID ?? "", client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "", ...params }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error("Google refused the sign-in. Connect the channel again.");
  return (await response.json()) as { access_token: string; refresh_token?: string };
}

export async function youtube<T>(accessToken: string, path: string, body?: object, method = body ? "POST" : "GET"): Promise<T> {
  const response = await fetch(`https://www.googleapis.com/youtube/v3/${path}`, {
    method,
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`YouTube answered with status ${response.status}.`);
  return (response.status === 204 ? null : await response.json()) as T;
}

export async function channelToken(db: Db, ws: string, channelId: string) {
  const { data } = await db.from("social_pages").select("encrypted").eq("page_id", channelId).eq("workspace_id", ws).single();
  if (!data) throw new Error("The channel is not connected.");
  return (await googleToken({ grant_type: "refresh_token", refresh_token: decrypt(data.encrypted, process.env.STORE_ENCRYPTION_KEY ?? "") })).access_token;
}
