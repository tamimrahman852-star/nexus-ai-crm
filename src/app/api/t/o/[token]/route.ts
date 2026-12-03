import type { NextRequest } from "next/server";

import { createAdminClient } from "@/lib/supabase/admin";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// A 1x1 transparent GIF.
const PIXEL = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");

/** Open tracking. It always answers with the image, so a failure never shows a broken picture in an email. */
export async function GET(request: NextRequest, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const id = token.replace(/\.gif$/i, "");

  if (UUID.test(id)) {
    try {
      await createAdminClient()?.rpc("record_email_event", {
        p_token: id,
        p_type: "open",
        p_url: null,
        p_user_agent: request.headers.get("user-agent") ?? "",
      });
    } catch {
      // Recording an open must never break the image.
    }
  }

  return new Response(PIXEL, {
    headers: { "Content-Type": "image/gif", "Content-Length": String(PIXEL.length), "Cache-Control": "no-store, no-cache, max-age=0" },
  });
}
