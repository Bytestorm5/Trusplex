/**
 * The identity_provider conformance suite, run against a fake issuer that
 * signs real id_tokens. Both the Custom preset and a vendor preset run it:
 * the presets differ only in how the issuer is derived, and that claim is
 * only worth making if it is tested.
 */

import { runIdentityProviderConformance } from "@trusplex/capability-identity-provider/testing";
import identityProviderConnectors from "../src/index.js";
import { createFakeIdp } from "./fake-idp.js";
import { makeCtx } from "./support.js";

const ISSUER = "https://idp.example.com";
const CLIENT_ID = "trusplex-web";
const NONCE = "nonce-fixture";
const CODE = "code-fixture";

const custom = identityProviderConnectors.find((c) => c.id === "oidc")!;
const keycloak = identityProviderConnectors.find((c) => c.id === "keycloak")!;

runIdentityProviderConformance("oidc — custom issuer", {
  make: async () => {
    const idp = await createFakeIdp({
      issuer: ISSUER,
      clientId: CLIENT_ID,
      clientSecret: "s3cret",
      nonce: NONCE,
      code: CODE,
    });
    return {
      instance: custom.create(
        makeCtx({
          accountId: "acct_01idp",
          clientId: CLIENT_ID,
          clientSecret: "s3cret",
          fetch: idp.fetch,
          config: { issuer: ISSUER },
        }),
      ),
      issuer: ISSUER,
      code: CODE,
      subject: "sub-0001",
      nonce: NONCE,
      badCode: "not-the-code",
    };
  },
});

runIdentityProviderConformance("oidc — keycloak preset", {
  make: async () => {
    const issuer = "https://sso.example.com/realms/acme";
    const idp = await createFakeIdp({
      issuer,
      clientId: CLIENT_ID,
      nonce: NONCE,
      code: CODE,
    });
    return {
      instance: keycloak.create(
        makeCtx({
          accountId: "acct_02keycloak",
          clientId: CLIENT_ID,
          fetch: idp.fetch,
          config: { baseUrl: "https://sso.example.com", realm: "acme" },
        }),
      ),
      issuer,
      code: CODE,
      subject: "sub-0001",
      nonce: NONCE,
      badCode: "not-the-code",
    };
  },
});
