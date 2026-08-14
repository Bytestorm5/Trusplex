export {
  searchQuerySchema,
  nameCandidateSchema,
  availabilitySignalSchema,
  webPresenceSignalSchema,
  trademarkSignalSchema,
  type SearchQuery,
  type NameCandidate,
  type AvailabilitySignal,
  type WebPresenceSignal,
  type TrademarkSignal,
} from "./schema.js";

export {
  DOMAIN_SEARCH,
  DOMAIN_SEARCH_RESOURCE,
  type DomainSearchCapability,
} from "./operations.js";

export {
  DOMAIN_SEARCH_FEATURES,
  type DomainSearchFeature,
} from "./declaration.js";
