/**
 * Propagation checking over DNS-over-HTTPS. After a write is accepted by
 * the provider, the change is `propagating` until public resolvers agree
 * with the expected state (or the check times out). Polling multiple
 * resolvers keeps a single stale cache from lying to us.
 */

import type { FetchLike } from "@trusplex/kernel";

export const DEFAULT_RESOLVERS = [
  "https://cloudflare-dns.com/dns-query",
  "https://dns.google/resolve",
];

export interface ExpectedState {
  name: string;
  type: string;
  /** Expected content; null means the record should NOT exist (delete). */
  content: string | null;
}

interface DohAnswer {
  Status: number;
  Answer?: Array<{ name: string; type: number; data: string }>;
}

/** Normalise record data for comparison across resolvers/providers. */
export function normalise(type: string, value: string): string {
  let out = value.trim().toLowerCase();
  if (type === "TXT") {
    // Resolvers quote TXT data; providers usually do not.
    out = out.replace(/^"|"$/g, "").replace(/"\s+"/g, "");
  }
  if (type === "CNAME" || type === "NS" || type === "MX") {
    out = out.replace(/\.$/, "");
    // MX answers arrive as "10 mail.example.com." — compare the exchange.
    if (type === "MX") out = out.split(/\s+/).pop() ?? out;
  }
  return out;
}

export class PropagationChecker {
  private readonly fetchImpl: FetchLike;
  private readonly resolvers: string[];

  constructor(fetchImpl: FetchLike, resolvers: string[] = DEFAULT_RESOLVERS) {
    this.fetchImpl = fetchImpl;
    this.resolvers = resolvers;
  }

  /**
   * true = every reachable resolver agrees with the expected state;
   * false = at least one still disagrees (or none were reachable).
   */
  async check(expected: ExpectedState): Promise<{
    propagated: boolean;
    observations: string[];
  }> {
    const observations: string[] = [];
    let reachable = 0;
    let agreeing = 0;

    for (const resolver of this.resolvers) {
      const answer = await this.query(resolver, expected.name, expected.type);
      if (answer === null) {
        observations.push(`${resolver}: unreachable`);
        continue;
      }
      reachable += 1;
      const values = (answer.Answer ?? [])
        .filter((a) => a.name.replace(/\.$/, "").toLowerCase() === expected.name.toLowerCase())
        .map((a) => normalise(expected.type, a.data));

      if (expected.content === null) {
        if (values.length === 0) {
          agreeing += 1;
          observations.push(`${resolver}: gone`);
        } else {
          observations.push(`${resolver}: still answers ${values.join(", ")}`);
        }
      } else {
        const want = normalise(expected.type, expected.content);
        if (values.includes(want)) {
          agreeing += 1;
          observations.push(`${resolver}: sees ${want}`);
        } else {
          observations.push(
            `${resolver}: sees [${values.join(", ") || "nothing"}], wants ${want}`,
          );
        }
      }
    }

    return { propagated: reachable > 0 && agreeing === reachable, observations };
  }

  private async query(
    resolver: string,
    name: string,
    type: string,
  ): Promise<DohAnswer | null> {
    try {
      const response = await this.fetchImpl(
        `${resolver}?name=${encodeURIComponent(name)}&type=${type}`,
        { headers: { accept: "application/dns-json" } },
      );
      if (!response.ok) return null;
      return (await response.json()) as DohAnswer;
    } catch {
      return null;
    }
  }
}
