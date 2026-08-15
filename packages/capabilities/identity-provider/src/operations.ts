/**
 * Verb signatures every identity_provider implementation must satisfy
 * (spec §6).
 *
 * The split is deliberate: the connector owns the protocol (discovery,
 * PKCE, token exchange, signature verification) because that is vendor
 * surface; the engine owns pending-login state, user records, and sessions
 * because those are ours. Neither half can be done well by the other.
 */

import {
  type Capability,
  type Resource,
  asCapability,
} from "@trusplex/kernel";
import type {
  AuthorizationRequest,
  ExchangeRequest,
  IdentityClaims,
  IdentityProviderCore,
} from "./schema.js";

export const IDENTITY_PROVIDER: Capability = asCapability("identity_provider");

export const IDENTITY_PROVIDER_RESOURCE = {
  provider: "provider",
} as const;

export interface IdentityProviderCapability {
  /**
   * Resolve the provider: discovery document plus what the login page
   * needs. Called at add time so a misconfigured issuer fails then rather
   * than at someone's first sign-in.
   */
  describe(): Promise<Resource<IdentityProviderCore>>;
  /** Step 1: where to send the browser. */
  authorizationUrl(request: AuthorizationRequest): Promise<string>;
  /** Step 2: exchange the code and return VERIFIED claims. */
  exchange(request: ExchangeRequest): Promise<IdentityClaims>;
}
