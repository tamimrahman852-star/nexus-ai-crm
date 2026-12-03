import { NextResponse, type NextRequest } from "next/server";

import { verifySvixSignature } from "@/lib/email/svix";
import { createAdminClient } from "@/lib/supabase/admin";

const EVENTS: Record<string, "delivered" | "bounced" | "complained" | "failed"> = {
  "email.delivered": "delivered",
  "email.bounced": "bounced",
  "email.complained": "complained",
  "email.failed": "failed",
};

/** Resend reports delivery, bounces, and spam complaints here. Each request is signature-checked first. */
export async function POST(request: NextRequest) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "Webhook signing is not configured." }, { status: 503 });

  const payload = await request.text();
  if (payload.length > 200_000) return NextResponse.json({ error: "Payload too large." }, { status: 413 });

  const valid = verifySvixSignature({
    secret,
    id: request.headers.get("svix-id"),
    timestamp: request.headers.get("svix-timestamp"),
    signature: request.headers.get("svix-signature"),
    payload,
  });
  if (!valid) return NextResponse.json({ error: "Invalid signature." }, { status: 401 });

  let event: { type?: string; data?: { email_id?: string; reason?: string; bounce?: { message?: string } } };
  try {
    event = JSON.parse(payload);
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const mapped = event.type ? EVENTS[event.type] : undefined;
  const providerId = event.data?.email_id;
  // Other event types (sent, opened, delayed) are acknowledged and ignored.
  if (!mapped || !providerId) return NextResponse.json({ ok: true, ignored: true });

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "The database is not configured." }, { status: 503 });

  const { data, error } = await admin.rpc("apply_email_delivery", {
    p_provider_id: providerId,
    p_event: mapped,
    p_detail: event.data?.bounce?.message ?? event.data?.reason ?? "",
  });
  if (error) {
    console.error("[webhooks/resend] could not apply event:", error.message);
    // A 500 makes Resend retry, which is what we want for a temporary database problem.
    return NextResponse.json({ error: "Could not record the event." }, { status: 500 });
  }
  return NextResponse.json({ ok: true, result: data });
}
