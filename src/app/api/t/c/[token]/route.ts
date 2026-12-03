import { NextResponse, type NextRequest } from "next/server";

import { getEmailConfig } from "@/lib/email/config";
import { verifyClick } from "@/lib/email/signing";
import { createAdminClient } from "@/lib/supabase/admin";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Click tracking. The destination is part of the signed link, so this can only ever redirect to
 * an address that was really written into an email. Anything else is refused.
 */
export async function GET(request: NextRequest, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const target = request.nextUrl.searchParams.get("u") ?? "";
  const signature = request.nextUrl.searchParams.get("s") ?? "";
  const { trackingSecret } = getEmailConfig();

  let destination: URL;
  try {
    destination = new URL(target);
  } catch {
    return new NextResponse("This link is not valid.", { status: 400 });
  }
  if (
    !UUID.test(token) ||
    !trackingSecret ||
    (destination.protocol !== "https:" && destination.protocol !== "http:") ||
    !verifyClick(trackingSecret, token, target, signature)
  ) {
    return new NextResponse("This link is not valid.", { status: 400 });
  }

  try {
    await createAdminClient()?.rpc("record_email_event", {
      p_token: token,
      p_type: "click",
      p_url: target,
      p_user_agent: request.headers.get("user-agent") ?? "",
    });
  } catch {
    // The visitor still reaches their destination if recording fails.
  }

  return NextResponse.redirect(destination, { status: 302, headers: { "Cache-Control": "no-store" } });
}
