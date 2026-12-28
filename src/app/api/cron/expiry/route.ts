import { NextResponse } from "next/server";

import { safeEqual } from "@/lib/commerce/webhook";
import { getEmailConfig } from "@/lib/email/config";
import { createAdminClient } from "@/lib/supabase/admin";

/** Three days before a plan ends, tells owners and admins once, in the app and by email if email is set up. */
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !safeEqual(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  const db = createAdminClient();
  if (!db) return NextResponse.json({ error: "Not configured." }, { status: 503 });
  const now = new Date();
  const soon = new Date(now.getTime() + 3 * 86_400_000).toISOString();
  const { data, error } = await db.from("billing_subscriptions").select("workspace_id, paid_until, reminded_for")
    .gt("paid_until", now.toISOString()).lte("paid_until", soon).limit(100);
  if (error) return NextResponse.json({ error: "Could not be read." }, { status: 500 });

  const email = getEmailConfig();
  let reminded = 0;
  for (const s of (data ?? []).filter((row) => row.reminded_for !== row.paid_until).slice(0, 10)) {
    // Claimed first, so overlapping runs send one reminder.
    let claim = db.from("billing_subscriptions").update({ reminded_for: s.paid_until }).eq("workspace_id", s.workspace_id);
    claim = s.reminded_for ? claim.eq("reminded_for", s.reminded_for) : claim.is("reminded_for", null);
    if (!(await claim.select("workspace_id")).data?.length) continue;
    const text = `Your NexusAI plan ends on ${s.paid_until.slice(0, 10)} (UTC). It does not renew by itself. Open Billing to pay again.`;
    const members = (await db.from("workspace_members").select("user_id").eq("workspace_id", s.workspace_id).in("role", ["owner", "admin"])).data ?? [];
    if (members.length) await db.from("notifications").insert(members.map((m) => ({ workspace_id: s.workspace_id, owner_id: m.user_id, title: "Your plan ends soon", body: text })));
    if (email.apiKey && email.fromAddress) {
      for (const member of members) {
        const to = (await db.auth.admin.getUserById(member.user_id)).data.user?.email;
        if (!to) continue;
        await fetch(`${email.apiUrl}/emails`, {
          method: "POST",
          headers: { Authorization: `Bearer ${email.apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({ from: email.fromAddress, to: [to], subject: "Your NexusAI plan ends soon", text: `${text}\n\n${email.siteUrl ?? ""}/dashboard/billing` }),
          signal: AbortSignal.timeout(8_000),
        }).catch(() => null);
      }
    }
    reminded += 1;
  }
  return NextResponse.json({ reminded });
}
