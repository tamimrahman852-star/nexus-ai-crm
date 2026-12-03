import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { buildEmailContent } from "@/lib/email/compose";
import { isEmailConfigured, type EmailConfig } from "@/lib/email/config";
import { rowToEmail, type EmailRow } from "@/lib/data/mappers";
import type { SentEmail } from "@/types/crm";

export type EmailErrorCode = "not_configured" | "invalid" | "no_recipient" | "suppressed" | "limit" | "provider" | "forbidden";

export class EmailError extends Error {
  constructor(
    public readonly code: EmailErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "EmailError";
  }
}

export const MAX_SUBJECT = 200;
export const MAX_BODY = 10_000;
const PROVIDER_TIMEOUT_MS = 15_000;
const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** A display name that cannot break out of the From header. */
function safeDisplayName(name: string): string {
  const cleaned = name.replace(/[\r\n"<>,;:\\]/g, "").replace(/\s+/g, " ").trim().slice(0, 60);
  return cleaned || "NexusAI CRM";
}

interface SendInput {
  /** A client acting as the signed-in user, so Row Level Security applies. */
  supabase: SupabaseClient;
  config: EmailConfig;
  user: { id: string; name: string; email: string };
  workspaceId: string;
  leadId: string;
  subject: string;
  body: string;
  fetchImpl?: typeof fetch;
}

/**
 * Sends an email to a lead. The recipient is always the lead's own address, read from the database,
 * so the endpoint can never be used to send mail to an arbitrary person.
 */
export async function sendLeadEmail(input: SendInput): Promise<SentEmail> {
  const { supabase, config, user, workspaceId, leadId } = input;
  const subject = input.subject.replace(/[\r\n]+/g, " ").trim();
  const body = input.body.trim();
  const doFetch = input.fetchImpl ?? fetch;

  if (!isEmailConfigured(config)) {
    throw new EmailError("not_configured", "Email sending is not set up yet. Add RESEND_API_KEY and EMAIL_FROM to the environment (see the README).");
  }
  if (!subject || subject.length > MAX_SUBJECT) throw new EmailError("invalid", `Write a subject of 1 to ${MAX_SUBJECT} characters.`);
  if (!body || body.length > MAX_BODY) throw new EmailError("invalid", `Write a message of 1 to ${MAX_BODY} characters.`);

  const { data: lead, error: leadError } = await supabase
    .from("leads")
    .select("id, email, contact_name")
    .eq("id", leadId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (leadError || !lead) throw new EmailError("forbidden", "That lead was not found, or you do not have access to it.");

  const recipient = String(lead.email ?? "").trim().toLowerCase();
  if (!EMAIL_PATTERN.test(recipient)) throw new EmailError("no_recipient", "This lead has no valid email address. Add one first.");

  const { data: suppressed } = await supabase
    .from("email_suppressions")
    .select("reason")
    .eq("workspace_id", workspaceId)
    .eq("email", recipient)
    .maybeSingle();
  if (suppressed) {
    throw new EmailError("suppressed", `This address ${suppressed.reason === "complained" ? "reported a previous email as spam" : "bounced before"}, so sending is blocked.`);
  }

  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);
  const { count } = await supabase
    .from("emails")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId)
    .gte("created_at", startOfDay.toISOString());
  if ((count ?? 0) >= config.dailyLimit) {
    throw new EmailError("limit", `This workspace reached its daily limit of ${config.dailyLimit} emails. It resets at midnight UTC.`);
  }

  const tracking = config.trackingEnabled;
  const { data: row, error: insertError } = await supabase
    .from("emails")
    .insert({ workspace_id: workspaceId, lead_id: leadId, to_email: recipient, subject, body, status: "queued", tracking })
    .select()
    .single();
  if (insertError || !row) throw new EmailError("forbidden", "Your role does not allow sending email in this workspace.");
  const record = row as EmailRow;

  const content = buildEmailContent(
    body,
    tracking && config.siteUrl && config.trackingSecret ? { token: record.track_token, baseUrl: config.siteUrl, secret: config.trackingSecret } : null,
  );

  let providerId: string | null = null;
  let failure: string | null = null;
  try {
    const response = await doFetch(`${config.apiUrl}/emails`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
        // Retrying the same request can never send the message twice.
        "Idempotency-Key": record.id,
      },
      body: JSON.stringify({
        from: `${safeDisplayName(user.name)} <${config.fromAddress}>`,
        to: [recipient],
        subject,
        html: content.html,
        text: content.text,
        reply_to: user.email || undefined,
      }),
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    });
    const payload = (await response.json().catch(() => null)) as { id?: string; message?: string; name?: string } | null;
    if (response.ok && payload?.id) {
      providerId = payload.id;
    } else {
      failure = payload?.message || `The email service answered with status ${response.status}.`;
    }
  } catch (cause) {
    failure = cause instanceof Error && cause.name === "TimeoutError" ? "The email service did not answer in time." : "The email service could not be reached.";
  }

  if (!providerId) {
    await supabase.from("emails").update({ status: "failed", error: failure?.slice(0, 500) }).eq("id", record.id);
    throw new EmailError("provider", failure ?? "The email could not be sent.");
  }

  const { data: updated } = await supabase
    .from("emails")
    .update({ status: "sent", provider_id: providerId, sent_at: new Date().toISOString() })
    .eq("id", record.id)
    .select()
    .maybeSingle();

  await supabase.from("activities").insert({
    workspace_id: workspaceId,
    lead_id: leadId,
    type: "email",
    title: `Email sent: ${subject}`.slice(0, 300),
    description: body.slice(0, 500),
  });

  return rowToEmail((updated as EmailRow | null) ?? { ...record, status: "sent", provider_id: providerId, sent_at: new Date().toISOString() });
}
