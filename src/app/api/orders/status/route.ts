import { NextResponse } from "next/server";
import { z } from "zod";

import { getSession } from "@/lib/auth/session";
import { storeAccess } from "@/lib/commerce/autopilot";
import { woo } from "@/lib/commerce/woo-client";
import { createAdminClient } from "@/lib/supabase/admin";

const input = z.object({ orderId: z.string().uuid(), status: z.enum(["processing", "on-hold", "completed", "cancelled"]) });
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Changes an order on the WooCommerce store, then here. Only on an owner's or admin's click. */
export async function POST(request: Request) {
  const session = await getSession();
  if (session?.mode !== "user" || (session.role !== "owner" && session.role !== "admin")) return fail("Only owners and admins can change orders.", 403);
  const db = createAdminClient();
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!db || !parsed.success) return fail("That request is not valid.", 400);
  const ws = session.workspaceId;
  const { data: order } = await db.from("orders").select("source_id, store_id, stores!inner(platform)").eq("id", parsed.data.orderId).eq("workspace_id", ws).eq("stores.platform", "woocommerce").maybeSingle();
  if (!order) return fail("Only WooCommerce orders can be changed from here.", 404);
  try {
    const store = await storeAccess(db, ws, order.store_id);
    await woo(store.url, `orders/${encodeURIComponent(order.source_id)}`, store.auth, { status: parsed.data.status });
    await db.from("orders").update({ status: parsed.data.status }).eq("id", parsed.data.orderId).eq("workspace_id", ws);
    return NextResponse.json({ ok: true });
  } catch (cause) {
    return fail(cause instanceof Error ? cause.message : "The store could not be updated.", 502);
  }
}
