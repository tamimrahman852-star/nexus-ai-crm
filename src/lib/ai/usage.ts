import "server-only";

import { getSession } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";

/** Records one AI request. Best effort: logging must never break the request itself. */
export async function recordUsage(entry: { provider: string; model: string; input_tokens: number; output_tokens: number; duration_ms: number; ok: boolean }) {
  try {
    const session = await getSession();
    if (session?.mode !== "user") return;
    await createAdminClient()?.from("ai_requests").insert({ workspace_id: session.workspaceId, ...entry });
  } catch {
    // Ignored on purpose.
  }
}
