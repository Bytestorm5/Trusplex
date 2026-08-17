/**
 * Atlassian Statuspage reader. Every Statuspage-hosted page serves a public
 * JSON API under its own domain — `/api/v2/summary.json` with components
 * and incidents, `/api/v2/status.json` with just the rollup — so watching
 * one needs the page's URL and nothing else.
 */

import {
  NotFoundError,
  ProviderError,
  RateLimitError,
  type InstanceContext,
  type StatusLevel,
} from "@trusplex/kernel";

export interface StatuspageAnswer {
  /** The page's own name for itself ("OpenAI", "GitHub"). */
  name: string;
  level: StatusLevel;
  summary: string | null;
  /** The human page, from the payload when it names one. */
  url: string;
  raw: unknown;
}

interface StatuspagePayload {
  page?: { name?: string; url?: string };
  status?: { indicator?: string; description?: string };
  incidents?: Array<{ name?: string; status?: string }>;
}

/** Statuspage's indicator vocabulary → the kernel's closed level set. */
const INDICATOR_LEVEL: Record<string, StatusLevel> = {
  none: "operational",
  minor: "degraded",
  major: "down",
  critical: "down",
  maintenance: "degraded",
};

export async function readStatuspage(
  ctx: InstanceContext,
  base: string,
): Promise<StatuspageAnswer> {
  // Prefer summary.json (it carries incidents); fall back to status.json
  // for pages that only expose the rollup.
  let payload: StatuspagePayload;
  try {
    payload = await fetchJson(ctx, `${base}/api/v2/summary.json`);
  } catch (error) {
    if (!(error instanceof NotFoundError)) throw error;
    payload = await fetchJson(ctx, `${base}/api/v2/status.json`);
  }

  const indicator = payload.status?.indicator ?? "";
  const level = INDICATOR_LEVEL[indicator] ?? "unknown";
  const incident = payload.incidents?.[0]?.name;
  const description = payload.status?.description ?? null;

  return {
    name: payload.page?.name ?? new URL(base).hostname,
    level,
    summary: incident ? `${description ?? "Incident"} — ${incident}` : description,
    url: payload.page?.url ?? base,
    raw: payload,
  };
}

async function fetchJson(
  ctx: InstanceContext,
  url: string,
): Promise<StatuspagePayload> {
  await ctx.rateLimiter.acquire();
  let response: Response;
  try {
    response = await ctx.fetch(url, {
      headers: { accept: "application/json" },
      ...(ctx.signal ? { signal: ctx.signal } : {}),
    });
  } catch (cause) {
    throw new ProviderError(`Status page unreachable: ${url}`, { cause });
  }
  if (response.status === 429) {
    throw new RateLimitError(`Status page rate limit: ${url}`);
  }
  if (response.status === 404) {
    throw new NotFoundError(`No Statuspage API at ${url}`);
  }
  if (!response.ok) {
    throw new ProviderError(`Status page answered HTTP ${response.status}: ${url}`);
  }
  const payload = (await response.json().catch(() => null)) as StatuspagePayload | null;
  if (payload === null || typeof payload !== "object" || !payload.status) {
    throw new NotFoundError(`${url} did not answer in the Statuspage shape`);
  }
  return payload;
}
