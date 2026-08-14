/**
 * Registry-level availability via RDAP — the direct ICANN lookup path.
 * Bootstrap comes from IANA's registry (data.iana.org/rdap/dns.json),
 * cached on the instance; each TLD's RDAP base URL then answers
 * `/domain/{name}`: HTTP 404 is the authoritative "not registered".
 */

import type { FetchLike } from "@trusplex/kernel";
import type { AvailabilitySignal } from "@trusplex/capability-domain-search";

export const IANA_RDAP_BOOTSTRAP_URL = "https://data.iana.org/rdap/dns.json";

interface RdapBootstrap {
  services: Array<[string[], string[]]>;
}

interface RdapDomainResponse {
  events?: Array<{ eventAction?: string; eventDate?: string }>;
  [key: string]: unknown;
}

export interface RdapAnswer {
  signal: AvailabilitySignal;
  raw: unknown;
}

export class RdapResolver {
  private readonly fetchImpl: FetchLike;
  private readonly bootstrapUrl: string;
  private bootstrap: Map<string, string[]> | null = null;

  constructor(fetchImpl: FetchLike, bootstrapUrl = IANA_RDAP_BOOTSTRAP_URL) {
    this.fetchImpl = fetchImpl;
    this.bootstrapUrl = bootstrapUrl;
  }

  async availability(domain: string): Promise<RdapAnswer> {
    const name = domain.toLowerCase();
    const tld = name.slice(name.lastIndexOf(".") + 1);
    const servers = await this.serversFor(tld);
    if (servers.length === 0) {
      return {
        signal: {
          domain: name,
          verdict: "unknown",
          confidence: "heuristic",
          detail: `no RDAP service registered for .${tld} in the IANA bootstrap`,
          expiresAt: null,
        },
        raw: { tld, servers: [] },
      };
    }

    const base = servers[0]!.endsWith("/") ? servers[0]! : `${servers[0]!}/`;
    let response: Response;
    try {
      response = await this.fetchImpl(`${base}domain/${name}`, {
        headers: { accept: "application/rdap+json" },
      });
    } catch (cause) {
      return {
        signal: {
          domain: name,
          verdict: "unknown",
          confidence: "heuristic",
          detail: `RDAP server unreachable: ${String(cause)}`,
          expiresAt: null,
        },
        raw: { server: base, error: String(cause) },
      };
    }

    if (response.status === 404) {
      return {
        signal: {
          domain: name,
          verdict: "available",
          confidence: "authoritative",
          detail: `registry RDAP at ${base} has no registration`,
          expiresAt: null,
        },
        raw: { server: base, status: 404 },
      };
    }

    if (response.ok) {
      const body = (await response
        .json()
        .catch(() => ({}))) as RdapDomainResponse;
      const expiration = body.events?.find(
        (event) => event.eventAction === "expiration",
      )?.eventDate;
      return {
        signal: {
          domain: name,
          verdict: "registered",
          confidence: "authoritative",
          detail: `registered per registry RDAP at ${base}`,
          expiresAt: expiration ?? null,
        },
        raw: body,
      };
    }

    return {
      signal: {
        domain: name,
        verdict: "unknown",
        confidence: "heuristic",
        detail: `RDAP at ${base} answered HTTP ${response.status}`,
        expiresAt: null,
      },
      raw: { server: base, status: response.status },
    };
  }

  private async serversFor(tld: string): Promise<string[]> {
    if (!this.bootstrap) {
      const response = await this.fetchImpl(this.bootstrapUrl, {
        headers: { accept: "application/json" },
      });
      const body = (await response.json()) as RdapBootstrap;
      const map = new Map<string, string[]>();
      for (const [tlds, urls] of body.services) {
        for (const entry of tlds) {
          map.set(entry.toLowerCase(), urls);
        }
      }
      this.bootstrap = map;
    }
    return this.bootstrap.get(tld) ?? [];
  }
}
