import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

export { RESOURCES, type Resource } from "./resources";

const keyOf = (secret: string) => createHash("sha256").update(secret).digest();

export function encrypt(text: string, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyOf(secret), iv);
  const data = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}

export function decrypt(payload: string, secret: string): string {
  const raw = Buffer.from(payload, "base64");
  const decipher = createDecipheriv("aes-256-gcm", keyOf(secret), raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Raw = any;
const num = (v: unknown) => (v === "" || v == null || Number.isNaN(Number(v)) ? null : Number(v));
const date = (v: unknown) => (typeof v === "string" && v ? `${v}Z` : null);
const REVIEW_STATUS: Record<string, string> = { approved: "approved", hold: "pending", spam: "quarantined", trash: "hidden" };

export const mappers = {
  products: (p: Raw) => ({ source_id: String(p.id), source_updated_at: date(p.date_modified_gmt), name: p.name ?? "", sku: p.sku || null, price: num(p.regular_price || p.price), sale_price: num(p.sale_price), stock_quantity: num(p.stock_quantity), status: p.status ?? null }),
  customers: (c: Raw) => ({ source_id: String(c.id), source_updated_at: date(c.date_modified_gmt), full_name: `${c.first_name ?? ""} ${c.last_name ?? ""}`.trim(), email: c.email || null, phone: c.billing?.phone || null, country: c.billing?.country || null }),
  orders: (o: Raw) => ({ source_id: String(o.id), source_updated_at: date(o.date_modified_gmt), status: o.status ?? "pending", payment_status: o.date_paid_gmt ? "paid" : "unpaid", total: num(o.total) ?? 0, currency: o.currency ?? "USD", ordered_at: date(o.date_created_gmt) }),
  reviews: (r: Raw) => ({ source_id: String(r.id), rating: num(r.rating), content: String(r.review ?? "").replace(/<[^>]*>/g, "").trim(), verified_purchase: Boolean(r.verified), moderation_status: REVIEW_STATUS[r.status] ?? "pending" }),
};
