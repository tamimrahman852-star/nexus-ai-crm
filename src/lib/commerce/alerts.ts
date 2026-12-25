import "server-only";

import { getEmailConfig } from "@/lib/email/config";
import type { createAdminClient } from "@/lib/supabase/admin";

type Db = NonNullable<ReturnType<typeof createAdminClient>>;
const COMPLAINTS = ["delivery_complaint", "payment_complaint", "quality_complaint", "refund_request", "return_request", "technical_complaint", "support_request"];

/** Opens one ticket per complaint. Repeats of the same source are ignored. */
export async function openTicket(db: Db, ws: string, source: string, label: string, message: string) {
  if (!COMPLAINTS.includes(label)) return;
  const priority = label === "refund_request" || label === "payment_complaint" ? "high" : "normal";
  await db.from("support_tickets").upsert({ workspace_id: ws, source, category: label, message, priority }, { onConflict: "workspace_id,source", ignoreDuplicates: true });
}

/** At most one email every 15 minutes per workspace; details stay inside the CRM. */
export async function emailAlert(db: Db, ws: string, userIds: string[]) {
  const config = getEmailConfig();
  if (!config.apiKey || !config.fromAddress) return;
  const cutoff = new Date(Date.now() - 15 * 60_000).toISOString();
  const claim = await db.from("moderation_settings").update({ last_alert_at: new Date().toISOString() }).eq("workspace_id", ws).eq("email_alerts", true)
    .or(`last_alert_at.is.null,last_alert_at.lt.${cutoff}`).select("workspace_id");
  if (!claim.data?.length) return;
  for (const id of userIds) {
    const { data } = await db.auth.admin.getUserById(id);
    if (!data.user?.email) continue;
    await fetch(`${config.apiUrl}/emails`, {
      method: "POST",
      headers: { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: config.fromAddress, to: [data.user.email], subject: "NexusAI: something needs your approval", text: `Autopilot has items waiting for you.\n${config.siteUrl ? `${config.siteUrl}/dashboard/autopilot` : "Open the Autopilot page in your CRM."}` }),
      signal: AbortSignal.timeout(10_000),
    }).catch(() => null);
  }
}
