/**
 * Manifest validation (spec §10) across every preset, plus the issuer
 * derivation each one exists for.
 */

import { describe, expect, it } from "vitest";
import { IDENTITY_PROVIDER } from "@trusplex/capability-identity-provider";
import { asCapability } from "@trusplex/kernel";
import identityProviderConnectors, { PRESETS, presetById } from "../src/index.js";

describe("identity provider manifests", () => {
  it("every preset is a Connection with a client id and secret", () => {
    for (const connector of identityProviderConnectors) {
      expect(connector.id).toBe(connector.manifest.id);
      expect(connector.manifest.capabilities).toEqual([IDENTITY_PROVIDER]);
      expect(connector.manifest.credentialKinds).toEqual(["key_pair"]);
      expect(connector.manifest.credentialLabels?.keyId).toBe("Client ID");
      for (const capability of connector.manifest.capabilities) {
        expect(asCapability(capability)).toBe(capability);
      }
    }
  });

  it("offers a Custom option bound to no vendor", () => {
    const custom = presetById("oidc");
    expect(custom.displayName).toMatch(/custom/i);
    expect(
      custom.configFields.some((field) => field.key === "issuer" && field.required),
    ).toBe(true);
  });

  it("every preset takes a logo image URL for the sign-in button", () => {
    for (const preset of PRESETS) {
      expect(preset.configFields.map((field) => field.key)).toContain("logoUrl");
    }
  });

  it("derives each vendor's issuer from its own configuration", () => {
    expect(presetById("google").issuerFrom({})).toBe("https://accounts.google.com");
    expect(presetById("microsoft-entra").issuerFrom({ tenant: "contoso" })).toBe(
      "https://login.microsoftonline.com/contoso/v2.0",
    );
    expect(presetById("okta").issuerFrom({ domain: "acme.okta.com" })).toBe(
      "https://acme.okta.com",
    );
    expect(
      presetById("okta").issuerFrom({
        domain: "https://acme.okta.com/",
        authorizationServerId: "default",
      }),
    ).toBe("https://acme.okta.com/oauth2/default");
    expect(presetById("auth0").issuerFrom({ domain: "acme.eu.auth0.com" })).toBe(
      "https://acme.eu.auth0.com/",
    );
    expect(
      presetById("keycloak").issuerFrom({
        baseUrl: "https://sso.example.com",
        realm: "acme",
      }),
    ).toBe("https://sso.example.com/realms/acme");
    expect(
      presetById("authentik").issuerFrom({
        baseUrl: "https://auth.example.com",
        applicationSlug: "trusplex",
      }),
    ).toBe("https://auth.example.com/application/o/trusplex/");
  });

  it("says which field is missing instead of building a broken issuer", () => {
    expect(() => presetById("keycloak").issuerFrom({ realm: "acme" })).toThrow(
      /Keycloak base URL is required/,
    );
    expect(() => presetById("oidc").issuerFrom(undefined)).toThrow(
      /Issuer URL is required/,
    );
  });
});
