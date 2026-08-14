/**
 * Trademark screening. The honest version: without a configured registry
 * data source there is no free, keyless trademark API worth trusting, so
 * the signal is `unchecked` with deep links a human can follow — never a
 * fabricated `clear`. A deployment can point `config.trademarkApiUrl` at a
 * service that answers `GET ?term=` with `{ registries: [...] }` to make
 * this real (the engine passes per-account config through untouched).
 */

import type { FetchLike } from "@trusplex/kernel";
import type { TrademarkSignal } from "@trusplex/capability-domain-search";

export interface TrademarkAnswer {
  signal: TrademarkSignal;
  raw: unknown;
}

const REVIEW_LINKS = (term: string) => [
  {
    registry: "USPTO (US)",
    hits: null,
    url: `https://tmsearch.uspto.gov/search/search-information?query=${encodeURIComponent(term)}`,
  },
  {
    registry: "EUIPO (EU)",
    hits: null,
    url: `https://euipo.europa.eu/eSearch/#basic/1+1+1+1/100+100+100+100/${encodeURIComponent(term)}`,
  },
  {
    registry: "WIPO Global Brand DB",
    hits: null,
    url: `https://branddb.wipo.int/en/similarname?q=${encodeURIComponent(term)}`,
  },
];

interface ConfiguredApiResponse {
  registries?: Array<{ registry: string; hits: number | null; url: string | null }>;
  note?: string;
}

export class TrademarkScreen {
  private readonly fetchImpl: FetchLike;
  private readonly apiUrl: string | undefined;

  constructor(fetchImpl: FetchLike, apiUrl?: string) {
    this.fetchImpl = fetchImpl;
    this.apiUrl = apiUrl;
  }

  async screen(term: string): Promise<TrademarkAnswer> {
    if (!this.apiUrl) {
      return {
        signal: {
          term,
          status: "unchecked",
          registries: REVIEW_LINKS(term),
          note: "No trademark data source configured — review the linked registers manually. Set config.trademarkApiUrl to automate.",
        },
        raw: { configured: false },
      };
    }

    try {
      const response = await this.fetchImpl(
        `${this.apiUrl}?term=${encodeURIComponent(term)}`,
        { headers: { accept: "application/json" } },
      );
      if (!response.ok) {
        return {
          signal: {
            term,
            status: "unchecked",
            registries: REVIEW_LINKS(term),
            note: `trademark source answered HTTP ${response.status}`,
          },
          raw: { configured: true, status: response.status },
        };
      }
      const body = (await response.json()) as ConfiguredApiResponse;
      const registries = body.registries ?? [];
      const totalHits = registries.reduce(
        (sum, entry) => sum + (entry.hits ?? 0),
        0,
      );
      return {
        signal: {
          term,
          status: totalHits > 0 ? "hits" : "clear",
          registries: registries.length > 0 ? registries : REVIEW_LINKS(term),
          note: body.note ?? null,
        },
        raw: body,
      };
    } catch (cause) {
      return {
        signal: {
          term,
          status: "unchecked",
          registries: REVIEW_LINKS(term),
          note: `trademark source unreachable: ${String(cause)}`,
        },
        raw: { configured: true, error: String(cause) },
      };
    }
  }
}
