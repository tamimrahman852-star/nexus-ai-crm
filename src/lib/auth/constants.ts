/** Cookie that marks a visitor as using the in-memory guest demo. It grants no database access. */
export const GUEST_COOKIE = "nexus_guest";
export const GUEST_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24;

/** Only allow same-site relative redirects. */
export function safeNextPath(value: string | null | undefined, fallback = "/dashboard"): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return fallback;
  return value;
}
