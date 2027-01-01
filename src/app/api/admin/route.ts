import { NextResponse } from "next/server";
import { z } from "zod";

import { forgetAiSettings } from "@/lib/ai/settings";
import { INQUIRY_STATUSES } from "@/lib/billing/inquiry";
import { setupStatus } from "@/lib/billing/setup-status";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const optional = z.number().min(0).max(100_000_000).nullable();
const modelName = z.string().trim().regex(/^[A-Za-z0-9._-]{0,80}$/);
const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("limits"), on: z.boolean() }),
  z.object({ action: z.literal("ai"), ai_disabled: z.boolean(), daily_usd: optional, monthly_usd: optional, free_monthly_usd: optional, daily_requests: z.number().int().min(0).max(100_000_000).nullable() }),
  z.object({ action: z.literal("inquiry"), id: z.string().uuid(), status: z.enum(INQUIRY_STATUSES), note: z.string().max(2000) }),
  z.object({ action: z.literal("code"), code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,30}$/), percent: z.number().int().min(1).max(90), max_uses: z.number().int().positive().nullable(), expires_on: day.nullable(), active: z.boolean() }),
  z.object({ action: z.literal("quote"), id: z.string().uuid(), quote: z.record(z.string().max(30), z.string().max(2000)) }),
  z.object({ action: z.literal("refund"), tran: z.string().min(1).max(40) }),
  z.object({ action: z.literal("models"), ai_provider: z.enum(["", "gemini", "openai"]), ai_model: modelName, ai_small_model: modelName }),
  z.object({ action: z.literal("expense"), spent_on: day, category: z.string().trim().min(1).max(60), amount_usd: z.number().positive().max(10_000_000) }),
  z.object({ action: z.literal("grant"), email: z.string().email(), plan: z.string().max(40), days: z.number().int().min(1).max(3650) }),
  z.object({ action: z.literal("plan"), key: z.string().max(40), monthly_usd: optional, yearly_usd: optional, daily_credits: optional, monthly_credits: optional, enabled: z.boolean() }),
]);

/** Only the confirmed account named in PLATFORM_ADMIN_EMAIL gets through. */
async function adminDb() {
  const allowed = process.env.PLATFORM_ADMIN_EMAIL?.trim().toLowerCase();
  if (!allowed) return null;
  const user = (await (await createClient()).auth.getUser()).data.user;
  if (!user?.email_confirmed_at || user.email?.toLowerCase() !== allowed) return null;
  return createAdminClient();
}

export async function GET(request: Request) {
  const db = await adminDb();
  if (!db) return fail("This page is for the platform owner.", 403);
  const query = new URL(request.url).searchParams;
  const range = z.object({ from: day, to: day }).safeParse({ from: query.get("from"), to: query.get("to") });
  if (!range.success) return fail("Choose a date range.", 400);
  const [summary, plans, settings, inquiries, codes, payments, series] = await Promise.all([
    db.rpc("platform_summary", { p_from: range.data.from, p_to: range.data.to }),
    db.from("billing_plans").select("key, name, monthly_usd, yearly_usd, daily_credits, monthly_credits, enabled").order("position"),
    db.from("platform_settings").select("enforce_limits, ai_disabled, daily_usd, monthly_usd, free_monthly_usd, daily_requests, ai_provider, ai_model, ai_small_model").single(),
    db.from("sales_inquiries").select("*").order("created_at", { ascending: false }).limit(50),
    db.from("discount_codes").select("code, percent, max_uses, expires_on, active").order("code"),
    db.from("billing_payments").select("tran_id, plan, plan_key, amount, status, created_at").neq("status", "pending").order("created_at", { ascending: false }).limit(30),
    db.rpc("platform_daily", { p_from: range.data.from, p_to: range.data.to }),
  ]);
  if (summary.error || plans.error || series.error) return fail("Could not be loaded.", 500);
  const s = summary.data as Record<string, number>;
  const inputPrice = Number(process.env.NEXT_PUBLIC_AI_INPUT_USD_PER_MTOK);
  const outputPrice = Number(process.env.NEXT_PUBLIC_AI_OUTPUT_USD_PER_MTOK);
  const ai = inputPrice > 0 && outputPrice > 0 ? (s.input_tokens * inputPrice + s.output_tokens * outputPrice) / 1_000_000 : null;
  const feePercent = Number(process.env.PAYMENT_FEE_PERCENT || 5);
  const raw = series.data as { days: { day: string; revenue: number; input: number; output: number; expense: number }[]; plans: { plan: string; workspaces: number }[] };
  const daily = { plans: raw.plans, days: raw.days.map((d) => ({ day: d.day, revenue: Number(d.revenue), cost: Math.round((Number(d.expense) + (ai == null ? 0 : (d.input * inputPrice + d.output * outputPrice) / 1_000_000)) * 100) / 100 })) };
  return NextResponse.json({ daily, summary: s, plans: plans.data, limits: settings.data?.enforce_limits ?? false, ai: settings.data, inquiries: inquiries.data ?? [], codes: codes.data ?? [], keys: { gemini: Boolean(process.env.GEMINI_API_KEY), openai: Boolean(process.env.OPENAI_API_KEY) }, setup: setupStatus(), live: process.env.SSLCOMMERZ_LIVE === "true", enforceCredits: process.env.BILLING_ENFORCE === "true", payments: payments.data ?? [], ai_usd: ai, fee_usd: (s.revenue_usd * feePercent) / 100, fee_percent: feePercent });
}

export async function POST(request: Request) {
  const db = await adminDb();
  if (!db) return fail("This page is for the platform owner.", 403);
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Check the values.", 400);
  const data = parsed.data;
  if (data.action === "limits") {
    const { error } = await db.from("platform_settings").update({ enforce_limits: data.on }).eq("id", true);
    return error ? fail("Not saved.", 500) : NextResponse.json({});
  }
  if (data.action === "ai") {
    const { ai_disabled, daily_usd, monthly_usd, free_monthly_usd, daily_requests } = data;
    const { error } = await db.from("platform_settings").update({ ai_disabled, daily_usd, monthly_usd, free_monthly_usd, daily_requests }).eq("id", true);
    return error ? fail("Not saved.", 500) : NextResponse.json({});
  }
  if (data.action === "inquiry") {
    const { error } = await db.from("sales_inquiries").update({ status: data.status, note: data.note }).eq("id", data.id);
    return error ? fail("Not saved.", 500) : NextResponse.json({});
  }
  if (data.action === "code") {
    const { code, percent, max_uses, expires_on, active } = data;
    const { error } = await db.from("discount_codes").upsert({ code, percent, max_uses, expires_on, active });
    return error ? fail("Not saved.", 500) : NextResponse.json({});
  }
  if (data.action === "quote") {
    const { error } = await db.from("sales_inquiries").update({ quote: data.quote }).eq("id", data.id);
    return error ? fail("Not saved.", 500) : NextResponse.json({});
  }
  if (data.action === "refund") {
    const { data: done, error } = await db.rpc("refund_payment", { p_tran: data.tran });
    return error || !done ? fail("This payment cannot be refunded.", 400) : NextResponse.json({});
  }
  if (data.action === "models") {
    const { ai_provider, ai_model, ai_small_model } = data;
    const { error } = await db.from("platform_settings").update({ ai_provider, ai_model, ai_small_model }).eq("id", true);
    forgetAiSettings();
    return error ? fail("Not saved.", 500) : NextResponse.json({});
  }
  if (data.action === "grant") {
    const { data: done, error } = await db.rpc("grant_plan", { p_email: data.email, p_plan: data.plan, p_days: data.days });
    return error || !done ? fail("No account with that email, or the plan was not given.", 400) : NextResponse.json({});
  }
  if (data.action === "expense") {
    const { spent_on, category, amount_usd } = data;
    const { error } = await db.from("platform_expenses").insert({ spent_on, category, amount_usd });
    return error ? fail("Not saved.", 500) : NextResponse.json({});
  }
  const { key, monthly_usd, yearly_usd, daily_credits, monthly_credits, enabled } = data;
  const { error } = await db.from("billing_plans").update({ monthly_usd, yearly_usd, daily_credits, monthly_credits, enabled }).eq("key", key);
  return error ? fail("Not saved. Credits must be whole numbers.", 500) : NextResponse.json({});
}
