import { after, NextResponse } from "next/server";

import { notify } from "@/lib/commerce/autopilot";
import { emailText, isAutomated } from "@/lib/commerce/inbound-email";
import { handleIncoming } from "@/lib/commerce/social";
import { verifySvixSignature } from "@/lib/email/svix";
import { createAdminClient } from "@/lib/supabase/admin";

const DAILY_LIMIT = 200;
const reply = (status: number) => NextResponse.json({ ok: status === 200 }, { status });

export async function POST(request: Request) {
  const secret = process.env.RESEND_INBOUND_SECRET;
  const apiKey = process.env.RESEND_API_KEY;
  const domain = process.env.INBOUND_EMAIL_DOMAIN?.trim().toLowerCase();
  const db = createAdminClient();
  if (!secret || !apiKey || !domain || !db) return reply(503);
  const payload = await request.text();
  if (payload.length > 200_000) return reply(413);
  const valid = verifySvixSignature({ secret, id: request.headers.get("svix-id"), timestamp: request.headers.get("svix-timestamp"), signature: request.headers.get("svix-signature"), payload });
  if (!valid) return reply(401);

  const event = JSON.parse(payload) as { type?: string; data?: { email_id?: string; from?: string; to?: string[] } };
  const { email_id: emailId, from, to } = event.data ?? {};
  if (event.type !== "email.received" || !emailId || !from || !to) return reply(200);
  const local = to.map((a) => a.toLowerCase().split("@")).find(([, d]) => d === domain)?.[0];
  if (!local || from.toLowerCase().endsWith(`@${domain}`)) return reply(200);
  const { data: inbox } = await db.from("email_inboxes").select("workspace_id").eq("local", local).maybeSingle();
  if (!inbox) return reply(200);
  const ws = inbox.workspace_id as string;
  const id = `email:${emailId}`;
  const [seen, today] = await Promise.all([
    db.from("social_comments").select("comment_id").eq("comment_id", id).maybeSingle(),
    db.from("social_comments").select("comment_id", { count: "exact", head: true }).eq("workspace_id", ws).eq("kind", "email").gte("created_at", new Date(Date.now() - 86_400_000).toISOString()),
  ]);
  if (seen.data || (today.count ?? 0) >= DAILY_LIMIT) return reply(200);

  // The webhook carries no body, so the email is fetched from Resend.
  const response = await fetch(`https://api.resend.com/emails/receiving/${encodeURIComponent(emailId)}`, { headers: { Authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(10_000) }).catch(() => null);
  if (!response?.ok) return reply(500);
  const mail = (await response.json()) as { subject?: string | null; text?: string | null; html?: string | null; headers?: Record<string, string> | null };
  if (isAutomated(from, mail.headers ?? {})) return reply(200);
  const message = emailText(mail.subject ?? null, mail.text ?? null, mail.html ?? null);

  after(async () => {
    const result = await handleIncoming(db, ws, { id, kind: "email", pageId: "email", target: from, message });
    if (result.action === "ignored") {
      // Autopilot is off: keep it for a person to answer.
      const saved = await db.from("social_comments").insert({ comment_id: id, workspace_id: ws, page_id: "email", kind: "email", target: from, message, status: "pending" });
      if (!saved.error) await notify(db, ws, `New email: "${message.slice(0, 80)}"`, true);
    }
  });
  return reply(200);
}
