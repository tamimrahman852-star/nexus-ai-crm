import { NextResponse } from "next/server";
import { z } from "zod";

import { getSession } from "@/lib/auth/session";
import { saveItems } from "@/lib/commerce/save";
import { woo } from "@/lib/commerce/woo-client";
import { webhookSecret } from "@/lib/commerce/webhook";
import { decrypt, encrypt, RESOURCES, type Resource } from "@/lib/commerce/woocommerce";
import { assertPublicUrl } from "@/lib/net/safe-fetch";
import { createAdminClient } from "@/lib/supabase/admin";

const PER_PAGE = 50;
const PATHS: Record<Resource, string> = { products: "products", customers: "customers", orders: "orders", reviews: "products/reviews", coupons: "coupons" };

const body = z.union([
  z.object({ action: z.literal("connect"), url: z.string().max(300), key: z.string().startsWith("ck_").max(100), secret: z.string().startsWith("cs_").max(100) }),
  z.object({ action: z.literal("sync"), storeId: z.string().uuid(), resource: z.enum(RESOURCES), page: z.number().int().min(1) }),
  z.object({ action: z.literal("disconnect"), storeId: z.string().uuid() }),
  z.object({ action: z.literal("webhook"), storeId: z.string().uuid() }),
]);

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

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

    if (input.action === "webhook") {
      const site = process.env.NEXT_PUBLIC_SITE_URL ?? new URL(request.url).origin;
      return NextResponse.json({ url: `${site.replace(/\/+$/, "")}/api/webhooks/woocommerce/${store.id}`, secret: webhookSecret(store.id, encryptionKey) });
    }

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
    const count = await saveItems(db, ws, store.id, resource, data);
    const done = page >= pages;
    if (done && resource === RESOURCES[RESOURCES.length - 1]) {
      await db.from("stores").update({ status: "connected", last_synced_at: new Date().toISOString(), last_error: null }).eq("id", store.id);
      await db.from("sync_logs").insert({ workspace_id: ws, store_id: store.id, ok: true, message: "Manual sync finished" });
    }
    return NextResponse.json({ count, done });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "The store could not be reached.";
    if (input.action === "sync") {
      await db.from("stores").update({ status: "error", last_error: message }).eq("id", input.storeId).eq("workspace_id", ws);
      await db.from("sync_logs").insert({ workspace_id: ws, store_id: input.storeId, ok: false, message });
    }
    return fail(message, 502);
  }
}
