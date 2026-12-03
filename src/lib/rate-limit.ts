/**
 * A small in-memory rate limiter. It protects a single server instance from bursts and accidents;
 * use a shared store such as Upstash Redis if you need one limit across every instance.
 */
export function createRateLimiter(options: { windowMs: number; max: number }) {
  const hits = new Map<string, number[]>();

  return function isLimited(key: string): boolean {
    const now = Date.now();
    const recent = (hits.get(key) ?? []).filter((time) => now - time < options.windowMs);
    recent.push(now);
    hits.set(key, recent);

    if (hits.size > 5000) {
      for (const [storedKey, times] of hits) {
        if (times.every((time) => now - time >= options.windowMs)) hits.delete(storedKey);
      }
    }
    return recent.length > options.max;
  };
}

/** The caller's IP as reported by the proxy in front of the app. */
export function clientIp(headers: Headers): string {
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip") || "unknown";
}
