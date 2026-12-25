import { createHmac, timingSafeEqual } from "node:crypto";

/** One secret per store, derived so it never needs to be stored. */
export const webhookSecret = (storeId: string, key: string) => createHmac("sha256", key).update(`woo-webhook:${storeId}`).digest("hex");

/** Equal-time comparison of two strings. */
export function safeEqual(a: string, b: string) {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
}

export const validSignature = (body: string, signature: string, secret: string) => safeEqual(createHmac("sha256", secret).update(body, "utf8").digest("base64"), signature);
