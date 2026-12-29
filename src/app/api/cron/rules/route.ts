import { NextResponse } from "next/server";

import { safeEqual } from "@/lib/commerce/webhook";
import { createAdminClient } from "@/lib/supabase/admin";

/** Runs the workflow steps whose delay has passed. */
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !safeEqual(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  const db = createAdminClient();
  if (!db) return NextResponse.json({ error: "Not configured." }, { status: 503 });
  const { data, error } = await db.rpc("run_rule_jobs");
  return error ? NextResponse.json({ error: "Could not run." }, { status: 500 }) : NextResponse.json({ done: data });
}
