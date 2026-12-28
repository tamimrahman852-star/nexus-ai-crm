import { NextResponse } from "next/server";
import { z } from "zod";

import { getSession } from "@/lib/auth/session";
import { pullShopify, SHOP_DOMAIN, SHOPIFY_RESOURCES, shopifyToken } from "@/lib/commerce/shopify";
import { subscribe } from "@/lib/commerce/shopify-webhooks";
import { decrypt, encrypt } from "@/lib/commerce/woocommerce";
import { createAdminClient } from "@/lib/supabase/admin";

const input = z.union([
  z.object({ action: z.literal("connect"), shop: z.string().trim().toLowerCase().regex(SHOP_DOMAIN), clientId: z.string().min(10).max(100), clientSecret: z.string().min(10).max(200) }),
  z.object({ action: z.literal("webhooks"), storeId: z.string().uuid() }),
  z.object({ action: z.literal("sync"), storeId: z.string().uuid(), resource: z.enum(SHOPIFY_RESOURCES), after: z.string().max(500).nullable() }),
]);
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(request: Request) {
  const session = await getSession();
  if (session?.mode !== "user" || (session.role !== "owner" && session.role !== "admin")) return fail("Only owners and admins can manage stores.", 403);
  const db = createAdminClient();
  const key = process.env.STORE_ENCRYPTION_KEY;
  if (!db || !key) return fail("Set SUPABASE_SERVICE_ROLE_KEY and STORE_ENCRYPTION_KEY, then redeploy.", 503);
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Check the .myshopify.com address, client ID and client secret.", 400);
  const data = parsed.data;
  const ws = session.workspaceId;

  try {
    if (data.action === "connect") {
      await shopifyToken(data.shop, data.clientId, data.clientSecret);
      const store = await db.from("stores").insert({ workspace_id: ws, platform: "shopify", name: data.shop, url: `https://${data.shop}`, status: "connected" }).select("id").single();
      if (store.error) throw new Error("The store could not be saved.");
      const secret = await db.from("store_secrets").insert({ store_id: store.data.id, workspace_id: ws, encrypted: encrypt(JSON.stringify([data.clientId, data.clientSecret]), key) });
      if (secret.error) {
        await db.from("stores").delete().eq("id", store.data.id);
        throw new Error("The store keys could not be saved.");
      }
      return NextResponse.json({ storeId: store.data.id });
    }

    const { data: store } = await db.from("stores").select("id, workspace_id, url").eq("id", data.storeId).eq("workspace_id", ws).eq("platform", "shopify").maybeSingle();
    const { data: secret } = store ? await db.from("store_secrets").select("encrypted").eq("store_id", store.id).maybeSingle() : { data: null };
    if (!store || !secret) return fail("This store is not connected.", 404);
    const [clientId, clientSecret] = JSON.parse(decrypt(secret.encrypted, key)) as string[];
    const token = await shopifyToken(new URL(store.url).hostname, clientId, clientSecret);
    if (data.action === "webhooks") {
      const site = (process.env.NEXT_PUBLIC_SITE_URL ?? new URL(request.url).origin).replace(/\/+$/, "");
      const failed = await subscribe(new URL(store.url).hostname, token, `${site}/api/webhooks/shopify/${store.id}`);
      return NextResponse.json({ failed });
    }
    const result = await pullShopify(db, store, token, data.resource, data.after);
    if (!result.next && data.resource === "orders") {
      await db.from("stores").update({ status: "connected", last_error: null, last_synced_at: new Date().toISOString() }).eq("id", store.id);
      await db.from("sync_logs").insert({ workspace_id: ws, store_id: store.id, ok: true, message: "Shopify sync finished" });
    }
    return NextResponse.json(result);
  } catch (cause) {
    return fail(cause instanceof Error ? cause.message : "Shopify could not be reached.", 502);
  }
}
