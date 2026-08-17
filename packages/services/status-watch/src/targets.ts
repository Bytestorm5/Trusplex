/**
 * Watch targets. A service id names its source so one watcher can serve
 * several kinds of public status data:
 *
 *   statuspage:https://status.example.com   — an Atlassian Statuspage
 *   downdetector:example                    — a Downdetector company page
 *
 * The id is source-side vocabulary (spec §7.3): above the connector layer
 * it only ever travels inside a URN or as an opaque string handed back to
 * `currentStatus`.
 */

import { ValidationError } from "@trusplex/kernel";

export type WatchTarget =
  | { kind: "statuspage"; base: string }
  | { kind: "downdetector"; slug: string };

const SLUG = /^[a-z0-9][a-z0-9-]*$/i;

export function serviceIdOf(target: WatchTarget): string {
  return target.kind === "statuspage"
    ? `statuspage:${target.base}`
    : `downdetector:${target.slug}`;
}

export function parseServiceId(service: string): WatchTarget {
  if (service.startsWith("statuspage:")) {
    const base = normaliseStatuspageBase(service.slice("statuspage:".length));
    if (base) return { kind: "statuspage", base };
  }
  if (service.startsWith("downdetector:")) {
    const slug = service.slice("downdetector:".length).toLowerCase();
    if (SLUG.test(slug)) return { kind: "downdetector", slug };
  }
  throw new ValidationError(
    `Not a watchable service id: ${JSON.stringify(service)} — expected statuspage:<url> or downdetector:<slug>`,
  );
}

/**
 * A status page base is an http(s) URL, kept up to its path (some pages
 * live under one), with the JSON API suffix and trailing slashes stripped
 * so the same page always yields the same id.
 */
export function normaliseStatuspageBase(value: string): string | null {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const path = url.pathname
    .replace(/\/api\/v2\/(summary|status)\.json$/, "")
    .replace(/\/+$/, "");
  return `${url.origin}${path}`;
}

/**
 * What a free-form term COULD name, before probing. A URL is a status page
 * — unless it is a Downdetector company page, which names its slug; a bare
 * word is a Downdetector slug. Search then keeps only what answers.
 */
export function candidateTargetsOf(
  term: string,
  downdetectorHost: string,
): WatchTarget[] {
  const trimmed = term.trim();
  if (trimmed === "") return [];

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      const match = url.pathname.match(/^\/status\/([a-z0-9-]+)\/?$/i);
      if (url.host === downdetectorHost && match) {
        return [{ kind: "downdetector", slug: match[1]!.toLowerCase() }];
      }
    } catch {
      return [];
    }
    const base = normaliseStatuspageBase(trimmed);
    return base ? [{ kind: "statuspage", base }] : [];
  }

  return SLUG.test(trimmed)
    ? [{ kind: "downdetector", slug: trimmed.toLowerCase() }]
    : [];
}
