import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";

import { getSession } from "@/lib/auth/session";
import { encrypt } from "@/lib/commerce/woocommerce";
import { assertPublicUrl } from "@/lib/net/safe-fetch";
import { createAdminClient } from "@/lib/supabase/admin";

const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("createKey"), name: z.string().trim().min(1).max(60) }),
  z.object({ action: z.literal("revokeKey"), id: z.string().uuid() }),
  z.object({ action: z.literal("createWebhook"), url: z.string().url().startsWith("https://").max(300) }),
  z.object({ action: z.literal("deleteWebhook"), id: z.string().uuid() }),
]);
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

async function context() {
  const session = await getSession();
  if (session?.mode !== "user" || (session.role !== "owner" && session.role !== "admin")) return null;
  const db = createAdminClient();
  return db && { db, ws: session.workspaceId };
}

export async function GET() {
  const c = await context();
  if (!c) return fail("Only owners and admins can use this.", 403);
  const [keys, hooks, log] = await Promise.all([
    c.db.from("api_keys").select("id, name, prefix, last_used_at").eq("workspace_id", c.ws).is("revoked_at", null),
    c.db.from("webhooks").select("id, url").eq("workspace_id", c.ws),
    c.db.from("webhook_deliveries").select("id, event, attempts, delivered_at, last_error").eq("workspace_id", c.ws).order("created_at", { ascending: false }).limit(10),
  ]);
  if (keys.error || hooks.error || log.error) return fail("Could not be loaded.", 500);
  return NextResponse.json({ keys: keys.data, webhooks: hooks.data, deliveries: log.data });
}

export async function POST(request: Request) {
  const c = await context();
  if (!c) return fail("Only owners and admins can use this.", 403);
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Check the name or the https:// address.", 400);
  const data = parsed.data;

  if (data.action === "createKey") {
    const secret = `nxs_${randomBytes(24).toString("hex")}`;
    const { error } = await c.db.from("api_keys").insert({ workspace_id: c.ws, name: data.name, prefix: secret.slice(0, 10), hash: createHash("sha256").update(secret).digest("hex") });
    return error ? fail("The key was not created.", 500) : NextResponse.json({ secret });
  }
  if (data.action === "createWebhook") {
    const key = process.env.STORE_ENCRYPTION_KEY;
    if (!key) return fail("Set STORE_ENCRYPTION_KEY first.", 503);
    try {
      assertPublicUrl(data.url);
    } catch {
      return fail("That address is not allowed.", 400);
    }
    const secret = randomBytes(24).toString("hex");
    const { error } = await c.db.from("webhooks").insert({ workspace_id: c.ws, url: data.url, encrypted_secret: encrypt(secret, key) });
    return error ? fail("The webhook was not saved.", 500) : NextResponse.json({ secret });
  }
  const { error } = data.action === "revokeKey"
    ? await c.db.from("api_keys").update({ revoked_at: new Date().toISOString() }).eq("id", data.id).eq("workspace_id", c.ws)
    : await c.db.from("webhooks").delete().eq("id", data.id).eq("workspace_id", c.ws);
  return error ? fail("It was not removed.", 500) : NextResponse.json({});
}
