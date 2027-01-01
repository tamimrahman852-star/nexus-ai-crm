/** The environment with the owner's saved choices laid over it. Empty choices change nothing. */
export function applyOverrides(env: Record<string, string | undefined>, saved: { ai_provider?: string; ai_model?: string; ai_small_model?: string } | null): Record<string, string | undefined> {
  const result = { ...env };
  if (!saved) return result;
  if (saved.ai_provider) result.AI_PROVIDER = saved.ai_provider;
  const prefix = result.AI_PROVIDER?.toLowerCase() === "openai" ? "OPENAI" : "GEMINI";
  if (saved.ai_model) result[`${prefix}_MODEL`] = saved.ai_model;
  if (saved.ai_small_model) result[`${prefix}_SMALL_MODEL`] = saved.ai_small_model;
  return result;
}
