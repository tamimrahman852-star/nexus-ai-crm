import { NextResponse } from "next/server";

import { completeJson, resolveProvider } from "@/lib/ai/engine";
import { aiEnv } from "@/lib/ai/settings";
import { getSession } from "@/lib/auth/session";
import { buildPrompt, decide, verdictSchema } from "@/lib/commerce/moderation";
import { createRateLimiter } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";

const limited = createRateLimiter({ windowMs: 60_000, max: 12 });
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Analyzes up to 5 new reviews per call. */
export async function POST() {
  const session = await getSession();
  if (!session || session.mode !== "user") return fail("Sign in with a real account first.", 401);
  if (session.role !== "owner" && session.role !== "admin") return fail("Only owners and admins can run moderation.", 403);
  if (resolveProvider(await aiEnv()) === "mock") return fail("Set AI_PROVIDER and its API key to use AI moderation.", 503);
  if (limited(session.id)) return fail("Wait a minute, then run it again.", 429);

  const db = await createClient();
  const ws = session.workspaceId;
  const { data: settings } = await db.from("moderation_settings").select("auto_quarantine, threshold").eq("workspace_id", ws).maybeSingle();
  const { data: reviews, error } = await db.from("reviews").select("id, content, rating, verified_purchase").eq("workspace_id", ws).is("analyzed_at", null).limit(5);
  if (error) return fail("Reviews could not be loaded.", 500);

  let done = 0;
  for (const review of reviews) {
    try {
      // Identical text elsewhere in the workspace always goes to a person.
      const copies = review.content.length > 20 ? await db.from("reviews").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("content", review.content).neq("id", review.id) : null;
      const duplicate = (copies?.count ?? 0) > 0;
      const result = await completeJson(buildPrompt(review.content, review.rating, review.verified_purchase), verdictSchema, { small: true });
      if (!result) break;
      const v = result.value;
      const outcome = decide(v, review.rating, settings?.auto_quarantine ?? false, Number(settings?.threshold ?? 0.9));
      if (duplicate) Object.assign(outcome, { decision: null, needsReview: true });
      const saved = await db.from("reviews").update({ ai_label: v.label, ai_confidence: v.confidence, ai_risk: v.risk, ai_explanation: duplicate ? `${v.explanation} The same text appears in another review.` : v.explanation, ai_evidence: v.evidence, analyzed_at: new Date().toISOString(), needs_review: outcome.needsReview, decision: outcome.decision }).eq("id", review.id).eq("workspace_id", ws);
      if (saved.error) break;
      await db.from("moderation_log").insert({ workspace_id: ws, review_id: review.id, actor: "ai", action: outcome.decision ?? (outcome.needsReview ? "escalated" : "analyzed"), detail: `${v.label}, confidence ${v.confidence}, ${result.provider}` });
      done += 1;
    } catch {
      break;
    }
  }
  if (reviews.length && !done) return fail("The AI service did not give a usable answer. Try again.", 502);
  return NextResponse.json({ done, more: done === 5 });
}
