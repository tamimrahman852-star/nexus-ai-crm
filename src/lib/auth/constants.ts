/** Cookie that marks a visitor as using the in-memory guest demo. It grants no database access. */
export const GUEST_COOKIE = "nexus_guest";
export const GUEST_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24;

/** Remembers which workspace a signed-in user last opened. The server re-checks membership on every request. */
export const WORKSPACE_COOKIE = "nexus_workspace";
export const WORKSPACE_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

/** Only allow same-site relative redirects. */
export function safeNextPath(value: string | null | undefined, fallback = "/dashboard"): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\") || /[\u0000-\u001f\u007f]/.test(value)) return fallback;
  return value;
}
