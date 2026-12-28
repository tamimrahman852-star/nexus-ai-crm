import "server-only";
import { createHmac } from "node:crypto";

import type { ShopifyResource } from "@/lib/commerce/shopify";
import { safeEqual } from "@/lib/commerce/webhook";

export const TOPICS: Record<string, ShopifyResource> = {
  ORDERS_CREATE: "orders", ORDERS_UPDATED: "orders", PRODUCTS_CREATE: "products", PRODUCTS_UPDATE: "products", CUSTOMERS_CREATE: "customers", CUSTOMERS_UPDATE: "customers",
};

/** Shopify signs the raw body with the app's client secret. */
export const validShopify = (body: string, signature: string, secret: string) => safeEqual(createHmac("sha256", secret).update(body, "utf8").digest("base64"), signature);

/** Subscribes the store to our address. Returns the topics Shopify refused, with its reason. */
export async function subscribe(shop: string, token: string, uri: string): Promise<string[]> {
  const failed: string[] = [];
  for (const topic of Object.keys(TOPICS)) {
    const response = await fetch(`https://${shop}/admin/api/2026-07/graphql.json`, {
      method: "POST",
      redirect: "error",
      headers: { "X-Shopify-Access-Token": token, "Content-Type": "application/json" },
      body: JSON.stringify({ query: "mutation($topic: WebhookSubscriptionTopic!, $sub: WebhookSubscriptionInput!) { webhookSubscriptionCreate(topic: $topic, webhookSubscription: $sub) { userErrors { message } } }", variables: { topic, sub: { uri, format: "JSON" } } }),
      signal: AbortSignal.timeout(10_000),
    }).catch(() => null);
    const data = (await response?.json().catch(() => null)) as { errors?: { message: string }[]; data?: { webhookSubscriptionCreate?: { userErrors: { message: string }[] } } } | null;
    const problem = data?.errors?.[0]?.message ?? data?.data?.webhookSubscriptionCreate?.userErrors[0]?.message ?? (response?.ok ? null : "no answer");
    // An address that is already subscribed is fine.
    if (problem && !/already been taken/i.test(problem)) failed.push(`${topic}: ${problem}`);
  }
  return failed;
}
