import { NextResponse } from "next/server";
import { z } from "zod";

import { getSession } from "@/lib/auth/session";
import { woo } from "@/lib/commerce/woo-client";
import { decrypt } from "@/lib/commerce/woocommerce";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const body = z.object({ reviewId: z.string().uuid(), action: z.enum(["approved", "hidden", "quarantined", "restore", "flag", "resolve"]) });
// The store is never asked to delete or trash a review.
const STORE_STATUS: Record<string, string> = { approved: "approved", hidden: "hold", quarantined: "spam", pending: "hold" };
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(request: Request) {
  const session = await getSession();
  if (!session || session.mode !== "user") return fail("Sign in with a real account first.", 401);
  if (session.role !== "owner" && session.role !== "admin") return fail("Only owners and admins can moderate.", 403);
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("That request is not valid.", 400);
  const { reviewId, action } = parsed.data;
  const ws = session.workspaceId;
  const db = await createClient();

  const { data: review } = await db.from("reviews").select("id, source_id, store_id, moderation_status, original_status").eq("id", reviewId).eq("workspace_id", ws).maybeSingle();
  if (!review) return fail("Review not found.", 404);

  const change = action === "flag" ? { needs_review: true } : action === "resolve" ? { needs_review: false } : { needs_review: false, decision: action === "restore" ? null : action };
  const saved = await db.from("reviews").update({ ...change, original_status: review.original_status ?? review.moderation_status }).eq("id", reviewId).eq("workspace_id", ws);
  if (saved.error) return fail("The decision was not saved.", 500);
  const log = (name: string, detail?: string) => db.from("moderation_log").insert({ workspace_id: ws, review_id: reviewId, actor: "admin", action: name, detail });
  const logged = await log(action);
  if (logged.error) return fail("Saved, but the audit log entry failed.", 500);
  if (action === "flag" || action === "resolve") return NextResponse.json({ store: false });

  const { data: settings } = await db.from("moderation_settings").select("sync_to_store").eq("workspace_id", ws).maybeSingle();
  if (!settings?.sync_to_store) return NextResponse.json({ store: false });

  try {
    const admin = createAdminClient();
    const key = process.env.STORE_ENCRYPTION_KEY;
    const { data: store } = await db.from("stores").select("url, platform").eq("id", review.store_id).eq("workspace_id", ws).single();
    const secret = await admin?.from("store_secrets").select("encrypted").eq("store_id", review.store_id).eq("workspace_id", ws).maybeSingle();
    if (!key || store?.platform !== "woocommerce" || !secret?.data) throw new Error("The store is not connected.");
    const target = action === "restore" ? (review.original_status ?? review.moderation_status) : action;
    const status = STORE_STATUS[target] ?? "hold";
    await woo(store.url, `products/reviews/${encodeURIComponent(review.source_id)}`, decrypt(secret.data.encrypted, key), { status });
    await log("store_updated", status);
    return NextResponse.json({ store: true });
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : "The store could not be reached.";
    await log("store_update_failed", reason);
    return fail(`Saved here, but the store was not updated. ${reason}`, 502);
  }
}
