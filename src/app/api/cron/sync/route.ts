import { NextResponse } from "next/server";

import { saveItems } from "@/lib/commerce/save";
import { safeEqual } from "@/lib/commerce/webhook";
import { woo } from "@/lib/commerce/woo-client";
import { decrypt, RESOURCES } from "@/lib/commerce/woocommerce";
import { createAdminClient } from "@/lib/supabase/admin";

const PATHS = { products: "products", customers: "customers", orders: "orders", reviews: "products/reviews", coupons: "coupons" };
const EVERY_MS = 55 * 60_000;

/** Syncs one page of one due store per call, so it stays within serverless time limits. */
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !safeEqual(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  const db = createAdminClient();
  const key = process.env.STORE_ENCRYPTION_KEY;
  if (!db || !key) return NextResponse.json({ error: "Not configured." }, { status: 503 });

  const due = new Date(Date.now() - EVERY_MS).toISOString();
  const { data: store, error } = await db.from("stores").select("id, workspace_id, url, last_synced_at, cursor_resource, cursor_page, cycle_started_at")
    .eq("platform", "woocommerce").neq("status", "disconnected")
    .or(`cycle_started_at.not.is.null,last_synced_at.is.null,last_synced_at.lt.${due}`)
    .or(`last_attempt_at.is.null,last_attempt_at.lt.${due}`)
    .order("last_synced_at", { ascending: true, nullsFirst: true }).limit(1).maybeSingle();
  if (error) return NextResponse.json({ error: "Stores could not be read." }, { status: 500 });
  if (!store) return NextResponse.json({ more: false });

  const started = store.cycle_started_at ?? new Date().toISOString();
  const resource = RESOURCES[store.cursor_resource] ?? RESOURCES[0];
  try {
    const { data: keys } = await db.from("store_secrets").select("encrypted").eq("store_id", store.id).single();
    if (!keys) throw new Error("The store keys are missing.");
    // Products and orders only fetch what changed since the last full cycle.
    const since = store.last_synced_at && (resource === "products" || resource === "orders") ? `&dates_are_gmt=true&modified_after=${encodeURIComponent(new Date(store.last_synced_at).toISOString().slice(0, 19))}` : "";
    const { data, pages } = await woo(store.url, `${PATHS[resource]}?per_page=50&page=${store.cursor_page}${since}`, decrypt(keys.encrypted, key));
    await saveItems(db, store.workspace_id, store.id, resource, data);
    const nextResource = store.cursor_page >= pages ? store.cursor_resource + 1 : store.cursor_resource;
    const finished = nextResource >= RESOURCES.length;
    await db.from("stores").update(finished
      ? { status: "connected", last_error: null, last_synced_at: started, cycle_started_at: null, cursor_resource: 0, cursor_page: 1 }
      : { cycle_started_at: started, cursor_resource: nextResource, cursor_page: store.cursor_page >= pages ? 1 : store.cursor_page + 1 }).eq("id", store.id);
    if (finished) await db.from("sync_logs").insert({ workspace_id: store.workspace_id, store_id: store.id, ok: true, message: "Scheduled sync finished" });
  } catch (cause) {
    await db.from("sync_logs").insert({ workspace_id: store.workspace_id, store_id: store.id, ok: false, message: cause instanceof Error ? cause.message : "Sync failed." });
    // Marked as tried, so one broken store does not block the others.
    await db.from("stores").update({ status: "error", last_error: cause instanceof Error ? cause.message : "Sync failed.", last_attempt_at: new Date().toISOString(), cycle_started_at: null, cursor_resource: 0, cursor_page: 1 }).eq("id", store.id);
  }
  return NextResponse.json({ more: true });
}
