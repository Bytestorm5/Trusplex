/**
 * Candidate generation: pure, deterministic, no network. Exact matches
 * come first (the user's TLD order is respected), then variants.
 */

import type { NameCandidate, SearchQuery } from "@trusplex/capability-domain-search";

const DEFAULT_TLDS = ["com", "net", "org", "io", "dev", "app", "co"] as const;

const VARIANT_SHAPES: ReadonlyArray<(base: string) => string> = [
  (base) => `get${base}`,
  (base) => `try${base}`,
  (base) => `use${base}`,
  (base) => `${base}app`,
  (base) => `${base}hq`,
  (base) => `${base}labs`,
];

export function generateCandidates(query: SearchQuery): NameCandidate[] {
  const tlds = query.tlds.length > 0 ? query.tlds : [...DEFAULT_TLDS];
  const candidates: NameCandidate[] = [];
  const seen = new Set<string>();

  const push = (label: string, tld: string, source: NameCandidate["source"]) => {
    const domain = `${label}.${tld}`;
    if (seen.has(domain) || candidates.length >= query.limit) return;
    seen.add(domain);
    candidates.push({ domain, label, tld, source });
  };

  for (const tld of tlds) {
    push(query.base, tld, "exact");
  }
  if (query.variants) {
    for (const shape of VARIANT_SHAPES) {
      const label = shape(query.base);
      if (label.length > 63) continue;
      for (const tld of tlds) {
        push(label, tld, "variant");
      }
    }
  }
  return candidates;
}
