import { NextResponse } from "next/server";

import { getSession } from "@/lib/auth/session";
import { runAutopilot } from "@/lib/commerce/autopilot";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST() {
  const session = await getSession();
  if (session?.mode !== "user" || (session.role !== "owner" && session.role !== "admin")) return NextResponse.json({ error: "Only owners and admins can run autopilot." }, { status: 403 });
  const db = createAdminClient();
  if (!db) return NextResponse.json({ error: "Set SUPABASE_SERVICE_ROLE_KEY first." }, { status: 503 });
  return NextResponse.json({ more: await runAutopilot(db, session.workspaceId) });
}
