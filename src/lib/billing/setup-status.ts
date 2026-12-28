/** Which features have their settings. Reports only whether a variable is present, never its value. */
export function setupStatus(env: Record<string, string | undefined> = process.env) {
  const checks: [string, string[]][] = [
    ["Login and database", ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"]],
    ["Site address", ["NEXT_PUBLIC_SITE_URL"]],
    ["Store connection", ["STORE_ENCRYPTION_KEY"]],
    ["Scheduled jobs (sync, autopilot, reports)", ["CRON_SECRET"]],
    ["AI", ["AI_PROVIDER"]],
    ["AI cost figures and dollar budgets", ["NEXT_PUBLIC_AI_INPUT_USD_PER_MTOK", "NEXT_PUBLIC_AI_OUTPUT_USD_PER_MTOK"]],
    ["Email", ["RESEND_API_KEY", "EMAIL_FROM"]],
    ["Email inbox", ["RESEND_INBOUND_SECRET", "INBOUND_EMAIL_DOMAIN", "NEXT_PUBLIC_INBOUND_EMAIL_DOMAIN"]],
    ["Payment", ["SSLCOMMERZ_STORE_ID", "SSLCOMMERZ_STORE_PASSWORD", "USD_TO_BDT"]],
    ["Facebook, Instagram, WhatsApp", ["META_APP_SECRET", "META_VERIFY_TOKEN"]],
    ["YouTube", ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"]],
  ];
  const list = checks.map(([name, keys]) => ({ name, missing: keys.filter((key) => !env[key]?.trim()) }));
  // The AI key that is needed depends on the chosen provider.
  const ai = env.AI_PROVIDER?.trim().toLowerCase();
  const aiKey = ai === "gemini" ? "GEMINI_API_KEY" : ai === "openai" ? "OPENAI_API_KEY" : null;
  if (aiKey && !env[aiKey]?.trim()) list.find((c) => c.name === "AI")?.missing.push(aiKey);
  return list;
}
