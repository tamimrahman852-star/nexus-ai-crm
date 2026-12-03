import { NextResponse } from "next/server";

import { getSession } from "@/lib/auth/session";
import { getEmailConfig, isEmailConfigured } from "@/lib/email/config";
import { createRateLimiter } from "@/lib/rate-limit";

const limited = createRateLimiter({ windowMs: 60_000, max: 3 });

/** Sends a test message to the signed-in user's own address, to check the Resend settings. */
export async function POST() {
  const session = await getSession();
  if (!session || session.mode !== "user" || !session.email) {
    return NextResponse.json({ error: "Sign in with a real account first." }, { status: 401 });
  }
  if (session.role !== "owner" && session.role !== "admin") {
    return NextResponse.json({ error: "Only owners and admins can send a test email." }, { status: 403 });
  }
  if (limited(session.id)) return NextResponse.json({ error: "Wait a minute before sending another test." }, { status: 429 });

  const config = getEmailConfig();
  if (!isEmailConfigured(config)) {
    return NextResponse.json({ error: "Add RESEND_API_KEY and EMAIL_FROM to the environment first." }, { status: 503 });
  }

  try {
    const response = await fetch(`${config.apiUrl}/emails`, {
      method: "POST",
      headers: { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: `NexusAI CRM <${config.fromAddress}>`,
        to: [session.email],
        subject: "Your NexusAI CRM email settings work",
        text: "This is a test message from NexusAI CRM. If you can read it, sending is set up correctly.",
      }),
      signal: AbortSignal.timeout(15_000),
    });
    const payload = (await response.json().catch(() => null)) as { message?: string } | null;
    if (!response.ok) {
      return NextResponse.json({ error: payload?.message || `The email service answered with status ${response.status}.` }, { status: 502 });
    }
    return NextResponse.json({ ok: true, sentTo: session.email });
  } catch {
    return NextResponse.json({ error: "The email service could not be reached." }, { status: 502 });
  }
}
