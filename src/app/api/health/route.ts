import { NextResponse } from "next/server";

/** For load balancers and uptime monitors: the server is up. It does not touch the database. */
export const GET = () => NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
