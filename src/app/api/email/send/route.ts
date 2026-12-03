import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { getSession } from "@/lib/auth/session";
import { getEmailConfig } from "@/lib/email/config";
import { EmailError, MAX_BODY, MAX_SUBJECT, sendLeadEmail, type EmailErrorCode } from "@/lib/email/send";
import { createRateLimiter } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";

const limited = createRateLimiter({ windowMs: 60_000, max: 12 });

const bodySchema = z.object({
  leadId: z.string().uuid(),
  subject: z.string().min(1).max(MAX_SUBJECT * 2),
  body: z.string().min(1).max(MAX_BODY * 2),
});

const STATUS: Record<EmailErrorCode, number> = {
  not_configured: 503,
  invalid: 400,
  no_recipient: 422,
  suppressed: 409,
  limit: 429,
  provider: 502,
  forbidden: 403,
};

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session || session.mode !== "user") {
    return NextResponse.json({ error: "Sign in with a real account to send email." }, { status: 401 });
  }
  if (session.role === "viewer") {
    return NextResponse.json({ error: "Your role in this workspace is view-only, so you cannot send email." }, { status: 403 });
  }
  if (limited(session.id)) {
    return NextResponse.json({ error: "You are sending too quickly. Wait a minute and try again." }, { status: 429 });
  }

  const raw = await request.text();
  if (raw.length > 60_000) return NextResponse.json({ error: "That message is too large." }, { status: 413 });

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "The request must be valid JSON." }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(payload);
  if (!parsed.success) return NextResponse.json({ error: "Choose a lead and write a subject and message." }, { status: 400 });

  try {
    const supabase = await createClient();
    const email = await sendLeadEmail({
      supabase,
      config: getEmailConfig(),
      user: { id: session.id, name: session.name, email: session.email },
      workspaceId: session.workspaceId,
      leadId: parsed.data.leadId,
      subject: parsed.data.subject,
      body: parsed.data.body,
    });
    return NextResponse.json({ email }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof EmailError) return NextResponse.json({ error: error.message, code: error.code }, { status: STATUS[error.code] });
    console.error("[api/email/send] unexpected failure:", error);
    return NextResponse.json({ error: "The email could not be sent. Try again in a moment." }, { status: 500 });
  }
}
