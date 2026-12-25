import { NextResponse } from "next/server";

import { runAutopilot } from "@/lib/commerce/autopilot";
import { sendDigests } from "@/lib/commerce/digest";
import { pollYouTube } from "@/lib/commerce/youtube-poll";
import { safeEqual } from "@/lib/commerce/webhook";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !safeEqual(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  const db = createAdminClient();
  if (!db) return NextResponse.json({ error: "Not configured." }, { status: 503 });
  const { data } = await db.from("moderation_settings").select("workspace_id").eq("autopilot", true).limit(20);
  let more = false;
  for (const row of data ?? []) more = (await runAutopilot(db, row.workspace_id)) || more;
  await pollYouTube(db);
  await sendDigests(db);
  return NextResponse.json({ more });
}
