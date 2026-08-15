import { describe, expect, it } from "vitest";
import {
  authorizationRequestSchema,
  identityClaimsSchema,
  identityProviderCoreSchema,
} from "./schema.js";

describe("identity_provider core schemas", () => {
  it("accepts a discovered provider", () => {
    const core = identityProviderCoreSchema.parse({
      issuer: "https://accounts.google.com",
      displayName: "Google",
      authorizationEndpoint: "https://accounts.google.com/o/oauth2/v2/auth",
      tokenEndpoint: "https://oauth2.googleapis.com/token",
      jwksUri: "https://www.googleapis.com/oauth2/v3/certs",
      userinfoEndpoint: null,
      endSessionEndpoint: null,
      scopes: ["openid", "email", "profile"],
      logoUrl: null,
    });
    expect(core.scopes).toContain("openid");
  });

  it("requires at least one scope — an empty scope list is a broken login", () => {
    expect(() =>
      identityProviderCoreSchema.parse({
        issuer: "https://idp.example.com",
        displayName: "IdP",
        authorizationEndpoint: "https://idp.example.com/authorize",
        tokenEndpoint: "https://idp.example.com/token",
        jwksUri: "https://idp.example.com/jwks",
        userinfoEndpoint: null,
        endSessionEndpoint: null,
        scopes: [],
        logoUrl: null,
      }),
    ).toThrow();
  });

  it("defaults the optional authorization hints to null", () => {
    const request = authorizationRequestSchema.parse({
      redirectUri: "https://trusplex.test/cb",
      state: "s",
      nonce: "n",
      codeChallenge: "c",
    });
    expect(request.loginHint).toBeNull();
    expect(request.prompt).toBeNull();
  });

  it("keeps unverified email honest", () => {
    const claims = identityClaimsSchema.parse({
      subject: "sub-1",
      email: "a@example.com",
      emailVerified: false,
      name: null,
      pictureUrl: null,
    });
    expect(claims.emailVerified).toBe(false);
  });
});
