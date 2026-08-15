/**
 * Multi-instance isolation (spec §8.1) for identity providers: two
 * connections to two issuers, exercised together, sharing nothing —
 * including their discovery caches, which is the specific module-state bug
 * an OIDC client is prone to.
 */

import { describe, expect, it } from "vitest";
import {
  IDENTITY_PROVIDER,
  type IdentityProviderCapability,
} from "@trusplex/capability-identity-provider";
import { parseUrn } from "@trusplex/kernel";
import identityProviderConnectors from "../src/index.js";
import { createFakeIdp } from "./fake-idp.js";
import { CountingLimiter, makeCtx } from "./support.js";

const custom = identityProviderConnectors.find((c) => c.id === "oidc")!;
const okta = identityProviderConnectors.find((c) => c.id === "okta")!;

describe("multi-instance isolation", () => {
  it("two providers, two issuers, no shared discovery", async () => {
    const first = await createFakeIdp({
      issuer: "https://one.example.com",
      clientId: "client-one",
      nonce: "n1",
      code: "c1",
      subject: "sub-one",
    });
    const second = await createFakeIdp({
      issuer: "https://acme.okta.com",
      clientId: "client-two",
      nonce: "n2",
      code: "c2",
      subject: "sub-two",
    });

    const a = custom.create(
      makeCtx({
        accountId: "acct_01one",
        clientId: "client-one",
        fetch: first.fetch,
        config: { issuer: "https://one.example.com" },
        limiter: new CountingLimiter(),
      }),
    );
    const b = okta.create(
      makeCtx({
        accountId: "acct_02two",
        clientId: "client-two",
        fetch: second.fetch,
        config: { domain: "acme.okta.com" },
      }),
    );

    // The issuer is the vendor-side identity (spec §8.4).
    expect(await a.identify()).toBe("https://one.example.com");
    expect(await b.identify()).toBe("https://acme.okta.com");

    const idpA = a.capability(IDENTITY_PROVIDER) as IdentityProviderCapability;
    const idpB = b.capability(IDENTITY_PROVIDER) as IdentityProviderCapability;

    const [describedA, describedB] = await Promise.all([
      idpA.describe(),
      idpB.describe(),
    ]);
    expect(parseUrn(describedA.urn).accountId).toBe("acct_01one");
    expect(parseUrn(describedB.urn).accountId).toBe("acct_02two");
    expect(describedA.core.authorizationEndpoint).toContain("one.example.com");
    expect(describedB.core.authorizationEndpoint).toContain("acme.okta.com");

    const claimsA = await idpA.exchange({
      code: "c1",
      redirectUri: "https://trusplex.test/cb",
      codeVerifier: "v",
      nonce: "n1",
    });
    expect(claimsA.subject).toBe("sub-one");
    // The other provider's code is meaningless here.
    await expect(
      idpA.exchange({
        code: "c2",
        redirectUri: "https://trusplex.test/cb",
        codeVerifier: "v",
        nonce: "n1",
      }),
    ).rejects.toThrow(/invalid_grant/);

    // Neither instance ever touched the other's issuer.
    expect(first.requests.every((url) => url.includes("one.example.com"))).toBe(true);
    expect(second.requests.every((url) => url.includes("acme.okta.com"))).toBe(true);
  });

  it("carries the PKCE verifier and the client secret to the token endpoint", async () => {
    const idp = await createFakeIdp({
      issuer: "https://one.example.com",
      clientId: "client-one",
      clientSecret: "shh",
      nonce: "n1",
      code: "c1",
    });
    const instance = custom.create(
      makeCtx({
        accountId: "acct_pkce",
        clientId: "client-one",
        clientSecret: "shh",
        fetch: idp.fetch,
        config: { issuer: "https://one.example.com" },
      }),
    );
    const capability = instance.capability(
      IDENTITY_PROVIDER,
    ) as IdentityProviderCapability;
    await capability.exchange({
      code: "c1",
      redirectUri: "https://trusplex.test/cb",
      codeVerifier: "verifier-xyz",
      nonce: "n1",
    });
    const body = idp.tokenRequests[0]!;
    expect(body.get("code_verifier")).toBe("verifier-xyz");
    expect(body.get("client_secret")).toBe("shh");
    expect(body.get("grant_type")).toBe("authorization_code");
  });

  it("omits the client secret entirely for a public client", async () => {
    const idp = await createFakeIdp({
      issuer: "https://one.example.com",
      clientId: "client-one",
      nonce: "n1",
      code: "c1",
    });
    const instance = custom.create(
      makeCtx({
        accountId: "acct_public",
        clientId: "client-one",
        fetch: idp.fetch,
        config: { issuer: "https://one.example.com" },
      }),
    );
    const capability = instance.capability(
      IDENTITY_PROVIDER,
    ) as IdentityProviderCapability;
    await capability.exchange({
      code: "c1",
      redirectUri: "https://trusplex.test/cb",
      codeVerifier: "v",
      nonce: "n1",
    });
    expect(idp.tokenRequests[0]!.has("client_secret")).toBe(false);
  });

  it("refuses a discovery document whose issuer does not match", async () => {
    const idp = await createFakeIdp({
      issuer: "https://one.example.com",
      clientId: "client-one",
      nonce: "n",
      code: "c",
    });
    const instance = custom.create(
      makeCtx({
        accountId: "acct_mismatch",
        clientId: "client-one",
        fetch: idp.fetch,
        // Discovery will answer with `one.example.com`, not this.
        config: { issuer: "https://impostor.example.com" },
      }),
    );
    const capability = instance.capability(
      IDENTITY_PROVIDER,
    ) as IdentityProviderCapability;
    await expect(capability.describe()).rejects.toThrow(/declares issuer/);
  });
});
