import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";
import { getSession } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchWithRetry } from "./retry";

/** Bump when a prompt changes, so results can be compared. */
const PROMPT_VERSION = "2026-12-25";

/** Lets scheduled jobs and webhooks, which have no signed-in user, say whose AI use this is. */
const workspace = new AsyncLocalStorage<string>();
export const withWorkspace = <T>(ws: string, task: () => T) => workspace.run(ws, task);

async function currentWorkspace() {
  const known = workspace.getStore();
  if (known) return known;
  const session = await getSession().catch(() => null);
  return session?.mode === "user" ? session.workspaceId : null;
}

/** Takes one credit before a request. Limits apply only when BILLING_ENFORCE is "true"; use is counted either way. */
export async function reserveCredit() {
  const ws = await currentWorkspace();
  const db = createAdminClient();
  if (!db) return;
  // The platform owner's switch and budgets come first. If they cannot be read, nothing is sent.
  const gate = await db.rpc("ai_gate", { p_ws: ws, p_in: Number(process.env.NEXT_PUBLIC_AI_INPUT_USD_PER_MTOK) || 0, p_out: Number(process.env.NEXT_PUBLIC_AI_OUTPUT_USD_PER_MTOK) || 0 });
  if (gate.error) throw new Error("AI limits could not be checked.");
  if (gate.data) throw new Error(gate.data as string);
  if (!ws) return;
  const { data, error } = await db.rpc("consume_credits", { p_ws: ws, p_credits: 1, p_enforce: process.env.BILLING_ENFORCE === "true" });
  if (process.env.BILLING_ENFORCE === "true" && (error || data !== true)) throw new Error("AI credit limit reached. Upgrade the plan or wait for the next reset.");
}

/** Gives the credit back for a failed request, or charges more when the request cost over one credit. */
async function settleCredit(ws: string, ok: boolean, input: number, output: number) {
  const cost = (input * Number(process.env.NEXT_PUBLIC_AI_INPUT_USD_PER_MTOK || 0) + output * Number(process.env.NEXT_PUBLIC_AI_OUTPUT_USD_PER_MTOK || 0)) / 1_000_000;
  const extra = ok ? Math.max(Math.ceil(cost / 0.002) - 1, 0) : -1;
  if (extra) await createAdminClient()?.rpc("consume_credits", { p_ws: ws, p_credits: extra, p_enforce: false });
}

/** Records one AI request. Best effort: logging must never break the request itself. */
export async function recordUsage(entry: { provider: string; model: string; input_tokens: number; output_tokens: number; duration_ms: number; ok: boolean }) {
  try {
    const ws = await currentWorkspace();
    if (!ws) return;
    await settleCredit(ws, entry.ok, entry.input_tokens, entry.output_tokens);
    await createAdminClient()?.from("ai_requests").insert({ workspace_id: ws, prompt_version: PROMPT_VERSION, ...entry });
  } catch {
    // Ignored on purpose.
  }
}

/** A fetch for chat model calls that retries once and records tokens and timing. */
export function trackedFetch(provider: string, model: string, fetchImpl: typeof fetch = fetch): typeof fetch {
  return async (input, init) => {
    const started = Date.now();
    let response: Response | undefined;
    await reserveCredit();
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
