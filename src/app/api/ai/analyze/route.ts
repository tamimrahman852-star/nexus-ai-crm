import { NextResponse, type NextRequest } from "next/server";

import { analyze } from "@/lib/ai/engine";
import { getSession } from "@/lib/auth/session";
import { analyzeRequestSchema } from "@/lib/ai/schemas";


const MAX_BODY_BYTES = 100 * 1024;
const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 30;

// Best-effort in-memory limiter. It protects a single server instance from bursts;
// use a shared store such as Upstash Redis if you need a global limit.
const hits = new Map<string, number[]>();

function isRateLimited(key: string): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((time) => now - time < WINDOW_MS);
  recent.push(now);
  hits.set(key, recent);

  if (hits.size > 5000) {
    for (const [storedKey, times] of hits) {
      if (times.every((time) => now - time >= WINDOW_MS)) hits.delete(storedKey);
    }
  }
  return recent.length > MAX_REQUESTS_PER_WINDOW;
}

export async function POST(request: NextRequest) {
  // Only signed-in users and guest-demo visitors may call the AI endpoint.
  if (!(await getSession())) {
    return NextResponse.json({ error: "Sign in or open the guest demo to use AI features." }, { status: 401 });
  }

  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (isRateLimited(forwarded || "anonymous")) {
    return NextResponse.json({ error: "Too many requests. Wait a minute and try again." }, { status: 429 });
  }

  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Request body is too large." }, { status: 413 });
  }

  let payload: unknown;
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) {
      return NextResponse.json({ error: "Request body is too large." }, { status: 413 });
    }
    payload = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  const parsed = analyzeRequestSchema.safeParse(payload);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field = issue?.path.join(".") || "request";
    return NextResponse.json({ error: `Invalid ${field}: ${issue?.message ?? "check the request format."}` }, { status: 400 });
  }

  try {
    const result = await analyze(parsed.data);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[api/ai/analyze] unexpected failure:", error);
    return NextResponse.json({ error: "The analysis could not be completed. Try again in a moment." }, { status: 500 });
  }
}
