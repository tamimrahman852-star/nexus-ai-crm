import type { NextRequest } from "next/server";

import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    // Public endpoints (tracking, form capture, provider webhooks, hosted forms) skip the session refresh.
    "/((?!_next/static|_next/image|favicon.ico|api/t/|api/capture/|api/webhooks/|api/chat/|api/sales|chat/|contact-sales|f/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
