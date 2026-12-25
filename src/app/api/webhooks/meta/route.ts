import { createHmac } from "node:crypto";
import { after, NextResponse } from "next/server";

import { handleIncoming, type Incoming, type Kind } from "@/lib/commerce/social";
import { safeEqual } from "@/lib/commerce/webhook";
import { createAdminClient } from "@/lib/supabase/admin";

interface Value { item?: string; verb?: string; comment_id?: string; message?: string; id?: string; text?: string; from?: { id: string }; metadata?: { phone_number_id: string }; messages?: { id: string; from: string; text?: { body: string } }[] }
interface Payload {
  object?: string;
  entry?: { id: string; changes?: { field: string; value: Value }[]; messaging?: { sender: { id: string }; message?: { mid: string; text?: string; is_echo?: boolean } }[] }[];
}

/** Turns Meta's three payload shapes into one. The account's own messages are skipped, or it would answer itself forever. */
function read(payload: Payload): { account: string; item: Incoming }[] {
  const found: { account: string; item: Incoming }[] = [];
  const add = (account: string, kind: Kind, id: string, target: string, message: string) => found.push({ account, item: { id, kind, pageId: account, target, message } });
  const instagram = payload.object === "instagram";
  for (const entry of payload.entry ?? []) {
    for (const event of entry.messaging ?? []) {
      const { message, sender } = event;
      if (message?.text && !message.is_echo && sender.id !== entry.id) add(entry.id, instagram ? "ig_message" : "fb_message", message.mid, sender.id, message.text);
    }
    for (const { field, value } of entry.changes ?? []) {
      if (payload.object === "whatsapp_business_account") {
        const phone = value.metadata?.phone_number_id;
        for (const m of value.messages ?? []) if (phone && m.text) add(phone, "wa_message", m.id, m.from, m.text.body);
      } else if (value.from?.id === entry.id) {
        continue;
      } else if (instagram && field === "comments" && value.id && value.text) {
        add(entry.id, "ig_comment", value.id, value.id, value.text);
      } else if (field === "feed" && value.item === "comment" && value.verb === "add" && value.comment_id && value.message) {
        add(entry.id, "fb_comment", value.comment_id, value.comment_id, value.message);
      }
    }
  }
  return found;
}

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

  const payload = JSON.parse(raw) as Payload;
  // Answer Meta at once; the AI work carries on afterwards.
  after(async () => {
    for (const { item, account } of read(payload)) {
      const { data: page } = await db.from("social_pages").select("workspace_id").eq("page_id", account).maybeSingle();
      if (page) await handleIncoming(db, page.workspace_id, item);
    }
  });
  return NextResponse.json({ ok: true });
}
