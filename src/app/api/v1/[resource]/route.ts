import { createHash } from "node:crypto";
import { NextResponse } from "next/server";

import { API_RESOURCES } from "@/lib/commerce/api-resources";
import { createRateLimiter } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

const limited = createRateLimiter({ windowMs: 60_000, max: 60 });
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function GET(request: Request, { params }: { params: Promise<{ resource: string }> }) {
  const { resource } = await params;
  const db = createAdminClient();
  if (!db) return fail("Not configured.", 503);
  const given = (request.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  if (!given.startsWith("nxs_")) return fail("Send your API key as a Bearer token.", 401);
  const { data: key } = await db.from("api_keys").select("id, workspace_id").eq("hash", createHash("sha256").update(given).digest("hex")).is("revoked_at", null).maybeSingle();
  if (!key) return fail("This API key is not valid.", 401);
  if (limited(key.id)) return fail("Too many requests.", 429);
  if (!Object.hasOwn(API_RESOURCES, resource)) return fail("Unknown resource.", 404);
  const quota = await db.rpc("api_hit", { p_ws: key.workspace_id });
  if (quota.error) return fail("The quota could not be checked.", 500);
  if (quota.data !== true) return fail("Your monthly API quota is used up.", 429);

  const query = new URL(request.url).searchParams;
  const limit = Math.min(Math.max(Number(query.get("limit")) || 50, 1), 100);
  const offset = Math.max(Math.trunc(Number(query.get("offset")) || 0), 0);
  const { table, columns }: { table: string; columns: string } = API_RESOURCES[resource as keyof typeof API_RESOURCES];
  // The workspace always comes from the key.
  const { data, error } = await db.from(table).select(columns).eq("workspace_id", key.workspace_id).order("id").range(offset, offset + Math.trunc(limit) - 1);
  if (error) return fail("The data could not be read.", 500);
  await db.from("api_keys").update({ last_used_at: new Date().toISOString() }).eq("id", key.id);
  return NextResponse.json({ data, limit: Math.trunc(limit), offset });
}
