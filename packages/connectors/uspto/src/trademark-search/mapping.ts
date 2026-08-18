/**
 * Vendor ↔ core mapping for the USPTO screen. The search system speaks
 * Elasticsearch: a bool query in, a `hits` envelope out. The request built
 * here is deliberately minimal — a phrase over the wordmark fields, a
 * live-marks filter, optional Nice classes — because every extra clause is
 * another undocumented field to break under us. Recorded fixtures pin this
 * exact shape.
 */

export const SEARCH_PATH = "/api-v1-0-0/tmsearch";

/** How many matched marks ride along on the screen for human review. */
export const TOP_MARKS = 10;

/** A matched mark, in the register's own vocabulary. */
export interface UsptoMark {
  serialNumber: string;
  wordmark: string;
  status: string;
}

export interface TmSearchResponse {
  hits?: {
    /** Elasticsearch 7+ wraps the count; older shapes are a bare number. */
    total?: number | { value?: number };
    hits?: Array<{
      _source?: {
        serialNumber?: string;
        wordmark?: string;
        status?: string;
      };
    }>;
  };
}

export function searchRequest(
  term: string,
  niceClasses: readonly number[],
): unknown {
  return {
    query: {
      bool: {
        must: [
          {
            query_string: {
              query: phrase(term),
              fields: ["wordmark", "pseudoMark"],
              default_operator: "AND",
            },
          },
        ],
        filter: [
          // A screen answers "would this name collide" — dead marks do not
          // collide, so only live or pending marks count as hits.
          { term: { alive: true } },
          ...(niceClasses.length > 0
            ? [{ terms: { internationalClass: niceClasses.map(padClass) } }]
            : []),
        ],
      },
    },
    from: 0,
    size: TOP_MARKS,
  };
}

/**
 * The register could answer with a shape we cannot read — that is "the
 * register could not answer", never a fabricated count, so null it is.
 */
export function totalOf(response: TmSearchResponse): number | null {
  const total = response.hits?.total;
  if (typeof total === "number") return total;
  if (typeof total?.value === "number") return total.value;
  return null;
}

export function topMarks(response: TmSearchResponse): UsptoMark[] {
  return (response.hits?.hits ?? [])
    .map((hit) => hit._source)
    .filter((source): source is NonNullable<typeof source> => source != null)
    .map((source) => ({
      serialNumber: source.serialNumber ?? "",
      wordmark: source.wordmark ?? "",
      status: source.status ?? "",
    }));
}

/** Deep link into the official search UI for a human to review the matches. */
export function reviewUrl(searchBaseUrl: string, term: string): string {
  return `${searchBaseUrl}/search/search-results?query=${encodeURIComponent(term)}`;
}

/**
 * Deterministic provider-side id for a screen: same question, same URN.
 * The term is the register's natural key; classes narrow the question, so
 * they are part of it.
 */
export function screenKey(
  term: string,
  niceClasses: readonly number[],
): string {
  const base = term.trim().toLowerCase();
  return niceClasses.length > 0 ? `${base}#${niceClasses.join(",")}` : base;
}

/** Escape a term into a quoted query_string phrase. */
function phrase(term: string): string {
  return `"${term.replace(/([\\"])/g, "\\$1")}"`;
}

/** USPTO records international classes zero-padded: 9 → "009". */
function padClass(value: number): string {
  return String(value).padStart(3, "0");
}
