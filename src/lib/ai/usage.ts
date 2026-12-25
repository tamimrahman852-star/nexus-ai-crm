import "server-only";

import { getSession } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchWithRetry } from "./retry";

/** Bump when a prompt changes, so results can be compared. */
const PROMPT_VERSION = "2026-12-25";

/** Records one AI request. Best effort: logging must never break the request itself. */
export async function recordUsage(entry: { provider: string; model: string; input_tokens: number; output_tokens: number; duration_ms: number; ok: boolean }) {
  try {
    const session = await getSession();
    if (session?.mode !== "user") return;
    await createAdminClient()?.from("ai_requests").insert({ workspace_id: session.workspaceId, prompt_version: PROMPT_VERSION, ...entry });
  } catch {
    // Ignored on purpose.
  }
}

/** A fetch for chat model calls that retries once and records tokens and timing. */
export function trackedFetch(provider: string, model: string, fetchImpl: typeof fetch = fetch): typeof fetch {
  return async (input, init) => {
    const started = Date.now();
    let response: Response | undefined;
    try {
      response = await fetchWithRetry(input, init, fetchImpl);
      return response;
    } finally {
      const data = response?.ok ? await response.clone().json().catch(() => null) : null;
      await recordUsage({
        provider,
        model,
        input_tokens: data?.usage?.prompt_tokens ?? data?.usageMetadata?.promptTokenCount ?? 0,
        output_tokens: data?.usage?.completion_tokens ?? data?.usageMetadata?.candidatesTokenCount ?? 0,
        duration_ms: Date.now() - started,
        ok: response?.ok ?? false,
      });
    }
  };
}
