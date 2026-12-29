import { NextResponse } from "next/server";
import { z } from "zod";

import { getSession } from "@/lib/auth/session";
import { getEmailConfig } from "@/lib/email/config";
import { createRateLimiter } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";

const limited = createRateLimiter({ windowMs: 60 * 60_000, max: 20 });
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
interface Item { name: string; quantity: number; price: number }

/** Emails one invoice or quotation to the customer address saved on it. */
export async function POST(request: Request) {
  const session = await getSession();
  if (session?.mode !== "user" || (session.role !== "owner" && session.role !== "admin")) return fail("Only owners and admins can email invoices.", 403);
  const parsed = z.object({ id: z.string().uuid() }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("That request is not valid.", 400);
  if (limited(session.workspaceId)) return fail("Too many emails. Try again in an hour.", 429);
  const config = getEmailConfig();
  if (!config.apiKey || !config.fromAddress) return fail("Email sending is not set up.", 503);

  const db = await createClient();
  const { data: doc } = await db.from("invoices").select("kind, number, customer_name, customer_email, items, tax_rate, total, currency, status").eq("id", parsed.data.id).eq("workspace_id", session.workspaceId).maybeSingle();
  if (!doc) return fail("Not found.", 404);
  if (!doc.customer_email) return fail("This document has no customer email.", 400);
  if (doc.status === "void") return fail("A void document cannot be sent.", 400);

  const lines = (doc.items as Item[]).map((i) => `${i.name}: ${i.quantity} x ${Number(i.price).toFixed(2)} = ${(i.quantity * i.price).toFixed(2)}`);
  const text = [`Dear ${doc.customer_name},`, "", `${doc.kind === "invoice" ? "Invoice" : "Quotation"} ${doc.number}`, "", ...lines, "", `Tax: ${doc.tax_rate}%`, `Total: ${doc.currency} ${Number(doc.total).toFixed(2)}`].join("\n");
  const response = await fetch(`${config.apiUrl}/emails`, {
    method: "POST",
    headers: { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: config.fromAddress, to: [doc.customer_email], subject: `${doc.kind === "invoice" ? "Invoice" : "Quotation"} ${doc.number}`, text }),
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  if (!response?.ok) return fail("The email was not sent.", 502);
  if (doc.status === "draft") await db.from("invoices").update({ status: "sent" }).eq("id", parsed.data.id).eq("workspace_id", session.workspaceId);
  return NextResponse.json({});
}
