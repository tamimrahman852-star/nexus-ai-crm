import { NextResponse } from "next/server";
import { z } from "zod";

import { getSession } from "@/lib/auth/session";
import { publishReply } from "@/lib/commerce/autopilot";
import { encrypt } from "@/lib/commerce/woocommerce";
import { createAdminClient } from "@/lib/supabase/admin";

const input = z.union([
  z.object({ action: z.enum(["approve", "reject"]), reviewId: z.string().uuid(), body: z.string().min(1).max(800) }),
  z.object({ action: z.literal("wordpress"), storeId: z.string().uuid(), user: z.string().min(1).max(100), password: z.string().min(10).max(100) }),
]);
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(request: Request) {
  const session = await getSession();
  if (session?.mode !== "user" || (session.role !== "owner" && session.role !== "admin")) return fail("Only owners and admins can do this.", 403);
  const db = createAdminClient();
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!db || !parsed.success) return fail("That request is not valid.", 400);
  const data = parsed.data;
  const ws = session.workspaceId;

  if (data.action === "wordpress") {
    const key = process.env.STORE_ENCRYPTION_KEY;
    if (!key) return fail("Set STORE_ENCRYPTION_KEY first.", 503);
    const saved = await db.from("store_secrets").update({ wp_encrypted: encrypt(`${data.user}:${data.password}`, key) }).eq("store_id", data.storeId).eq("workspace_id", ws).select("store_id");
    return saved.data?.length ? NextResponse.json({ ok: true }) : fail("Store not found.", 404);
  }

  // Claim the reply so two clicks cannot publish it twice.
  const claim = await db.from("review_replies").update({ status: data.action === "approve" ? "publishing" : "rejected" }).eq("review_id", data.reviewId).eq("workspace_id", ws).in("status", ["pending", "failed"]).select("review_id");
  if (!claim.data?.length) return fail("This reply was already handled.", 409);
  const failed = data.action === "approve" ? await publishReply(db, ws, data.reviewId, data.body) : null;
  return failed ? fail(failed, 502) : NextResponse.json({ ok: true });
}
