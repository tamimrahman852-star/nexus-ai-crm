/** Which model a task uses. Routine tasks take the smaller, cheaper one when it is set. */
export function modelFor(provider: "gemini" | "openai", small = false, env: Record<string, string | undefined> = process.env): string {
  const prefix = provider === "gemini" ? "GEMINI" : "OPENAI";
  const main = env[`${prefix}_MODEL`]?.trim() || (provider === "gemini" ? "gemini-2.5-flash" : "gpt-4o-mini");
  return (small && env[`${prefix}_SMALL_MODEL`]?.trim()) || main;
}
