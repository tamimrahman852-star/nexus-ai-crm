import "server-only";

import type { createAdminClient } from "@/lib/supabase/admin";

type Db = NonNullable<ReturnType<typeof createAdminClient>>;
export const SHOPIFY_RESOURCES = ["products", "customers", "orders"] as const;
export type ShopifyResource = (typeof SHOPIFY_RESOURCES)[number];
export const SHOP_DOMAIN = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/;

/** Dev Dashboard apps trade their client id and secret for a token that lasts 24 hours. */
export async function shopifyToken(shop: string, clientId: string, clientSecret: string) {
  if (!SHOP_DOMAIN.test(shop)) throw new Error("Use the store's .myshopify.com address.");
  const response = await fetch(`https://${shop}/admin/oauth/access_token`, {
    method: "POST",
    redirect: "error",
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: clientId, client_secret: clientSecret }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error("Shopify refused these credentials. Check that the app is installed on this store and in the same organization.");
  return ((await response.json()) as { access_token: string }).access_token;
}

const money = "{ shopMoney { amount currencyCode } }";
const QUERIES: Record<ShopifyResource, string> = {
  products: "id title status updatedAt totalInventory productType variants(first: 1) { nodes { sku price } }",
  customers: "id firstName lastName updatedAt defaultEmailAddress { emailAddress } defaultPhoneNumber { phoneNumber } defaultAddress { countryCodeV2 }",
  orders: `id name createdAt updatedAt cancelledAt displayFinancialStatus displayFulfillmentStatus currencyCode customer { id } totalPriceSet ${money} totalRefundedSet ${money} totalTaxSet ${money} totalShippingPriceSet ${money} totalDiscountsSet ${money} lineItems(first: 50) { nodes { id title quantity product { id } originalTotalSet ${money} } }`,
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Node = any;
const tail = (gid: string) => gid.split("/").pop() ?? gid;
const amount = (set: Node) => Number(set?.shopMoney?.amount ?? 0);
const status = (o: Node) => (o.cancelledAt ? "cancelled" : o.displayFinancialStatus === "REFUNDED" ? "refunded" : !["PAID", "PARTIALLY_PAID", "PARTIALLY_REFUNDED"].includes(o.displayFinancialStatus) ? "pending" : o.displayFulfillmentStatus === "FULFILLED" ? "completed" : "processing");

/** Fetches and saves one page. Returns the cursor for the next page, or null when the resource is finished. */
export async function pullShopify(db: Db, store: { id: string; workspace_id: string; url: string }, token: string, resource: ShopifyResource, after: string | null, filter: string | null = null) {
  const response = await fetch(`https://${new URL(store.url).hostname}/admin/api/2026-07/graphql.json`, {
    method: "POST",
    redirect: "error",
    headers: { "X-Shopify-Access-Token": token, "Content-Type": "application/json" },
    body: JSON.stringify({ query: `query($after: String, $filter: String) { ${resource}(first: 25, after: $after, query: $filter) { nodes { ${QUERIES[resource]} } pageInfo { hasNextPage endCursor } } }`, variables: { after, filter } }),
    signal: AbortSignal.timeout(20_000),
  });
  const body = (await response.json().catch(() => null)) as Node;
  if (!response.ok || !body?.data?.[resource]) throw new Error(body?.errors?.[0]?.message ?? `Shopify answered with status ${response.status}.`);
  const { nodes, pageInfo } = body.data[resource];
  const owner = { workspace_id: store.workspace_id, store_id: store.id };
  const next: string | null = pageInfo.hasNextPage ? pageInfo.endCursor : null;
  if (!nodes.length) return { count: 0, next };

  const ids = async (table: string, values: string[]) => {
    const { data, error } = await db.from(table).select("id, source_id").eq("store_id", store.id).in("source_id", values);
    if (error) throw new Error("Saved records could not be read.");
    return new Map(data.map((row) => [row.source_id as string, row.id as string]));
  };
  const customers = resource === "orders" ? await ids("store_customers", nodes.map((o: Node) => tail(o.customer?.id ?? ""))) : null;
  const rows = nodes.map((n: Node) => {
    const base = { ...owner, source_id: tail(n.id), source_updated_at: n.updatedAt };
    if (resource === "products") return { ...base, name: n.title, status: n.status.toLowerCase(), categories: n.productType || null, stock_quantity: n.totalInventory, sku: n.variants.nodes[0]?.sku || null, price: n.variants.nodes[0]?.price ?? null };
    if (resource === "customers") return { ...base, full_name: `${n.firstName ?? ""} ${n.lastName ?? ""}`.trim(), email: n.defaultEmailAddress?.emailAddress ?? null, phone: n.defaultPhoneNumber?.phoneNumber ?? null, country: n.defaultAddress?.countryCodeV2 ?? null };
    return { ...base, status: status(n), payment_status: n.displayFinancialStatus?.toLowerCase() ?? null, currency: n.currencyCode, ordered_at: n.createdAt, customer_id: customers?.get(tail(n.customer?.id ?? "")) ?? null, total: amount(n.totalPriceSet), refunded_total: amount(n.totalRefundedSet), tax_total: amount(n.totalTaxSet), shipping_total: amount(n.totalShippingPriceSet), discount_total: amount(n.totalDiscountsSet) };
  });
  const table = resource === "customers" ? "store_customers" : resource;
  const saved = await db.from(table).upsert(rows, { onConflict: "store_id,source_id" }).select("id, source_id");
  if (saved.error) throw new Error(`${resource} could not be saved.`);

  if (resource === "orders") {
    const orderIds = new Map(saved.data.map((row) => [row.source_id, row.id]));
    const products = await ids("products", nodes.flatMap((o: Node) => o.lineItems.nodes.map((l: Node) => tail(l.product?.id ?? ""))));
    const lines = nodes.flatMap((o: Node) => o.lineItems.nodes.map((l: Node) => ({ workspace_id: store.workspace_id, order_id: orderIds.get(tail(o.id)), product_id: products.get(tail(l.product?.id ?? "")) ?? null, source_id: tail(l.id), name: l.title, quantity: l.quantity, total: amount(l.originalTotalSet) })));
    const cleared = await db.from("order_items").delete().in("order_id", [...orderIds.values()]);
    const added = lines.length ? await db.from("order_items").insert(lines) : { error: null };
    if (cleared.error || added.error) throw new Error("Order items could not be saved.");
  }
  return { count: rows.length, next };
}
