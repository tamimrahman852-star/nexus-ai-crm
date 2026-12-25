import { NextResponse } from "next/server";
import { z } from "zod";

import { getSession } from "@/lib/auth/session";
import { apiKey, sendReply } from "@/lib/commerce/social";
import { encrypt } from "@/lib/commerce/woocommerce";
import { createAdminClient } from "@/lib/supabase/admin";

const input = z.union([
  z.object({ action: z.literal("connect"), platform: z.enum(["facebook", "instagram", "whatsapp"]), pageId: z.string().regex(/^\d{5,30}$/), token: z.string().min(20).max(600) }),
  z.object({ action: z.enum(["approve", "reject"]), commentId: z.string().max(100), body: z.string().min(1).max(800) }),
]);
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** The key for connecting a custom website or app. */
export async function GET() {
  const session = await getSession();
  if (session?.mode !== "user" || (session.role !== "owner" && session.role !== "admin")) return fail("Only owners and admins can do this.", 403);
  const key = process.env.STORE_ENCRYPTION_KEY;
  return key ? NextResponse.json({ key: apiKey(session.workspaceId, key) }) : fail("Set STORE_ENCRYPTION_KEY first.", 503);
}

export async function POST(request: Request) {
  const session = await getSession();
  if (session?.mode !== "user" || (session.role !== "owner" && session.role !== "admin")) return fail("Only owners and admins can do this.", 403);
  const db = createAdminClient();
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!db || !parsed.success) return fail("That request is not valid.", 400);
  const data = parsed.data;
  const ws = session.workspaceId;

  if (data.action === "connect") {
    const key = process.env.STORE_ENCRYPTION_KEY;
    if (!key) return fail("Set STORE_ENCRYPTION_KEY first.", 503);
    // A Page already linked to another workspace is never taken over.
    const { data: owner } = await db.from("social_pages").select("workspace_id").eq("page_id", data.pageId).maybeSingle();
    if (owner && owner.workspace_id !== ws) return fail("This account is connected to another workspace.", 409);
    // Only someone holding a working token for the Page may claim its id.
    const fields = data.platform === "instagram" ? "me?fields=instagram_business_account" : data.platform === "whatsapp" ? `${data.pageId}?fields=id` : "me?fields=id";
    const check = await fetch(`https://graph.facebook.com/${fields}`, { headers: { Authorization: `Bearer ${data.token}` }, signal: AbortSignal.timeout(15_000) }).then((r) => r.json()).catch(() => null);
    const found = data.platform === "instagram" ? check?.instagram_business_account?.id : check?.id;
    if (found !== data.pageId) return fail("That token does not belong to this account id.", 400);
    const saved = await db.from("social_pages").upsert({ page_id: data.pageId, platform: data.platform, workspace_id: ws, encrypted: encrypt(data.token, key) });
    return saved.error ? fail("The account was not saved.", 500) : NextResponse.json({ ok: true });
  }

  const claim = await db.from("social_comments").update({ status: data.action === "approve" ? "sending" : "rejected" }).eq("comment_id", data.commentId).eq("workspace_id", ws).in("status", ["pending", "failed"]).select("page_id, kind, target, comment_id");
  if (!claim.data?.length) return fail("This comment was already handled.", 409);
  if (data.action === "reject") return NextResponse.json({ ok: true });
  try {
    const row = claim.data[0];
    if (row.kind === "api") throw new Error("Replies for your own app are only returned by the API; copy this text into your app.");
    await sendReply(db, ws, { kind: row.kind, pageId: row.page_id, target: row.target ?? row.comment_id }, data.body);
    await db.from("social_comments").update({ status: "replied", reply: data.body }).eq("comment_id", data.commentId);
    return NextResponse.json({ ok: true });
  } catch (cause) {
    await db.from("social_comments").update({ status: "pending" }).eq("comment_id", data.commentId);
    return fail(cause instanceof Error ? cause.message : "Publishing failed.", 502);
  }
}
