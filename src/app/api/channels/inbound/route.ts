import { NextResponse } from "next/server";
import { z } from "zod";

import { apiKey, handleIncoming } from "@/lib/commerce/social";
import { safeEqual } from "@/lib/commerce/webhook";
import { createRateLimiter } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

const limited = createRateLimiter({ windowMs: 60_000, max: 60 });
const body = z.object({ id: z.string().min(1).max(100), message: z.string().min(1).max(3000) });

export async function POST(request: Request) {
  const db = createAdminClient();
  const secret = process.env.STORE_ENCRYPTION_KEY;
  if (!db || !secret) return NextResponse.json({ error: "Not configured." }, { status: 503 });
  const given = (request.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  const ws = given.split(".")[0];
  if (!z.string().uuid().safeParse(ws).success || !safeEqual(given, apiKey(ws, secret))) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  if (limited(ws)) return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Send an id and a message." }, { status: 400 });
  const { id, message } = parsed.data;
  return NextResponse.json(await handleIncoming(db, ws, { id: `${ws}:${id}`, kind: "api", pageId: "api", target: id, message }));
}
