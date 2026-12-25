import "server-only";

import { ACTIONS } from "@/lib/commerce/action-labels";
import { notify } from "@/lib/commerce/autopilot";
import type { createAdminClient } from "@/lib/supabase/admin";

/** Once a day, tells each workspace with autopilot on what needs doing. */
export async function sendDigests(db: NonNullable<ReturnType<typeof createAdminClient>>) {
  const today = new Date().toISOString().slice(0, 10);
  const { data } = await db.from("moderation_settings").select("workspace_id").eq("autopilot", true).or(`last_digest_on.is.null,last_digest_on.lt.${today}`).limit(20);
  for (const { workspace_id } of data ?? []) {
    // Claimed first, so overlapping runs send one digest.
    const claim = await db.from("moderation_settings").update({ last_digest_on: today }).eq("workspace_id", workspace_id).or(`last_digest_on.is.null,last_digest_on.lt.${today}`).select("workspace_id");
    if (!claim.data?.length) continue;
    const { data: counts } = await db.rpc("action_items", { p_ws: workspace_id });
    const lines = ACTIONS.filter(([key]) => counts?.[key] > 0).map(([key, label]) => `${counts[key]} ${label}`);
    if (lines.length) await notify(db, workspace_id, `Today's work: ${lines.join("; ")}.`);
  }
}
