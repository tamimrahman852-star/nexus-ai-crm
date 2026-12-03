import { NextResponse } from "next/server";

import { getSession } from "@/lib/auth/session";
import { getEmailConfig, isEmailConfigured } from "@/lib/email/config";
import { isAdminConfigured } from "@/lib/supabase/admin";

/** Tells the Integrations page what is set up. It never reveals a key. */
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in first." }, { status: 401 });

  const config = getEmailConfig();
  return NextResponse.json(
    {
      sendingConfigured: isEmailConfigured(config),
      fromAddress: config.fromAddress,
      trackingEnabled: config.trackingEnabled,
      siteUrl: config.siteUrl,
      webhookConfigured: Boolean(process.env.RESEND_WEBHOOK_SECRET),
      captureEnabled: isAdminConfigured(),
      dailyLimit: config.dailyLimit,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
