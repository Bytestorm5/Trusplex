export {
  identityProviderCoreSchema,
  authorizationRequestSchema,
  exchangeRequestSchema,
  identityClaimsSchema,
  type IdentityProviderCore,
  type AuthorizationRequest,
  type ExchangeRequest,
  type IdentityClaims,
  type IdentityClaimsCore,
} from "./schema.js";

export {
  IDENTITY_PROVIDER,
  IDENTITY_PROVIDER_RESOURCE,
  type IdentityProviderCapability,
} from "./operations.js";

export {
  IDENTITY_PROVIDER_FEATURES,
  IDENTITY_PROVIDER_VERB_FEATURES,
  type IdentityProviderFeature,
} from "./declaration.js";
