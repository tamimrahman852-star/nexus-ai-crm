import "server-only";

import { mappers, type Resource } from "@/lib/commerce/woocommerce";
import type { createAdminClient } from "@/lib/supabase/admin";

const TABLES: Record<Exclude<Resource, "variations">, string> = { products: "products", customers: "store_customers", orders: "orders", reviews: "reviews", coupons: "coupons" };

/** Writes a batch of WooCommerce records for one store. Safe to repeat: rows are matched on their source id. */
export async function saveItems(db: NonNullable<ReturnType<typeof createAdminClient>>, ws: string, storeId: string, resource: Exclude<Resource, "variations">, data: unknown[]) {
    const owner = { workspace_id: ws, store_id: storeId };

    const idMap = async (table: string, column: string, values: string[]) => {
      if (!values.length) return new Map<string, string>();
      const { data: rows, error } = await db.from(table).select(`id, ${column}`).eq("store_id", storeId).in(column, values);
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
    return rows.length;
}
