import { NextResponse } from "next/server";
import { z } from "zod";

import { getSession } from "@/lib/auth/session";
import { storeAccess } from "@/lib/commerce/autopilot";
import { woo } from "@/lib/commerce/woo-client";
import { createAdminClient } from "@/lib/supabase/admin";

const input = z.object({ productId: z.string().uuid(), stock: z.number().int().min(0).max(1_000_000) });
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Sets stock on an owner's or admin's click: on the WooCommerce store first, or only here for CSV products. */
export async function POST(request: Request) {
  const session = await getSession();
  if (session?.mode !== "user" || (session.role !== "owner" && session.role !== "admin")) return fail("Only owners and admins can change stock.", 403);
  const db = createAdminClient();
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!db || !parsed.success) return fail("Enter a whole number, 0 or more.", 400);
  const ws = session.workspaceId;
  const { productId, stock } = parsed.data;
  const { data: product } = await db.from("products").select("source_id, store_id, stores!inner(platform)").eq("id", productId).eq("workspace_id", ws).maybeSingle();
  const platform = (product?.stores as unknown as { platform: string } | undefined)?.platform;
  if (!product || (platform !== "woocommerce" && platform !== "csv")) return fail("Change this product's stock on its own store.", 400);
  try {
    if (platform === "woocommerce") {
      const store = await storeAccess(db, ws, product.store_id);
      await woo(store.url, `products/${encodeURIComponent(product.source_id)}`, store.auth, { manage_stock: true, stock_quantity: stock });
    }
    const saved = await db.from("products").update({ stock_quantity: stock }).eq("id", productId).eq("workspace_id", ws);
    if (saved.error) throw new Error("The stock was not saved here.");
    return NextResponse.json({ ok: true });
  } catch (cause) {
    return fail(cause instanceof Error ? cause.message : "The store could not be updated.", 502);
  }
}
