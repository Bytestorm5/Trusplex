export const DOMAIN_SEARCH_FEATURES = {
  suggest: "suggest",
  rdapAvailability: "availability.rdap",
  webPresence: "web_presence",
} as const;

export type DomainSearchFeature =
  (typeof DOMAIN_SEARCH_FEATURES)[keyof typeof DOMAIN_SEARCH_FEATURES];
