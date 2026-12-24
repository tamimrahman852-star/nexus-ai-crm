import { NextResponse } from "next/server";
import { fetch } from "undici";
import { z } from "zod";

import { getSession } from "@/lib/auth/session";
import { decrypt, encrypt, mappers, RESOURCES, type Resource } from "@/lib/commerce/woocommerce";
import { assertPublicUrl, guardedAgent } from "@/lib/net/safe-fetch";
import { createAdminClient } from "@/lib/supabase/admin";

const PER_PAGE = 50;
const PATHS: Record<Resource, string> = { products: "products", customers: "customers", orders: "orders", reviews: "products/reviews" };
const TABLES: Record<Resource, string> = { products: "products", customers: "store_customers", orders: "orders", reviews: "reviews" };

const body = z.union([
  z.object({ action: z.literal("connect"), url: z.string().max(300), key: z.string().startsWith("ck_").max(100), secret: z.string().startsWith("cs_").max(100) }),
  z.object({ action: z.literal("sync"), storeId: z.string().uuid(), resource: z.enum(RESOURCES), page: z.number().int().min(1) }),
  z.object({ action: z.literal("disconnect"), storeId: z.string().uuid() }),
]);

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

async function woo(base: string, path: string, auth: string) {
  const url = assertPublicUrl(`${base}/wp-json/wc/v3/${path}`);
  const response = await fetch(url, { dispatcher: guardedAgent, redirect: "error", signal: AbortSignal.timeout(20_000), headers: { Authorization: `Basic ${Buffer.from(auth).toString("base64")}` } });
  if (!response.ok) throw new Error(response.status === 401 || response.status === 403 ? "The store refused these API keys." : `The store answered with status ${response.status}.`);
  return { data: (await response.json()) as { id: number }[], pages: Number(response.headers.get("x-wp-totalpages") ?? 1) };
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session || session.mode !== "user") return fail("Sign in with a real account first.", 401);
  if (session.role !== "owner" && session.role !== "admin") return fail("Only owners and admins can manage stores.", 403);
  const db = createAdminClient();
  const encryptionKey = process.env.STORE_ENCRYPTION_KEY;
  if (!db || !encryptionKey) return fail("Set SUPABASE_SERVICE_ROLE_KEY and STORE_ENCRYPTION_KEY, then redeploy.", 503);
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Check the store address and keys (they start with ck_ and cs_).");
  const input = parsed.data;
  const ws = session.workspaceId;

  try {
    if (input.action === "connect") {
      const url = assertPublicUrl(input.url.trim());
      if (url.protocol !== "https:") return fail("The store address must start with https://");
      const base = `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
      const auth = `${input.key}:${input.secret}`;
      await woo(base, "products?per_page=1", auth);
      const { data: store, error } = await db.from("stores").insert({ workspace_id: ws, platform: "woocommerce", name: url.hostname, url: base, status: "connected" }).select("id").single();
      if (error) throw new Error("The store could not be saved.");
      const saved = await db.from("store_secrets").insert({ store_id: store.id, workspace_id: ws, encrypted: encrypt(auth, encryptionKey) });
      if (saved.error) {
        await db.from("stores").delete().eq("id", store.id);
        throw new Error("The store keys could not be saved.");
      }
      return NextResponse.json({ storeId: store.id });
    }

    const { data: store } = await db.from("stores").select("id, url").eq("id", input.storeId).eq("workspace_id", ws).maybeSingle();
    if (!store) return fail("Store not found.", 404);

    if (input.action === "disconnect") {
      // Keys are removed; data already synced stays.
      await db.from("store_secrets").delete().eq("store_id", store.id);
      await db.from("stores").update({ status: "disconnected" }).eq("id", store.id);
      return NextResponse.json({ ok: true });
    }

    const { data: secret } = await db.from("store_secrets").select("encrypted").eq("store_id", store.id).maybeSingle();
    if (!secret) return fail("This store is disconnected. Connect it again.", 409);
    const { resource, page } = input;
    const { data, pages } = await woo(store.url, `${PATHS[resource]}?per_page=${PER_PAGE}&page=${page}`, decrypt(secret.encrypted, encryptionKey));
    const owner = { workspace_id: ws, store_id: store.id };

    const idMap = async (table: string, column: string, values: string[]) => {
      if (!values.length) return new Map<string, string>();
      const { data: rows, error } = await db.from(table).select(`id, ${column}`).eq("store_id", store.id).in(column, values);
      if (error) throw new Error("Saved records could not be read.");
      return new Map((rows as unknown as Record<string, string>[]).map((row) => [row[column], row.id]));
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const items = data as any[];
    const customers = resource === "orders" ? await idMap("store_customers", "source_id", items.map((o) => String(o.customer_id))) : null;
    const reviewers = resource === "reviews" ? await idMap("store_customers", "email", items.map((r) => r.reviewer_email).filter(Boolean)) : null;
    const reviewed = resource === "reviews" ? await idMap("products", "source_id", items.map((r) => String(r.product_id))) : null;
    const rows = items.map((item) => ({
      ...owner,
      ...mappers[resource](item),
      ...(customers && { customer_id: customers.get(String(item.customer_id)) ?? null }),
      ...(reviewed && { product_id: reviewed.get(String(item.product_id)) ?? null, customer_id: reviewers?.get(item.reviewer_email) ?? null }),
    }));

    if (rows.length) {
      const { data: savedRows, error } = await db.from(TABLES[resource]).upsert(rows, { onConflict: "store_id,source_id" }).select("id, source_id");
      if (error) throw new Error(`${resource} could not be saved.`);
      if (resource === "orders") {
        const orderIds = new Map(savedRows.map((row) => [row.source_id, row.id]));
        const products = await idMap("products", "source_id", items.flatMap((o) => o.line_items.map((l: { product_id: number }) => String(l.product_id))));
        const lines = items.flatMap((o) => o.line_items.map((l: { id: number; product_id: number; name: string; quantity: number; total: string }) => ({ workspace_id: ws, order_id: orderIds.get(String(o.id)), product_id: products.get(String(l.product_id)) ?? null, source_id: String(l.id), name: l.name, quantity: l.quantity, total: Number(l.total) })));
        const cleared = await db.from("order_items").delete().in("order_id", [...orderIds.values()]);
        const added = lines.length ? await db.from("order_items").insert(lines) : { error: null };
        if (cleared.error || added.error) throw new Error("Order items could not be saved.");
      }
    }
    const done = page >= pages;
    if (done && resource === "reviews") await db.from("stores").update({ status: "connected", last_synced_at: new Date().toISOString(), last_error: null }).eq("id", store.id);
    return NextResponse.json({ count: rows.length, done });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "The store could not be reached.";
    if (input.action === "sync") await db.from("stores").update({ status: "error", last_error: message }).eq("id", input.storeId).eq("workspace_id", ws);
    return fail(message, 502);
  }
}
