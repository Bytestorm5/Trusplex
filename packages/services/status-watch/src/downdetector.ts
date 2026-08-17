/**
 * Downdetector reader. Downdetector's public company pages have no JSON API
 * — the crowd-reported status rides inside the page: an `og:title` naming
 * the company, a status token (`success` / `warning` / `danger`) in the
 * embedded chart bootstrap, and the recent report-count series. Parsing is
 * deliberately tolerant and every miss degrades to `unknown` rather than a
 * guess; the declaration says so in its notes.
 */

import {
  NotFoundError,
  ProviderError,
  RateLimitError,
  type InstanceContext,
  type StatusLevel,
} from "@trusplex/kernel";

export const DOWNDETECTOR_DEFAULT_BASE = "https://downdetector.com";

export interface DowndetectorAnswer {
  /** Company name off the page, else the slug. */
  name: string;
  level: StatusLevel;
  summary: string | null;
  url: string;
  /** Most recent crowd report count when the page's series parsed. */
  latestReports: number | null;
  raw: unknown;
}

/** Downdetector's traffic-light vocabulary → the kernel's closed level set. */
const STATUS_LEVEL: Record<string, StatusLevel> = {
  success: "operational",
  warning: "degraded",
  danger: "down",
};

export function downdetectorPageUrl(base: string, slug: string): string {
  return `${base}/status/${slug}/`;
}

export async function readDowndetector(
  ctx: InstanceContext,
  base: string,
  slug: string,
): Promise<DowndetectorAnswer> {
  const url = downdetectorPageUrl(base, slug);
  await ctx.rateLimiter.acquire();
  let response: Response;
  try {
    response = await ctx.fetch(url, {
      headers: { accept: "text/html" },
      ...(ctx.signal ? { signal: ctx.signal } : {}),
    });
  } catch (cause) {
    throw new ProviderError(`Downdetector unreachable: ${url}`, { cause });
  }
  if (response.status === 429) {
    throw new RateLimitError(`Downdetector rate limit: ${url}`);
  }
  if (response.status === 404) {
    throw new NotFoundError(`Downdetector has no page for ${slug}`);
  }
  if (!response.ok) {
    throw new ProviderError(`Downdetector answered HTTP ${response.status}: ${url}`);
  }

  const html = await response.text();
  const status = matchOf(html, /['"]?status['"]?\s*:\s*['"](success|warning|danger)['"]/);
  if (status === null) {
    // A page that renders but carries no status token is not a company
    // page (a search page, a redirect shell) — say so, don't guess.
    throw new NotFoundError(`${url} does not look like a Downdetector company page`);
  }

  return {
    name: nameOf(html) ?? slug,
    level: STATUS_LEVEL[status] ?? "unknown",
    summary: summaryOf(html),
    url,
    latestReports: latestReportsOf(html),
    raw: { url, status, htmlLength: html.length },
  };
}

const matchOf = (html: string, pattern: RegExp): string | null =>
  html.match(pattern)?.[1] ?? null;

function nameOf(html: string): string | null {
  const og = matchOf(
    html,
    /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/,
  );
  // og:title reads "Acme down? Current problems and outages" — keep the name.
  return og?.split(/\s+(?:down\?|outage|status)/i)[0]?.trim() || null;
}

/** The page's own verdict line, e.g. "User reports indicate problems at Acme". */
function summaryOf(html: string): string | null {
  const line = matchOf(html, />\s*(User reports indicate[^<]+)</);
  return line?.replace(/\s+/g, " ").trim() ?? null;
}

/** Last point of the embedded report-count series, when present. */
function latestReportsOf(html: string): number | null {
  const series = html.match(/values\s*:\s*\[([^\]]*)\]/);
  if (!series) return null;
  const counts = [...series[1]!.matchAll(/['"]?y['"]?\s*:\s*(\d+)/g)].map((m) =>
    Number(m[1]),
  );
  return counts.length > 0 ? counts[counts.length - 1]! : null;
}
