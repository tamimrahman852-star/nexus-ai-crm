import { NextResponse, type NextRequest } from "next/server";

import { clientIp, createRateLimiter } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

const limited = createRateLimiter({ windowMs: 60_000, max: 10 });
const KEY = /^[a-f0-9]{64}$/;
const FIELDS = ["name", "email", "phone", "company", "message"] as const;
const MAX_BYTES = 20_000;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
};

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

function reply(request: NextRequest, key: string, isBrowserForm: boolean, status: number, body: { ok: boolean; message: string }) {
  if (isBrowserForm) {
    const url = new URL(`/f/${key}`, request.url);
    url.searchParams.set(body.ok ? "sent" : "error", body.ok ? "1" : body.message);
    return NextResponse.redirect(url, { status: 303 });
  }
  return NextResponse.json(body, { status, headers: { ...CORS, "Cache-Control": "no-store" } });
}

/**
 * Creates a lead from a public form or an inbound webhook (Zapier, Make, a Facebook lead ad, your own backend).
 * Send JSON or a normal HTML form post with: name, email, phone, company, message.
 */
export async function POST(request: NextRequest, context: { params: Promise<{ key: string }> }) {
  const { key } = await context.params;
  const contentType = request.headers.get("content-type") ?? "";
  const isFormPost = /application\/x-www-form-urlencoded|multipart\/form-data/i.test(contentType);
  const isBrowserForm = isFormPost && (request.headers.get("accept") ?? "").includes("text/html");

  if (!KEY.test(key)) return reply(request, key, false, 404, { ok: false, message: "This form is not available." });
  if (limited(`${clientIp(request.headers)}:${key}`)) {
    return reply(request, key, isBrowserForm, 429, { ok: false, message: "Too many submissions. Please try again in a minute." });
  }
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES) {
    return reply(request, key, isBrowserForm, 413, { ok: false, message: "That submission is too large." });
  }

  const input: Record<string, string> = {};
  let honeypot = "";
  try {
    if (isFormPost) {
      const form = await request.formData();
      for (const field of FIELDS) {
        const value = form.get(field);
        if (typeof value === "string") input[field] = value;
      }
      const trap = form.get("_gotcha");
      honeypot = typeof trap === "string" ? trap : "";
    } else {
      const raw = await request.text();
      if (raw.length > MAX_BYTES) return reply(request, key, false, 413, { ok: false, message: "That submission is too large." });
      const data = JSON.parse(raw) as Record<string, unknown>;
      for (const field of FIELDS) {
        const value = data[field];
        if (typeof value === "string") input[field] = value;
        else if (typeof value === "number") input[field] = String(value);
      }
      honeypot = typeof data._gotcha === "string" ? data._gotcha : "";
    }
  } catch {
    return reply(request, key, isBrowserForm, 400, { ok: false, message: "The submission could not be read." });
  }

  // Bots fill in hidden fields. Pretend it worked, and store nothing.
  if (honeypot.trim() !== "") return reply(request, key, isBrowserForm, 200, { ok: true, message: "Thanks!" });

  const admin = createAdminClient();
  if (!admin) return reply(request, key, isBrowserForm, 503, { ok: false, message: "Lead capture is not available right now." });

  const { data, error } = await admin.rpc("capture_lead", { p_key: key, p_payload: input });
  if (error) {
    if (error.code === "P0001") return reply(request, key, isBrowserForm, 422, { ok: false, message: error.message });
    if (error.code === "P0002") return reply(request, key, isBrowserForm, 404, { ok: false, message: "This form is not available." });
    console.error("[api/capture] could not save the lead:", error.message);
    return reply(request, key, isBrowserForm, 500, { ok: false, message: "Something went wrong. Please try again." });
  }

  const message = typeof data?.message === "string" ? data.message : "Thanks! We will be in touch shortly.";
  return reply(request, key, isBrowserForm, 200, { ok: true, message });
}
