import { NextResponse } from "next/server";

import { getSession } from "@/lib/auth/session";
import { runManager } from "@/lib/commerce/manager";
import { createRateLimiter } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

const limited = createRateLimiter({ windowMs: 60_000, max: 3 });
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST() {
  const session = await getSession();
  if (session?.mode !== "user" || (session.role !== "owner" && session.role !== "admin")) return fail("Only owners and admins can run the analysis.", 403);
  const db = createAdminClient();
  if (!db) return fail("Set SUPABASE_SERVICE_ROLE_KEY first.", 503);
  if (limited(session.workspaceId)) return fail("Wait a minute, then run it again.", 429);
  try {
    await runManager(db, session.workspaceId);
    return NextResponse.json({ ok: true });
  } catch {
    return fail("The analysis failed.", 500);
  }
}
