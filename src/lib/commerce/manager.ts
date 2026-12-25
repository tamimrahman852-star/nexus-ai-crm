import "server-only";
import { z } from "zod";

import { completeJson } from "@/lib/ai/engine";
import { notify } from "@/lib/commerce/autopilot";
import type { createAdminClient } from "@/lib/supabase/admin";

/** Finds what needs doing, tells the admins about new urgent items and writes a short plan. */
export async function runManager(db: NonNullable<ReturnType<typeof createAdminClient>>, ws: string) {
  const { data: fresh, error } = await db.rpc("refresh_actions", { p_ws: ws });
  if (error) throw new Error("The analysis failed.");
  for (const title of (fresh ?? []) as string[]) await notify(db, ws, title, true);

  const { data: items } = await db.from("action_items").select("title, advice").eq("workspace_id", ws).eq("dismissed", false).order("priority");
  // Only counts and fixed advice go to the AI, no customer details. Without an AI key the list still works.
  const plan = items?.length
    ? await completeJson(
        `You manage a small online business. Using only this list, write a short plan for today in simple Bengali, most urgent first. Do not invent numbers. Reply with JSON {"plan": string}.\n${JSON.stringify(items)}`,
        z.object({ plan: z.string().max(1500) }),
      ).catch(() => null)
    : null;
  await db.from("moderation_settings").upsert({ workspace_id: ws, briefing: plan?.value.plan ?? null, briefing_at: new Date().toISOString() });
}
