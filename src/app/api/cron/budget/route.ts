import { NextResponse } from "next/server";

import { safeEqual } from "@/lib/commerce/webhook";
import { getEmailConfig } from "@/lib/email/config";
import { createAdminClient } from "@/lib/supabase/admin";

/** Emails the platform owner when AI use reaches 80% or 100% of a budget, once per period. UTC. */
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !safeEqual(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  const db = createAdminClient();
  const to = process.env.PLATFORM_ADMIN_EMAIL;
  const email = getEmailConfig();
  if (!db || !to || !email.apiKey || !email.fromAddress) return NextResponse.json({ sent: false, reason: "Not set up." });

  const today = new Date().toISOString().slice(0, 10);
  const month = `${today.slice(0, 7)}-01`;
  const [settings, day, whole, requests] = await Promise.all([
    db.from("platform_settings").select("daily_usd, monthly_usd, daily_requests, alerted").single(),
    db.rpc("platform_summary", { p_from: today, p_to: today }),
    db.rpc("platform_summary", { p_from: month, p_to: today }),
    db.from("ai_requests").select("id", { count: "exact", head: true }).gte("created_at", `${today}T00:00:00Z`),
  ]);
  if (settings.error || day.error || whole.error || requests.error) return NextResponse.json({ error: "Could not be read." }, { status: 500 });

  const inPrice = Number(process.env.NEXT_PUBLIC_AI_INPUT_USD_PER_MTOK) || 0;
  const outPrice = Number(process.env.NEXT_PUBLIC_AI_OUTPUT_USD_PER_MTOK) || 0;
  const spent = (s: { input_tokens: number; output_tokens: number }) => (s.input_tokens * inPrice + s.output_tokens * outPrice) / 1_000_000;
  const budget = settings.data;
  const checks = [
    { name: "Daily AI budget", period: today, used: spent(day.data as { input_tokens: number; output_tokens: number }), limit: budget.daily_usd },
    { name: "Monthly AI budget", period: month, used: spent(whole.data as { input_tokens: number; output_tokens: number }), limit: budget.monthly_usd },
    { name: "Daily AI request limit", period: today, used: requests.count ?? 0, limit: budget.daily_requests },
  ];

  const alerted = { ...(budget.alerted as Record<string, string>) };
  const lines: string[] = [];
  for (const c of checks) {
    if (c.limit == null || Number(c.limit) <= 0) continue;
    const percent = (c.used / Number(c.limit)) * 100;
    const level = percent >= 100 ? 100 : percent >= 80 ? 80 : 0;
    const mark = `${c.name}:${level}`;
    if (!level || alerted[mark] === c.period) continue;
    alerted[mark] = c.period;
    lines.push(`${c.name}: ${Math.floor(percent)}% used.`);
  }
  if (!lines.length) return NextResponse.json({ sent: false });

  const response = await fetch(`${email.apiUrl}/emails`, {
    method: "POST",
    headers: { Authorization: `Bearer ${email.apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: email.fromAddress, to: [to], subject: "NexusAI: AI budget alert", text: `${lines.join("\n")}\n\nAt 100% new AI requests are refused.` }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  // Marked only once it has gone out, so a failed email is tried again.
  if (response?.ok) await db.from("platform_settings").update({ alerted }).eq("id", true);
  return NextResponse.json({ sent: Boolean(response?.ok) });
}
