import { NextResponse } from "next/server";
import { z } from "zod";

import { getSession } from "@/lib/auth/session";
import { discountPercent } from "@/lib/billing/discount";
import { billingConfig } from "@/lib/billing/sslcommerz";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const input = z.object({ devPlan: z.string().max(40).optional(), addon: z.enum(["integrations", "members"]).optional(), quantity: z.coerce.number().int().min(1).max(100).optional(), code: z.string().trim().toUpperCase().max(30).optional(), pack: z.coerce.number().int().positive().optional(), planKey: z.string().max(40).optional(), plan: z.enum(["monthly", "yearly"]).optional(), phone: z.string().trim().min(6).max(20), address: z.string().trim().min(3).max(100), city: z.string().trim().min(2).max(50) });
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function GET() {
  const c = billingConfig();
  return NextResponse.json({ ready: Boolean(c.storeId && c.password), live: c.live, usdToBdt: c.usdToBdt });
}

export async function POST(request: Request) {
  const session = await getSession();
  if (session?.mode !== "user" || session.role !== "owner") return fail("Only the workspace owner can pay.", 403);
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Fill in your phone, address and city.", 400);
  const c = billingConfig();
  const db = createAdminClient();
  const { devPlan, addon, quantity, code, pack, planKey, plan, phone, address, city } = parsed.data;
  if (!db || !c.storeId || !c.password || !c.usdToBdt) return fail("Payment is not set up yet.", 503);
  // The price always comes from the database, never from the browser.
  let usd = 0;
  if (devPlan) {
    if (!plan) return fail("Choose monthly or yearly.", 400);
    const current = await db.from("developer_subscriptions").select("plan_key").eq("workspace_id", session.workspaceId).gt("paid_until", new Date().toISOString()).maybeSingle();
    if (current.data && current.data.plan_key !== devPlan) return fail("Another developer plan is still running. Change it after it ends.", 409);
    const { data: chosen } = await db.from("developer_plans").select("monthly_usd, yearly_usd").eq("key", devPlan).eq("enabled", true).maybeSingle();
    usd = Number((plan === "yearly" ? chosen?.yearly_usd : chosen?.monthly_usd) ?? 0);
  } else if (addon) {
    const { data: chosen } = await db.from("addons").select("price_usd").eq("kind", addon).eq("enabled", true).maybeSingle();
    usd = Number(chosen?.price_usd ?? 0) * (quantity ?? 1);
  } else if (pack) {
    const { data: chosen } = await db.from("credit_packs").select("price_usd").eq("credits", pack).eq("enabled", true).maybeSingle();
    usd = Number(chosen?.price_usd ?? 0);
  } else if (planKey && plan) {
    const { data: chosen } = await db.from("billing_plans").select("monthly_usd, yearly_usd").eq("key", planKey).eq("enabled", true).maybeSingle();
    usd = Number((plan === "yearly" ? chosen?.yearly_usd : chosen?.monthly_usd) ?? 0);
  }
  if (!(usd > 0)) return fail("This cannot be bought online.", 400);
  const listUsd = usd;
  if (code) {
    const percent = await discountPercent(db, code, session.workspaceId);
    if (!percent) return fail("This discount code is not valid.", 400);
    usd = Math.round(usd * (100 - percent)) / 100;
  }
  // SSLCommerz does not accept less than 10 taka.
  const amount = Math.max(Math.ceil(usd * c.usdToBdt), 10);
  const email = (await (await createClient()).auth.getUser()).data.user?.email;
  if (!email) return fail("Your account has no email address.", 400);

  const tran = `NX${crypto.randomUUID().replace(/-/g, "").slice(0, 24)}`;
  const saved = await db.from("billing_payments").insert({ tran_id: tran, workspace_id: session.workspaceId, plan: devPlan ? "developer" : addon ? "addon" : pack ? "credits" : plan, dev_plan: devPlan ?? null, dev_cycle: devPlan ? plan : null, plan_key: pack || addon || devPlan ? null : planKey, credits: addon ? null : (pack ?? null), addon: addon ?? null, quantity: addon ? (quantity ?? 1) : null, price_usd: usd, list_usd: listUsd, discount_code: code || null, amount });
  if (saved.error) return fail("The payment could not be started.", 500);

  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? new URL(request.url).origin).replace(/\/+$/, "");
  const back = `${site}/api/billing/return`;
  const response = await fetch(`${c.base}/gwprocess/v4/api.php`, {
    method: "POST",
    body: new URLSearchParams({
      store_id: c.storeId, store_passwd: c.password, total_amount: amount.toFixed(2), currency: "BDT", tran_id: tran,
      success_url: `${back}?result=success`, fail_url: `${back}?result=failed`, cancel_url: `${back}?result=cancelled`, ipn_url: back,
      cus_name: email.split("@")[0], cus_email: email, cus_add1: address, cus_city: city, cus_country: "Bangladesh", cus_phone: phone,
      shipping_method: "NO", product_name: devPlan ? `NexusAI ${devPlan} ${plan}` : addon ? `NexusAI add-on ${addon}` : pack ? `NexusAI ${pack} AI credits` : `NexusAI ${planKey} ${plan}`, product_category: "software", product_profile: "non-physical-goods",
    }),
    signal: AbortSignal.timeout(20_000),
  }).catch(() => null);
  const data = (await response?.json().catch(() => null)) as { status?: string; GatewayPageURL?: string; failedreason?: string } | null;
  if (data?.status !== "SUCCESS" || !data.GatewayPageURL) return fail(data?.failedreason || "SSLCommerz did not start the payment.", 502);
  return NextResponse.json({ url: data.GatewayPageURL });
}
