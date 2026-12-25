import { createHmac } from "node:crypto";
import { after, NextResponse } from "next/server";

import { handleComment } from "@/lib/commerce/social";
import { safeEqual } from "@/lib/commerce/webhook";
import { createAdminClient } from "@/lib/supabase/admin";

/** Meta's one-time check when the webhook is added. */
export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const token = process.env.META_VERIFY_TOKEN;
  if (!token || query.get("hub.mode") !== "subscribe" || !safeEqual(query.get("hub.verify_token") ?? "", token)) return new NextResponse("Forbidden", { status: 403 });
  return new NextResponse(query.get("hub.challenge") ?? "");
}

export async function POST(request: Request) {
  const secret = process.env.META_APP_SECRET;
  const db = createAdminClient();
  if (!secret || !db) return new NextResponse("Not configured", { status: 503 });
  const raw = await request.text();
  if (!safeEqual(request.headers.get("x-hub-signature-256") ?? "", `sha256=${createHmac("sha256", secret).update(raw, "utf8").digest("hex")}`)) return new NextResponse("Forbidden", { status: 401 });

  const payload = JSON.parse(raw) as { entry?: { id: string; changes?: { field: string; value: { item?: string; verb?: string; comment_id?: string; message?: string; from?: { id: string } } }[] }[] };
  // Answer Meta at once; the AI work carries on afterwards.
  after(async () => {
    for (const entry of payload.entry ?? []) {
      const { data: page } = await db.from("social_pages").select("workspace_id").eq("page_id", entry.id).maybeSingle();
      if (!page) continue;
      for (const { field, value } of entry.changes ?? []) {
        // The Page's own replies are skipped, or it would answer itself forever.
        if (field !== "feed" || value.item !== "comment" || value.verb !== "add" || !value.comment_id || !value.message || value.from?.id === entry.id) continue;
        await handleComment(db, page.workspace_id, entry.id, value.comment_id, value.message);
      }
    }
  });
  return NextResponse.json({ ok: true });
}
