import { createHmac } from "node:crypto";
import { NextResponse } from "next/server";
import { fetch } from "undici";

import { safeEqual } from "@/lib/commerce/webhook";
import { decrypt } from "@/lib/commerce/woocommerce";
import { assertPublicUrl, guardedAgent } from "@/lib/net/safe-fetch";
import { createAdminClient } from "@/lib/supabase/admin";

/** Sends due webhook deliveries. A failed one waits longer each time and stops after 5 tries. */
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !safeEqual(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  const db = createAdminClient();
  const key = process.env.STORE_ENCRYPTION_KEY;
  if (!db || !key) return NextResponse.json({ error: "Not configured." }, { status: 503 });
  const { data } = await db.from("webhook_deliveries").select("id, event, payload, attempts, created_at, webhooks!inner(url, encrypted_secret)")
    .is("delivered_at", null).lt("attempts", 5).lte("next_try_at", new Date().toISOString()).order("next_try_at").limit(10);

  await Promise.all((data ?? []).map(async (d) => {
    const hook = d.webhooks as unknown as { url: string; encrypted_secret: string };
    const attempts = d.attempts + 1;
    const next = new Date(Date.now() + 5 * 60_000 * 2 ** d.attempts).toISOString();
    // Claimed before sending, so overlapping runs do not send it twice.
    const claim = await db.from("webhook_deliveries").update({ attempts, next_try_at: next }).eq("id", d.id).eq("attempts", d.attempts).select("id");
    if (!claim.data?.length) return;
    try {
      const body = JSON.stringify({ delivery_id: d.id, event: d.event, created_at: d.created_at, data: d.payload });
      const response = await fetch(assertPublicUrl(hook.url), {
        method: "POST",
        body,
        dispatcher: guardedAgent,
        redirect: "error",
        signal: AbortSignal.timeout(5_000),
        headers: { "Content-Type": "application/json", "X-Nexus-Signature": `sha256=${createHmac("sha256", decrypt(hook.encrypted_secret, key)).update(body).digest("hex")}` },
      });
      if (!response.ok) throw new Error(`Status ${response.status}`);
      await db.from("webhook_deliveries").update({ delivered_at: new Date().toISOString(), last_error: null }).eq("id", d.id);
    } catch (cause) {
      await db.from("webhook_deliveries").update({ last_error: cause instanceof Error ? cause.message.slice(0, 200) : "Failed" }).eq("id", d.id);
    }
  }));
  return NextResponse.json({ more: data?.length === 10 });
}
