import {
  type Capability,
  type Resource,
  asCapability,
} from "@trusplex/kernel";
import type {
  AvailabilitySignal,
  NameCandidate,
  SearchQuery,
  TrademarkSignal,
  WebPresenceSignal,
} from "./schema.js";

export const DOMAIN_SEARCH: Capability = asCapability("domain_search");

export const DOMAIN_SEARCH_RESOURCE = {
  availability: "availability",
  webPresence: "web_presence",
  trademark: "trademark",
} as const;

export interface DomainSearchCapability {
  /** Pure candidate generation — no network, deterministic for a query. */
  suggest(query: SearchQuery): Promise<NameCandidate[]>;
  /** Registry-level availability via RDAP (direct ICANN lookup). */
  checkAvailability(domain: string): Promise<Resource<AvailabilitySignal>>;
  /** Is anything already living at this name (DNS delegation, resolving hosts)? */
  webPresence(domain: string): Promise<Resource<WebPresenceSignal>>;
  /** Trademark registry screening for the base term. */
  trademark(term: string): Promise<Resource<TrademarkSignal>>;
}
