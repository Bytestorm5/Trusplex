import {
  type Capability,
  type Resource,
  asCapability,
} from "@trusplex/kernel";
import type {
  AvailabilitySignal,
  NameCandidate,
  SearchQuery,
  WebPresenceSignal,
} from "./schema.js";

export const DOMAIN_SEARCH: Capability = asCapability("domain_search");

export const DOMAIN_SEARCH_RESOURCE = {
  availability: "availability",
  webPresence: "web_presence",
} as const;

export interface DomainSearchCapability {
  /** Pure candidate generation — no network, deterministic for a query. */
  suggest(query: SearchQuery): Promise<NameCandidate[]>;
  /** Registry-level availability via RDAP (direct ICANN lookup). */
  checkAvailability(domain: string): Promise<Resource<AvailabilitySignal>>;
  /** Is anything already living at this name (DNS delegation, resolving hosts)? */
  webPresence(domain: string): Promise<Resource<WebPresenceSignal>>;
}
