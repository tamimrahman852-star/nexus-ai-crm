import { NextResponse } from "next/server";

import { runManager } from "@/lib/commerce/manager";
import { safeEqual } from "@/lib/commerce/webhook";
import { createAdminClient } from "@/lib/supabase/admin";

/** Analyses autopilot workspaces again every 6 hours, a few per call. */
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !safeEqual(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  const db = createAdminClient();
  if (!db) return NextResponse.json({ error: "Not configured." }, { status: 503 });
  const due = new Date(Date.now() - 6 * 3_600_000).toISOString();
  const { data } = await db.from("moderation_settings").select("workspace_id").eq("autopilot", true).or(`briefing_at.is.null,briefing_at.lt.${due}`).limit(3);
  for (const row of data ?? []) await runManager(db, row.workspace_id).catch(() => null);
  return NextResponse.json({ more: (data?.length ?? 0) === 3 });
}
