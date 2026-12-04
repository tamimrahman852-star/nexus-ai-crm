import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { MAX_NOTES_CHARS, summarizeMeeting } from "@/lib/ai/meeting";
import { getSession } from "@/lib/auth/session";
import { clientIp, createRateLimiter } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { LEAD_STAGES } from "@/types/crm";

const limited = createRateLimiter({ windowMs: 60_000, max: 10 });

const bodySchema = z.object({
  notes: z.string().min(10).max(MAX_NOTES_CHARS * 2),
  leadId: z.string().max(100).optional(),
  // Guests have no database, so the browser names the deal.
  guestLead: z.object({ company: z.string().max(200), stage: z.enum(LEAD_STAGES) }).optional(),
});

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in or open the guest demo first." }, { status: 401 });
  if (limited(session.mode === "user" ? session.id : `guest:${clientIp(request.headers)}`)) {
    return NextResponse.json({ error: "You are summarizing too quickly. Wait a moment and try again." }, { status: 429 });
  }

  const raw = await request.text();
  if (raw.length > 60_000) return NextResponse.json({ error: "Those notes are too large." }, { status: 413 });
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "The request must be valid JSON." }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(payload);
  if (!parsed.success) return NextResponse.json({ error: `Paste the meeting notes (at least 10 characters, at most ${MAX_NOTES_CHARS}).` }, { status: 400 });

  try {
    let lead: { company: string; stage: (typeof LEAD_STAGES)[number] } | null = parsed.data.guestLead ?? null;
    if (session.mode === "user" && parsed.data.leadId) {
      const supabase = await createClient();
      const { data } = await supabase.from("leads").select("company, stage").eq("id", parsed.data.leadId).eq("workspace_id", session.workspaceId).maybeSingle();
      if (!data) return NextResponse.json({ error: "That lead was not found, or you do not have access to it." }, { status: 403 });
      lead = { company: String(data.company), stage: data.stage as (typeof LEAD_STAGES)[number] };
    }
    const outcome = await summarizeMeeting(parsed.data.notes, lead);
    return NextResponse.json(outcome, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[api/ai/meeting] failure:", error);
    return NextResponse.json({ error: "The notes could not be summarized. Try again in a moment." }, { status: 500 });
  }
}
