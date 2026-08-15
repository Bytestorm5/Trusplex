/**
 * Declaration features for identity_provider (spec §6, §8.3). Two
 * connections to the same vendor legitimately declare differently: a
 * confidential client holds a secret, a public one has only PKCE.
 */

export const IDENTITY_PROVIDER_FEATURES = {
  /** `.well-known/openid-configuration` answered. */
  discovery: "discovery",
  authorizationCode: "authorization_code",
  pkce: "pkce",
  /** A client secret is configured (confidential client). */
  confidentialClient: "confidential_client",
  userinfo: "userinfo",
  /** RP-initiated logout is advertised. */
  endSession: "end_session",
} as const;

export type IdentityProviderFeature =
  (typeof IDENTITY_PROVIDER_FEATURES)[keyof typeof IDENTITY_PROVIDER_FEATURES];

export const IDENTITY_PROVIDER_VERB_FEATURES: Readonly<
  Record<string, IdentityProviderFeature>
> = {
  describe: IDENTITY_PROVIDER_FEATURES.discovery,
  authorizationUrl: IDENTITY_PROVIDER_FEATURES.authorizationCode,
  exchange: IDENTITY_PROVIDER_FEATURES.authorizationCode,
};
