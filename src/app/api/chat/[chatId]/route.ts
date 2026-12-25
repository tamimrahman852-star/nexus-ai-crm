import { NextResponse } from "next/server";
import { z } from "zod";

import { notify } from "@/lib/commerce/autopilot";
import { handleIncoming } from "@/lib/commerce/social";
import { createRateLimiter } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

const perVisitor = createRateLimiter({ windowMs: 60_000, max: 8 });
const perIp = createRateLimiter({ windowMs: 60_000, max: 20 });
/** A hard daily ceiling per workspace, because every message can cost AI credit. */
const DAILY_LIMIT = 500;
const uuid = z.string().uuid();
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
type Params = { params: Promise<{ chatId: string }> };

async function open(params: Params["params"]) {
  const { chatId } = await params;
  const db = createAdminClient();
  if (!db || !uuid.safeParse(chatId).success) return null;
  const { data } = await db.from("chat_widgets").select("workspace_id").eq("public_id", chatId).eq("enabled", true).maybeSingle();
  return data && { db, ws: data.workspace_id as string };
}

/** The visitor id is a random value kept in their browser; only its holder can read the conversation. */
export async function GET(request: Request, { params }: Params) {
  const chat = await open(params);
  const visitor = new URL(request.url).searchParams.get("visitor") ?? "";
  if (!chat || !uuid.safeParse(visitor).success) return fail("Chat is not available.", 404);
  const { data, error } = await chat.db.from("social_comments").select("comment_id, message, reply, status").eq("workspace_id", chat.ws).eq("kind", "web_chat").eq("target", visitor).order("created_at", { ascending: false }).limit(30);
  if (error) return fail("Could not load the chat.", 500);
  // Drafts waiting for approval are never shown to the visitor.
  return NextResponse.json({ messages: data.reverse().map((m) => ({ id: m.comment_id, message: m.message, reply: m.status === "replied" ? m.reply : null })) });
}

export async function POST(request: Request, { params }: Params) {
  const chat = await open(params);
  if (!chat) return fail("Chat is not available.", 404);
  const parsed = z.object({ visitor: uuid, message: z.string().trim().min(1).max(1000) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Write a message of up to 1000 characters.", 400);
  const { visitor, message } = parsed.data;
  const ip = request.headers.get("x-nf-client-connection-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0] ?? "unknown";
  if (perVisitor(visitor) || perIp(ip)) return fail("Please wait a moment.", 429);
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const { count, error } = await chat.db.from("social_comments").select("comment_id", { count: "exact", head: true }).eq("workspace_id", chat.ws).eq("kind", "web_chat").gte("created_at", since);
  if (error || (count ?? 0) >= DAILY_LIMIT) return fail("Chat is busy. Please try again later.", 429);

  const id = `${chat.ws}:chat:${crypto.randomUUID()}`;
  const result = await handleIncoming(chat.db, chat.ws, { id, kind: "web_chat", pageId: "web", target: visitor, message });
  if (result.action === "ignored") {
    // Autopilot is off: keep the message for a person to answer.
    const saved = await chat.db.from("social_comments").insert({ comment_id: id, workspace_id: chat.ws, page_id: "web", kind: "web_chat", target: visitor, message, status: "pending" });
    if (saved.error) return fail("The message was not sent.", 500);
    await notify(chat.db, chat.ws, `New website chat message: "${message.slice(0, 80)}"`, true);
  }
  return NextResponse.json({ ok: true });
}
