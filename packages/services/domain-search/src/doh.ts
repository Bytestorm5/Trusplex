/**
 * DNS-over-HTTPS presence probing. A delegated NS or a resolving A/AAAA is
 * strong evidence something already lives at a name — cheap, key-free, and
 * a useful heuristic alongside the authoritative RDAP answer.
 */

import type { FetchLike } from "@trusplex/kernel";
import type { WebPresenceSignal } from "@trusplex/capability-domain-search";

export const DEFAULT_DOH_ENDPOINT = "https://cloudflare-dns.com/dns-query";

interface DohAnswer {
  Status: number;
  Answer?: Array<{ name: string; type: number; data: string; TTL?: number }>;
}

export interface PresenceAnswer {
  signal: WebPresenceSignal;
  raw: unknown;
}

export class DohProber {
  private readonly fetchImpl: FetchLike;
  private readonly endpoint: string;

  constructor(fetchImpl: FetchLike, endpoint = DEFAULT_DOH_ENDPOINT) {
    this.fetchImpl = fetchImpl;
    this.endpoint = endpoint;
  }

  async query(name: string, type: string): Promise<DohAnswer | null> {
    const url = `${this.endpoint}?name=${encodeURIComponent(name)}&type=${type}`;
    try {
      const response = await this.fetchImpl(url, {
        headers: { accept: "application/dns-json" },
      });
      if (!response.ok) return null;
      return (await response.json()) as DohAnswer;
    } catch {
      return null;
    }
  }

  async presence(domain: string): Promise<PresenceAnswer> {
    const name = domain.toLowerCase();
    const [ns, a] = await Promise.all([
      this.query(name, "NS"),
      this.query(name, "A"),
    ]);

    if (ns === null && a === null) {
      return {
        signal: { domain: name, hasPresence: null, observations: ["DoH resolvers unreachable"] },
        raw: { ns, a },
      };
    }

    const observations: string[] = [];
    const nsAnswers = ns?.Answer?.filter((ans) => ans.type === 2) ?? [];
    const aAnswers = a?.Answer?.filter((ans) => ans.type === 1) ?? [];
    if (nsAnswers.length > 0) {
      observations.push(
        `NS delegation exists (${nsAnswers.map((x) => x.data).join(", ")})`,
      );
    }
    if (aAnswers.length > 0) {
      observations.push(
        `resolves to ${aAnswers.map((x) => x.data).join(", ")}`,
      );
    }
    if (observations.length === 0) {
      observations.push("no NS delegation, no A records");
    }

    return {
      signal: {
        domain: name,
        hasPresence: nsAnswers.length > 0 || aAnswers.length > 0,
        observations,
      },
      raw: { ns, a },
    };
  }
}
