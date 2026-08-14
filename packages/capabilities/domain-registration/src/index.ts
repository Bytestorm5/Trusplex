export {
  registeredDomainCoreSchema,
  domainAvailabilityCoreSchema,
  registrationRequestSchema,
  type RegisteredDomainCore,
  type DomainAvailabilityCore,
  type RegistrationRequest,
} from "./schema.js";

export {
  DOMAIN_REGISTRATION,
  DOMAIN_REGISTRATION_RESOURCE,
  type DomainRegistrationCapability,
} from "./operations.js";

export {
  DOMAIN_REGISTRATION_FEATURES,
  DOMAIN_REGISTRATION_VERB_FEATURES,
  type DomainRegistrationFeature,
} from "./declaration.js";
