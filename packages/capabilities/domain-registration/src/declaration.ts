export const DOMAIN_REGISTRATION_FEATURES = {
  domainList: "domain.list",
  domainGet: "domain.get",
  availabilityCheck: "availability.check",
  register: "domain.register",
  autoRenew: "domain.auto_renew",
} as const;

export type DomainRegistrationFeature =
  (typeof DOMAIN_REGISTRATION_FEATURES)[keyof typeof DOMAIN_REGISTRATION_FEATURES];

export const DOMAIN_REGISTRATION_VERB_FEATURES: Readonly<
  Record<string, DomainRegistrationFeature>
> = {
  listDomains: DOMAIN_REGISTRATION_FEATURES.domainList,
  getDomain: DOMAIN_REGISTRATION_FEATURES.domainGet,
  checkAvailability: DOMAIN_REGISTRATION_FEATURES.availabilityCheck,
  register: DOMAIN_REGISTRATION_FEATURES.register,
  setAutoRenew: DOMAIN_REGISTRATION_FEATURES.autoRenew,
};
