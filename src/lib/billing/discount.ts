import "server-only";

import type { createAdminClient } from "@/lib/supabase/admin";

/** The percentage a code gives this workspace right now, or null. Each workspace may use a code once. */
export async function discountPercent(db: NonNullable<ReturnType<typeof createAdminClient>>, code: string, ws: string): Promise<number | null> {
  const { data } = await db.from("discount_codes").select("percent, max_uses, expires_on, active").eq("code", code).maybeSingle();
  if (!data?.active || (data.expires_on && data.expires_on < new Date().toISOString().slice(0, 10))) return null;
  const paid = () => db.from("billing_payments").select("tran_id", { count: "exact", head: true }).eq("discount_code", code).in("status", ["paid", "review"]);
  const [all, own] = await Promise.all([paid(), paid().eq("workspace_id", ws)]);
  if (all.error || own.error || (own.count ?? 0) > 0 || (data.max_uses && (all.count ?? 0) >= data.max_uses)) return null;
  return data.percent;
}
