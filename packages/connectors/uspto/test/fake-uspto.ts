/**
 * A recorded-fixture USPTO: the keyed gateway probe plus the search
 * system's Elasticsearch surface, keyed by API key so two instances can be
 * exercised together without seeing each other's data. The fake answers
 * exactly the request shape mapping.ts builds — that IS the recorded
 * contract, and a drift in the connector's request breaks these tests
 * before it breaks production.
 */

import type { FetchLike } from "@trusplex/kernel";

export interface FakeMark {
  serialNumber: string;
  wordmark: string;
  status: string;
  alive: boolean;
  /** Zero-padded, the way the register stores them: "009", "042". */
  internationalClasses: string[];
}

export interface FakeDataset {
  marks: FakeMark[];
}

export function mark(
  wordmark: string,
  overrides: Partial<FakeMark> = {},
): FakeMark {
  return {
    serialNumber: String(90_000_000 + hash(wordmark)),
    wordmark,
    status: "REGISTERED",
    alive: true,
    internationalClasses: ["009"],
    ...overrides,
  };
}

export class FakeUspto {
  private readonly datasets = new Map<string, FakeDataset>();
  /** Keys currently answering 429 with a Retry-After. */
  readonly throttledKeys = new Set<string>();
  /** When true, the search system answers 503 — the gateway stays up. */
  searchDown = false;
  /** Every URL requested, for asserting isolation. */
  readonly requests: string[] = [];

  addKey(key: string, dataset: FakeDataset): void {
    this.datasets.set(key, dataset);
  }

  readonly fetch: FetchLike = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input.toString());
    this.requests.push(url.toString());
    const key = new Headers(init?.headers).get("USPTO-API-KEY") ?? "";
    const dataset = this.datasets.get(key);
    if (!dataset) return json({ message: "Invalid API key" }, 401);
    if (this.throttledKeys.has(key)) {
      return new Response(JSON.stringify({ message: "Too many requests" }), {
        status: 429,
        headers: { "retry-after": "7", "content-type": "application/json" },
      });
    }

    // The keyed gateway probe (identify.ts).
    if (url.pathname.startsWith("/ts/cd/casestatus/")) {
      return json({ transactionList: [] });
    }

    // The search system.
    if (url.pathname === "/api-v1-0-0/tmsearch") {
      if (this.searchDown) {
        return json({ message: "search unavailable" }, 503);
      }
      const request = JSON.parse(String(init?.body ?? "{}")) as SearchRequest;
      const term = termOf(request);
      const classes = classesOf(request);
      if (term === null) return json({ message: "unreadable query" }, 400);
      const matches = dataset.marks.filter(
        (candidate) =>
          candidate.alive &&
          candidate.wordmark.toLowerCase().includes(term.toLowerCase()) &&
          (classes === null ||
            candidate.internationalClasses.some((c) => classes.includes(c))),
      );
      return json({
        hits: {
          total: { value: matches.length },
          hits: matches.slice(0, sizeOf(request)).map((m) => ({
            _source: {
              serialNumber: m.serialNumber,
              wordmark: m.wordmark,
              status: m.status,
            },
          })),
        },
      });
    }

    return json({ message: `unhandled ${url.pathname}` }, 404);
  };
}

interface SearchRequest {
  query?: {
    bool?: {
      must?: Array<{ query_string?: { query?: string } }>;
      filter?: Array<{ terms?: { internationalClass?: string[] } }>;
    };
  };
  size?: number;
}

/** Unwraps the quoted phrase mapping.ts builds. */
function termOf(request: SearchRequest): string | null {
  const quoted = request.query?.bool?.must?.[0]?.query_string?.query;
  if (typeof quoted !== "string") return null;
  const match = /^"(.*)"$/s.exec(quoted);
  if (!match) return null;
  return match[1]!.replace(/\\([\\"])/g, "$1");
}

function classesOf(request: SearchRequest): string[] | null {
  for (const clause of request.query?.bool?.filter ?? []) {
    if (clause.terms?.internationalClass) return clause.terms.internationalClass;
  }
  return null;
}

const sizeOf = (request: SearchRequest): number => request.size ?? 10;

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

/** Deterministic ids — recorded fixtures must replay identically. */
function hash(value: string): number {
  let total = 0;
  for (const character of value) {
    total = (total * 31 + character.charCodeAt(0)) % 1_000_000;
  }
  return total;
}
