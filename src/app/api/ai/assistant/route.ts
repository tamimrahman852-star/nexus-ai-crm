import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { MAX_HISTORY, MAX_MESSAGE_CHARS, askAssistant } from "@/lib/assistant/run";
import { activitySchema, leadSchema } from "@/lib/ai/schemas";
import { getSession } from "@/lib/auth/session";
import type { CrmData } from "@/lib/data/repository";
import { createSupabaseRepository } from "@/lib/data/supabase-repository";
import { DEMO_NOW } from "@/lib/demo-data";
import { trainWinModel } from "@/lib/ml/win-model";
import { clientIp, createRateLimiter } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { LEAD_PRIORITIES, WORKSPACE_ROLES } from "@/types/crm";

const limited = createRateLimiter({ windowMs: 60_000, max: 20 });
const MAX_BODY_BYTES = 400_000;

const text = (max: number) => z.string().max(max);
const taskSchema = z.object({
  id: text(100), leadId: text(100).nullable(), title: text(300), notes: text(1000), dueAt: text(40).nullable(),
  priority: z.enum(LEAD_PRIORITIES), isDone: z.boolean(), doneAt: text(40).nullable(), createdAt: text(40), createdByRule: text(100).nullable(),
});
const memberSchema = z.object({ userId: text(100), name: text(200), email: text(320), role: z.enum(WORKSPACE_ROLES), joinedAt: text(40) });

const bodySchema = z.object({
  messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: text(MAX_MESSAGE_CHARS * 2) })).min(1).max(40),
  // Only guests send data. The guest demo lives in the browser, so the server has nothing else to read.
  snapshot: z.object({
    leads: z.array(leadSchema).max(300),
    activities: z.array(activitySchema).max(300),
    tasks: z.array(taskSchema).max(300),
    members: z.array(memberSchema).max(20),
  }).optional(),
});

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in or open the guest demo to use the assistant." }, { status: 401 });
  if (limited(session.mode === "user" ? session.id : `guest:${clientIp(request.headers)}`)) {
    return NextResponse.json({ error: "You are asking too quickly. Wait a moment and try again." }, { status: 429 });
  }

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return NextResponse.json({ error: "That request is too large." }, { status: 413 });
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "The request must be valid JSON." }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(payload);
  if (!parsed.success) return NextResponse.json({ error: "Ask a question in 2,000 characters or fewer." }, { status: 400 });
  if (parsed.data.messages[parsed.data.messages.length - 1].role !== "user") return NextResponse.json({ error: "The last message must be a question." }, { status: 400 });

  try {
    let data: CrmData;
    let now: Date;

    if (session.mode === "user") {
      // Real accounts: read the workspace through the user's own session, so Row Level Security applies.
      data = await createSupabaseRepository(await createClient(), session.workspaceId).loadAll();
      now = new Date();
    } else {
      const snapshot = parsed.data.snapshot;
      if (!snapshot) return NextResponse.json({ error: "The guest demo needs its data attached to the request." }, { status: 400 });
      data = { ...snapshot, notifications: [], runs: [], rules: [], emails: [] };
      now = DEMO_NOW;
    }

    const { model } = trainWinModel(data.leads, { emails: data.emails, activities: data.activities });
    const answer = await askAssistant(parsed.data.messages.slice(-MAX_HISTORY), { data, now, model });
    return NextResponse.json(answer, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[api/ai/assistant] failure:", error);
    return NextResponse.json({ error: "The assistant could not answer. Try again in a moment." }, { status: 500 });
  }
}
