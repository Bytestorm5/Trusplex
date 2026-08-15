/**
 * The identity_provider conformance suite (spec §6). Every implementation
 * runs it against recorded fixtures: a login flow that silently stops
 * verifying nonces is exactly the kind of drift a named failing test is
 * for.
 */

import { describe, expect, it } from "vitest";
import {
  AuthError,
  type ConnectorInstance,
  parseUrn,
} from "@trusplex/kernel";
import {
  IDENTITY_PROVIDER,
  type IdentityProviderCapability,
} from "../operations.js";
import { IDENTITY_PROVIDER_FEATURES } from "../declaration.js";
import { identityProviderCoreSchema } from "../schema.js";

export interface IdentityProviderConformanceContext {
  readonly instance: ConnectorInstance;
  /** The issuer the fixture provider is configured with. */
  readonly issuer: string;
  /** An authorization code the fixture will exchange successfully. */
  readonly code: string;
  /** The subject that code resolves to. */
  readonly subject: string;
  /** The nonce baked into the fixture's id_token. */
  readonly nonce: string;
  /** A code the fixture refuses. */
  readonly badCode: string;
}

export interface IdentityProviderConformanceHarness {
  make(): Promise<IdentityProviderConformanceContext>;
}

const idpOf = (instance: ConnectorInstance): IdentityProviderCapability => {
  const impl = instance.capability(IDENTITY_PROVIDER);
  expect(
    impl,
    "connector claims identity_provider but capability(identity_provider) returned null",
  ).not.toBeNull();
  return impl as IdentityProviderCapability;
};

const REDIRECT = "https://trusplex.test/api/auth/oidc/acct_1/callback";

export function runIdentityProviderConformance(
  name: string,
  harness: IdentityProviderConformanceHarness,
): void {
  describe(`identity_provider conformance — ${name}`, () => {
    it("declares the capability with recognised features", async () => {
      const { instance } = await harness.make();
      const declaration = await instance.declare(IDENTITY_PROVIDER);
      expect(declaration.capability).toBe(IDENTITY_PROVIDER);
      const known = new Set<string>(Object.values(IDENTITY_PROVIDER_FEATURES));
      for (const feature of declaration.supports) {
        expect(known, `undeclared feature name: ${feature}`).toContain(feature);
      }
      expect(declaration.supports).toContain(
        IDENTITY_PROVIDER_FEATURES.authorizationCode,
      );
    });

    it("describes the provider as a well-formed envelope", async () => {
      const { instance, issuer } = await harness.make();
      const idp = idpOf(instance);
      const described = await idp.describe();
      identityProviderCoreSchema.parse(described.core);
      expect(described.core.issuer).toBe(issuer);
      expect(described.raw, "raw is never optional (spec §5)").toBeDefined();
      expect(described.meta.accountId).toBe(instance.accountId);
      const parsed = parseUrn(described.urn);
      expect(parsed.accountId).toBe(instance.accountId);
      expect(parsed.capability).toBe(IDENTITY_PROVIDER);
    });

    it("builds an authorization URL carrying state, nonce and an S256 challenge", async () => {
      const { instance } = await harness.make();
      const idp = idpOf(instance);
      const url = new URL(
        await idp.authorizationUrl({
          redirectUri: REDIRECT,
          state: "state-123",
          nonce: "nonce-123",
          codeChallenge: "challenge-123",
        }),
      );
      expect(url.searchParams.get("response_type")).toBe("code");
      expect(url.searchParams.get("redirect_uri")).toBe(REDIRECT);
      expect(url.searchParams.get("state")).toBe("state-123");
      expect(url.searchParams.get("nonce")).toBe("nonce-123");
      expect(url.searchParams.get("code_challenge")).toBe("challenge-123");
      expect(url.searchParams.get("code_challenge_method")).toBe("S256");
      expect(url.searchParams.get("client_id")).toBeTruthy();
      expect(url.searchParams.get("scope")).toContain("openid");
    });

    it("exchanges a code for verified claims", async () => {
      const { instance, code, subject, nonce } = await harness.make();
      const idp = idpOf(instance);
      const claims = await idp.exchange({
        code,
        redirectUri: REDIRECT,
        codeVerifier: "verifier-123",
        nonce,
      });
      expect(claims.subject).toBe(subject);
      expect(claims.raw).toBeDefined();
      expect(typeof claims.emailVerified).toBe("boolean");
    });

    it("refuses an id_token whose nonce does not match the pending login", async () => {
      const { instance, code } = await harness.make();
      const idp = idpOf(instance);
      await expect(
        idp.exchange({
          code,
          redirectUri: REDIRECT,
          codeVerifier: "verifier-123",
          nonce: "not-the-nonce",
        }),
      ).rejects.toBeInstanceOf(AuthError);
    });

    it("maps a refused code to AuthError — never a vendor error string", async () => {
      const { instance, badCode, nonce } = await harness.make();
      const idp = idpOf(instance);
      await expect(
        idp.exchange({
          code: badCode,
          redirectUri: REDIRECT,
          codeVerifier: "verifier-123",
          nonce,
        }),
      ).rejects.toBeInstanceOf(AuthError);
    });
  });
}
