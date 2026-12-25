import { NextResponse } from "next/server";

import { pullShopify, SHOPIFY_RESOURCES, shopifyToken } from "@/lib/commerce/shopify";
import { safeEqual } from "@/lib/commerce/webhook";
import { decrypt } from "@/lib/commerce/woocommerce";
import { createAdminClient } from "@/lib/supabase/admin";

/** One page of one Shopify store per call. A new cycle starts an hour after the last one. */
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !safeEqual(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  const db = createAdminClient();
  const key = process.env.STORE_ENCRYPTION_KEY;
  if (!db || !key) return NextResponse.json({ error: "Not configured." }, { status: 503 });
  const due = new Date(Date.now() - 55 * 60_000).toISOString();
  const { data: store } = await db.from("stores").select("id, workspace_id, url, shopify_cursor").eq("platform", "shopify").neq("status", "disconnected")
    .or(`shopify_cursor.not.is.null,last_attempt_at.is.null,last_attempt_at.lt.${due}`).order("last_attempt_at", { ascending: true, nullsFirst: true }).limit(1).maybeSingle();
  if (!store) return NextResponse.json({ more: false });

  const at = (store.shopify_cursor ?? { step: 0, after: null }) as { step: number; after: string | null };
  const resource = SHOPIFY_RESOURCES[at.step] ?? "products";
  try {
    const { data: keys } = await db.from("store_secrets").select("encrypted").eq("store_id", store.id).single();
    if (!keys) throw new Error("The store keys are missing.");
    const [clientId, clientSecret] = JSON.parse(decrypt(keys.encrypted, key)) as string[];
    const { next } = await pullShopify(db, store, await shopifyToken(new URL(store.url).hostname, clientId, clientSecret), resource, at.after);
    const cursor = next ? { step: at.step, after: next } : at.step + 1 < SHOPIFY_RESOURCES.length ? { step: at.step + 1, after: null } : null;
    await db.from("stores").update({ shopify_cursor: cursor, last_attempt_at: new Date().toISOString(), ...(!cursor && { status: "connected", last_error: null, last_synced_at: new Date().toISOString() }) }).eq("id", store.id);
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "Sync failed.";
    await db.from("stores").update({ status: "error", last_error: message, shopify_cursor: null, last_attempt_at: new Date().toISOString() }).eq("id", store.id);
    await db.from("sync_logs").insert({ workspace_id: store.workspace_id, store_id: store.id, ok: false, message });
  }
  return NextResponse.json({ more: true });
}
