import { NextResponse } from "next/server";
import { z } from "zod";

import { DETAILS } from "@/lib/billing/inquiry";
import { getEmailConfig } from "@/lib/email/config";
import { createRateLimiter } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

const limited = createRateLimiter({ windowMs: 60 * 60_000, max: 5 });
const DAILY_LIMIT = 100;
const input = z.object({
  name: z.string().trim().min(2).max(100),
  business: z.string().trim().min(2).max(150),
  email: z.string().trim().email().max(200),
  trap: z.string().max(200).optional(),
  details: z.object(Object.fromEntries(DETAILS.map(([key]) => [key, z.string().max(1000).optional()]))),
});
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(request: Request) {
  const ip = request.headers.get("x-nf-client-connection-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0] ?? "unknown";
  if (limited(ip)) return fail("Too many messages. Please try again later.", 429);
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Fill in your name, business and a valid email.", 400);
  const { name, business, email, trap, details } = parsed.data;
  // A field people cannot see: only bots fill it.
  if (trap) return NextResponse.json({});
  const db = createAdminClient();
  if (!db) return fail("The form is not available right now.", 503);
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const { count, error: countError } = await db.from("sales_inquiries").select("id", { count: "exact", head: true }).gte("created_at", since);
  if (countError || (count ?? 0) >= DAILY_LIMIT) return fail("The form is busy. Please try again tomorrow.", 429);
  const { error } = await db.from("sales_inquiries").insert({ name, business, email, details });
  if (error) return fail("Your message was not saved. Please try again.", 500);

  const admin = process.env.PLATFORM_ADMIN_EMAIL;
  const config = getEmailConfig();
  if (admin && config.apiKey && config.fromAddress) {
    await fetch(`${config.apiUrl}/emails`, {
      method: "POST",
      headers: { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: config.fromAddress, to: [admin], subject: "NexusAI: new sales inquiry", text: `${name} (${business}), ${email}\nSee the platform admin page.` }),
      signal: AbortSignal.timeout(8_000),
    }).catch(() => null);
  }
  return NextResponse.json({});
}
