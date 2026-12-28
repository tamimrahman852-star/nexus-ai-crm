import { after, NextResponse } from "next/server";
import { z } from "zod";

import { pullShopify, shopifyToken } from "@/lib/commerce/shopify";
import { TOPICS, validShopify } from "@/lib/commerce/shopify-webhooks";
import { decrypt } from "@/lib/commerce/woocommerce";
import { createAdminClient } from "@/lib/supabase/admin";

const reply = (status: number) => NextResponse.json({ ok: status === 200 }, { status });

export async function POST(request: Request, { params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  const db = createAdminClient();
  const key = process.env.STORE_ENCRYPTION_KEY;
  if (!db || !key) return reply(503);
  if (!z.string().uuid().safeParse(storeId).success) return reply(404);
  const raw = await request.text();
  if (raw.length > 1_000_000) return reply(413);

  const { data: store } = await db.from("stores").select("id, workspace_id, url, status").eq("id", storeId).eq("platform", "shopify").maybeSingle();
  if (!store || store.status === "disconnected") return reply(404);
  const { data: saved } = await db.from("store_secrets").select("encrypted").eq("store_id", store.id).maybeSingle();
  if (!saved) return reply(404);
  const [clientId, clientSecret] = JSON.parse(decrypt(saved.encrypted, key)) as string[];
  if (!validShopify(raw, request.headers.get("x-shopify-hmac-sha256") ?? "", clientSecret)) return reply(401);

  const topic = (request.headers.get("x-shopify-topic") ?? "").replace("/", "_").toUpperCase();
  const resource = TOPICS[topic];
  const id = Number((JSON.parse(raw) as { id?: unknown }).id);
  if (!resource || !Number.isSafeInteger(id) || id <= 0) return reply(200);
  // Shopify wants a quick answer; the record is then read back from the store, so a late delivery cannot restore old data.
  after(async () => {
    try {
      const token = await shopifyToken(new URL(store.url).hostname, clientId, clientSecret);
      await pullShopify(db, store, token, resource, null, `id:${id}`);
    } catch {
      // The scheduled sync picks it up.
    }
  });
  return reply(200);
}
