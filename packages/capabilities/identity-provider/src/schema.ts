/**
 * Core schemas for identity_provider (T1 — OIDC is a real standard, and
 * "any compliant issuer works" is the whole point of the capability).
 *
 * What is normalised here is the *federated login* half of authentication:
 * discovery, the authorization-code flow with PKCE, and the claims that
 * come back. User records, sessions, and role grants stay in the engine —
 * they are ours, not the provider's.
 */

import { z } from "zod";

/** What a provider looks like once discovery has answered. */
export const identityProviderCoreSchema = z.object({
  /** Canonical issuer, no trailing slash. Matches the `iss` claim exactly. */
  issuer: z.string().min(1),
  /** What the sign-in button says: "Continue with Okta". */
  displayName: z.string().min(1),
  authorizationEndpoint: z.string().min(1),
  tokenEndpoint: z.string().min(1),
  jwksUri: z.string().min(1),
  /** Null when the provider advertises none. */
  userinfoEndpoint: z.string().nullable(),
  /** RP-initiated logout, when advertised. */
  endSessionEndpoint: z.string().nullable(),
  scopes: z.array(z.string().min(1)).min(1),
  /** Operator-supplied mark for the login page; null falls back to a monogram. */
  logoUrl: z.string().nullable(),
});
export type IdentityProviderCore = z.infer<typeof identityProviderCoreSchema>;

/**
 * The engine mints state, nonce, and the PKCE verifier (they are session
 * state, and session state is ours); the connector turns them into the
 * provider's authorization URL.
 */
export const authorizationRequestSchema = z.object({
  redirectUri: z.string().min(1),
  state: z.string().min(1),
  nonce: z.string().min(1),
  /** S256 challenge — the plain verifier never leaves the engine. */
  codeChallenge: z.string().min(1),
  loginHint: z.string().nullable().default(null),
  prompt: z.string().nullable().default(null),
});
export type AuthorizationRequest = z.input<typeof authorizationRequestSchema>;

export const exchangeRequestSchema = z.object({
  code: z.string().min(1),
  redirectUri: z.string().min(1),
  codeVerifier: z.string().min(1),
  /** Must match the id_token's nonce, or the exchange is rejected. */
  nonce: z.string().min(1),
});
export type ExchangeRequest = z.infer<typeof exchangeRequestSchema>;

/**
 * Verified claims. An implementation returns this ONLY after checking the
 * id_token's signature, issuer, audience, expiry, and nonce — a claim set
 * that reaches the engine is a claim set the engine may trust.
 */
export const identityClaimsSchema = z.object({
  subject: z.string().min(1),
  email: z.string().nullable(),
  emailVerified: z.boolean(),
  name: z.string().nullable(),
  pictureUrl: z.string().nullable(),
});
export type IdentityClaimsCore = z.infer<typeof identityClaimsSchema>;

export interface IdentityClaims extends IdentityClaimsCore {
  /** The verified id_token payload, untouched (spec §5: raw is never optional). */
  readonly raw: unknown;
}
