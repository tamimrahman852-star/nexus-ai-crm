import "server-only";

import { saveItems } from "@/lib/commerce/save";
import { woo } from "@/lib/commerce/woo-client";
import type { Resource } from "@/lib/commerce/woocommerce";
import type { createAdminClient } from "@/lib/supabase/admin";

const PATHS = { products: "products", customers: "customers", orders: "orders", reviews: "products/reviews", coupons: "coupons" };

/** Fetches and saves one page of a resource. For variations a "page" is one variable product. */
export async function pullPage(db: NonNullable<ReturnType<typeof createAdminClient>>, store: { id: string; workspace_id: string; url: string }, resource: Resource, page: number, auth: string, since = "") {
  if (resource !== "variations") {
    const { data, pages } = await woo(store.url, `${PATHS[resource]}?per_page=50&page=${page}${since}`, auth);
    return { count: await saveItems(db, store.workspace_id, store.id, resource, data), pages };
  }

  const { data: parents, count, error } = await db.from("products").select("id, source_id, name", { count: "exact" })
    .eq("store_id", store.id).eq("type", "variable").neq("status", "deleted").order("id").range(page - 1, page - 1);
  if (error) throw new Error("Products could not be read.");
  const parent = parents[0];
  if (!parent) return { count: 0, pages: count ?? 0 };
  // WooCommerce returns at most 100 per request; more than that for one product is not fetched.
  const { data } = await woo(store.url, `products/${encodeURIComponent(parent.source_id)}/variations?per_page=100`, auth);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rows = (data as any[]).map((v) => ({
    workspace_id: store.workspace_id,
    store_id: store.id,
    product_id: parent.id,
    source_id: String(v.id),
    name: parent.name,
    attributes: (v.attributes ?? []).map((a: { name: string; option: string }) => `${a.name}: ${a.option}`).join(", ") || null,
    sku: v.sku || null,
    price: v.price === "" || v.price == null ? null : Number(v.price),
    stock_quantity: typeof v.stock_quantity === "number" ? v.stock_quantity : null,
  }));
  if (rows.length) {
    const saved = await db.from("product_variants").upsert(rows, { onConflict: "store_id,source_id" });
    if (saved.error) throw new Error("Variations could not be saved.");
  }
  return { count: rows.length, pages: count ?? 0 };
}
