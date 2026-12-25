import { NextResponse } from "next/server";
import { z } from "zod";

import { saveItems } from "@/lib/commerce/save";
import { validSignature, webhookSecret } from "@/lib/commerce/webhook";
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
  // WooCommerce's test ping when a webhook is created carries no data.
  if (/^webhook_id=\d+$/.test(raw)) return reply(200);
  if (!validSignature(raw, request.headers.get("x-wc-webhook-signature") ?? "", webhookSecret(storeId, key))) return reply(401);

  const { data: store } = await db.from("stores").select("id, workspace_id, status").eq("id", storeId).maybeSingle();
  if (!store || store.status === "disconnected") return reply(404);

  const topic = request.headers.get("x-wc-webhook-topic") ?? "";
  const [kind, event] = topic.split(".");
  const resource = kind === "order" ? "orders" : kind === "product" ? "products" : kind === "customer" ? "customers" : null;
  if (!resource) return reply(200);

  const delivery = request.headers.get("x-wc-webhook-delivery-id") ?? crypto.randomUUID();
  const entry = { store_id: store.id, workspace_id: store.workspace_id, delivery_id: delivery, topic };
  const { data: seen } = await db.from("webhook_events").select("ok").eq("store_id", store.id).eq("delivery_id", delivery).maybeSingle();
  if (seen?.ok) return reply(200);
  await db.from("webhook_events").upsert(entry);

  try {
    const item = JSON.parse(raw);
    const table = resource === "customers" ? "store_customers" : resource;
    const match = { store_id: store.id, source_id: String(item.id) };
    if (event === "deleted") {
      // Rows stay because orders point at them; a removed customer's personal details are cleared.
      const change = resource === "customers" ? { full_name: "", email: null, phone: null, country: null } : { status: resource === "orders" ? "trash" : "deleted" };
      const { error } = await db.from(table).update(change).match(match);
      if (error) throw error;
    } else {
      const { data: current } = await db.from(table).select("source_updated_at").match(match).maybeSingle();
      // A late, older delivery must not overwrite newer data.
      const stale = current?.source_updated_at && item.date_modified_gmt && Date.parse(current.source_updated_at) > Date.parse(`${item.date_modified_gmt}Z`);
      if (!stale) await saveItems(db, store.workspace_id, store.id, resource, [item]);
    }
    await db.from("webhook_events").update({ ok: true }).eq("store_id", store.id).eq("delivery_id", delivery);
    return reply(200);
  } catch {
    return reply(500);
  }
}
