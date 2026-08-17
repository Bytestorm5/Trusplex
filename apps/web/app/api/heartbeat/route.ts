/**
 * The heartbeat (ADR-0008): one idempotent endpoint that advances all
 * background work — call it on any schedule, from anywhere.
 *
 *   - hosted: point the platform's cron at it (Vercel cron, GitHub Actions
 *     schedule, an uptime pinger — anything that can hit a URL)
 *   - local: the optional worker process calls the same engine method
 *
 * At-least-once is the contract: overlapping calls coalesce in-process and
 * a cross-process double-tick only re-reads a due change. Nothing in the
 * system depends on a resident process.
 *
 * Auth: set TRUSPLEX_HEARTBEAT_TOKEN in any hosted deployment and send it
 * as `Authorization: Bearer <token>` (or `?token=` for cron services that
 * cannot set headers). Without the env var the endpoint is open — local
 * development only.
 */

import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { engine } from "@/lib/engine";

export const dynamic = "force-dynamic";

function authorized(request: NextRequest): boolean {
  const required = process.env["TRUSPLEX_HEARTBEAT_TOKEN"];
  if (!required) return true; // unset = local development
  const header = request.headers.get("authorization") ?? "";
  const presented = header.startsWith("Bearer ")
    ? header.slice("Bearer ".length)
    : (request.nextUrl.searchParams.get("token") ?? "");
  const a = Buffer.from(presented);
  const b = Buffer.from(required);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function beat(request: NextRequest): Promise<NextResponse> {
  if (!authorized(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const eng = await engine();
  const result = await eng.jobs.tick();
  return NextResponse.json({
    ok: true,
    checked: result.checked,
    pending: result.pending,
    statusChecks: result.statusChecks,
    tlsChecks: result.tlsChecks,
    at: new Date().toISOString(),
  });
}

// GET for cron services that can only ping a URL; POST for everything else.
export const GET = beat;
export const POST = beat;
