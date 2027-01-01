import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { applyOverrides } from "./overrides";

let cached: { at: number; env: Record<string, string | undefined> } | null = null;

/** Read at most once a minute. Falls back to the environment when settings cannot be read. */
export async function aiEnv(): Promise<Record<string, string | undefined>> {
  if (cached && Date.now() - cached.at < 60_000) return cached.env;
  const result = await createAdminClient()?.from("platform_settings").select("ai_provider, ai_model, ai_small_model").single();
  const env = applyOverrides(process.env, result?.data ?? null);
  if (result && !result.error) cached = { at: Date.now(), env };
  return env;
}

export const forgetAiSettings = () => {
  cached = null;
};
