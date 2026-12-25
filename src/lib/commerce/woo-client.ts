import "server-only";
import { fetch } from "undici";

import { assertPublicUrl, guardedAgent } from "@/lib/net/safe-fetch";

/** One WooCommerce REST call, limited to public addresses and with redirects refused. */
export async function woo(base: string, path: string, auth: string, body?: object) {
  const url = assertPublicUrl(`${base}/wp-json/wc/v3/${path}`);
  const response = await fetch(url, {
    method: body ? "PUT" : "GET",
    body: body ? JSON.stringify(body) : undefined,
    dispatcher: guardedAgent,
    redirect: "error",
    signal: AbortSignal.timeout(20_000),
    headers: { Authorization: `Basic ${Buffer.from(auth).toString("base64")}`, "Content-Type": "application/json" },
  });
  if (!response.ok) throw new Error(response.status === 401 || response.status === 403 ? "The store refused these API keys." : `The store answered with status ${response.status}.`);
  return { data: (await response.json()) as { id: number }[], pages: Number(response.headers.get("x-wp-totalpages") ?? 1) };
}

/** A write to the store: WooCommerce order notes, or WordPress comments for review replies. */
export async function storePost(base: string, path: string, auth: string, body: object) {
  const response = await fetch(assertPublicUrl(`${base}/wp-json/${path}`), {
    method: "POST",
    body: JSON.stringify(body),
    dispatcher: guardedAgent,
    redirect: "error",
    signal: AbortSignal.timeout(20_000),
    headers: { Authorization: `Basic ${Buffer.from(auth).toString("base64")}`, "Content-Type": "application/json" },
  });
  if (!response.ok) throw new Error(`The store answered with status ${response.status}.`);
}
