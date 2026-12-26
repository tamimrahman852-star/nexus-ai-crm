import { NextResponse } from "next/server";

import { safeEqual } from "@/lib/commerce/webhook";
import { getEmailConfig } from "@/lib/email/config";
import { createAdminClient } from "@/lib/supabase/admin";

const DAY = 86_400_000;
const iso = (time: number) => new Date(time).toISOString().slice(0, 10);

/** Once every 7 days, emails owners and admins the last 7 full days (UTC) of sales and the open work. */
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !safeEqual(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  const db = createAdminClient();
  const config = getEmailConfig();
  if (!db || !config.apiKey || !config.fromAddress) return NextResponse.json({ sent: 0, reason: "Email is not set up." });

  const now = Date.now();
  const due = `last_report_on.is.null,last_report_on.lte.${iso(now - 7 * DAY)}`;
  const { data } = await db.from("moderation_settings").select("workspace_id, last_report_on").eq("weekly_report", true).or(due).limit(5);
  let sent = 0;
  for (const { workspace_id: ws, last_report_on: previous } of data ?? []) {
    // Claimed first, so overlapping runs send one report.
    const claim = await db.from("moderation_settings").update({ last_report_on: iso(now) }).eq("workspace_id", ws).or(due).select("workspace_id");
    if (!claim.data?.length) continue;
    const from = iso(now - 7 * DAY);
    const to = iso(now - DAY);
    const [sales, tickets, members] = await Promise.all([
      db.rpc("sales_between", { p_ws: ws, p_from: from, p_to: to }),
      db.from("support_tickets").select("id", { count: "exact", head: true }).eq("workspace_id", ws).neq("status", "resolved"),
      db.from("workspace_members").select("user_id").eq("workspace_id", ws).in("role", ["owner", "admin"]),
    ]);
    let delivered = 0;
    if (!sales.error && !tickets.error && !members.error) {
      const lines = (sales.data as { currency: string; revenue: number; orders: number }[]).map((r) => `${r.currency} ${Number(r.revenue).toLocaleString("en-US")} from ${r.orders} orders`);
      const text = [`Sales ${from} to ${to} (UTC):`, ...(lines.length ? lines : ["No sales."]), "", `Open support tickets: ${tickets.count ?? 0}`, "", config.siteUrl ? `${config.siteUrl}/dashboard/reports` : "Open the Reports page in your CRM."].join("\n");
      for (const member of members.data) {
        const email = (await db.auth.admin.getUserById(member.user_id)).data.user?.email;
        if (!email) continue;
        const response = await fetch(`${config.apiUrl}/emails`, {
          method: "POST",
          headers: { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({ from: config.fromAddress, to: [email], subject: "NexusAI weekly report", text }),
          signal: AbortSignal.timeout(10_000),
        }).catch(() => null);
        if (response?.ok) delivered += 1;
      }
    }
    // Nothing went out, so it is tried again later.
    if (!delivered) await db.from("moderation_settings").update({ last_report_on: previous }).eq("workspace_id", ws);
    sent += delivered;
  }
  return NextResponse.json({ sent });
}
