/**
 * Vendor ↔ core mapping for the EUIPO screen. The Trademark Search API
 * takes RSQL (FIQL) over the register's fields; the query built here is
 * deliberately small — a wildcard phrase over the verbal element, a
 * live-or-pending status set, optional Nice classes — because every extra
 * clause is another field to break under us. Recorded fixtures pin this
 * exact shape.
 */

export const SEARCH_PATH = "/trademark-search/trademarks";

/**
 * The API's documented minimum page size is 10 — which is exactly how many
 * matched marks a screen wants to carry for human review anyway.
 */
export const PAGE_SIZE = 10;

/**
 * Register statuses that can collide with a new name: everything filed,
 * pending, or registered. Cancelled, refused, withdrawn, expired and
 * surrendered marks answer nothing about availability, so they are not
 * hits (capability schema: hits = live or pending marks matched).
 */
export const LIVE_OR_PENDING_STATUSES = [
  "RECEIVED",
  "UNDER_EXAMINATION",
  "APPLICATION_PUBLISHED",
  "OPPOSITION_PENDING",
  "REGISTRATION_PENDING",
  "REGISTERED",
  "APPEALED",
] as const;

/** A matched mark, in the register's own vocabulary. */
export interface EuipoMark {
  applicationNumber: string;
  verbalElement: string;
  status: string;
}

export interface TrademarkSearchResponse {
  trademarks?: Array<{
    applicationNumber?: string;
    status?: string;
    wordMarkSpecification?: { verbalElement?: string };
    niceClasses?: number[];
  }>;
  totalElements?: number;
}

/** The RSQL screen query: phrase, live statuses, optional Nice classes. */
export function rsqlQuery(term: string, niceClasses: readonly number[]): string {
  const clauses = [
    `wordMarkSpecification.verbalElement=="*${escapeRsql(term)}*"`,
    `status=in=(${LIVE_OR_PENDING_STATUSES.join(",")})`,
  ];
  if (niceClasses.length > 0) {
    clauses.push(`niceClasses=in=(${niceClasses.join(",")})`);
  }
  return clauses.join(" and ");
}

/**
 * The register could answer with a shape we cannot read — that is "the
 * register could not answer", never a fabricated count, so null it is.
 */
export function totalOf(response: TrademarkSearchResponse): number | null {
  return typeof response.totalElements === "number"
    ? response.totalElements
    : null;
}

export function topMarks(response: TrademarkSearchResponse): EuipoMark[] {
  return (response.trademarks ?? []).map((trademark) => ({
    applicationNumber: trademark.applicationNumber ?? "",
    verbalElement: trademark.wordMarkSpecification?.verbalElement ?? "",
    status: trademark.status ?? "",
  }));
}

/**
 * Deep link into eSearch — the register's own review UI — for a human to
 * look at the matches. eSearch lives on the vendor's web host, not the API
 * gateway, so the address is fixed rather than derived from `apiBaseUrl`.
 */
export function reviewUrl(term: string): string {
  return `https://euipo.europa.eu/eSearch/#basic/1+1+1+1/${encodeURIComponent(term)}`;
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

/** Escape a term for use inside a double-quoted RSQL value. */
function escapeRsql(term: string): string {
  return term.replace(/([\\"])/g, "\\$1");
}
