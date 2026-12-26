import { NextResponse } from "next/server";

import { billingConfig } from "@/lib/billing/sslcommerz";
import { createAdminClient } from "@/lib/supabase/admin";

/** Receives both the customer's return and SSLCommerz's server notice. Nothing in it is trusted until validated. */
export async function POST(request: Request) {
  const result = new URL(request.url).searchParams.get("result");
  const form = await request.formData().catch(() => null);
  const valId = String(form?.get("val_id") ?? "");
  const c = billingConfig();
  const db = createAdminClient();
  let outcome = result === "cancelled" ? "cancelled" : "failed";

  if (db && c.storeId && c.password && valId && valId.length <= 100) {
    const query = new URLSearchParams({ val_id: valId, store_id: c.storeId, store_passwd: c.password, format: "json" });
    const check = (await fetch(`${c.base}/validator/api/validationserverAPI.php?${query}`, { signal: AbortSignal.timeout(20_000) })
      .then((r) => r.json())
      .catch(() => null)) as { status?: string; tran_id?: string; currency_type?: string; currency_amount?: string; card_type?: string; risk_level?: string } | null;
    if (check?.tran_id && (check.status === "VALID" || check.status === "VALIDATED")) {
      const { data: payment } = await db.from("billing_payments").select("amount, status").eq("tran_id", check.tran_id).maybeSingle();
      if (payment && check.currency_type === "BDT" && Math.abs(Number(check.currency_amount) - Number(payment.amount)) < 0.01) {
        if (String(check.risk_level) === "1") {
          // Flagged as risky by the gateway: held until the operator checks it in the merchant panel.
          await db.from("billing_payments").update({ status: "review" }).eq("tran_id", check.tran_id).eq("status", "pending");
          outcome = "review";
        } else {
          const applied = await db.rpc("apply_payment", { p_tran: check.tran_id, p_method: check.card_type ?? null });
          // An error status makes SSLCommerz send the notice again.
          if (applied.error) return new NextResponse("Try again", { status: 500 });
          outcome = "success";
        }
      }
    }
  }
  return NextResponse.redirect(new URL(`/dashboard/billing?result=${outcome}`, process.env.NEXT_PUBLIC_SITE_URL ?? request.url), 303);
}
