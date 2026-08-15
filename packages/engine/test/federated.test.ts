/**
 * Identity providers are Connections (ADR-0010). Two things must hold:
 * the login flow works through the connector, and deployments that
 * predate the rule keep their providers AND their federated users.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import identityProviderConnectors from "@trusplex/connector-oidc";
import { IDENTITY_PROVIDER } from "@trusplex/capability-identity-provider";
import { createEngine } from "../src/index.js";
import { CredentialVault } from "../src/credentials.js";
import { JsonStore } from "../src/store/json-store.js";
import { makeEngine, quietLogger, tempDir } from "./support.js";
import { FakeIdpHost } from "./fake-idp-host.js";

const ISSUER = "https://idp.example.com";

async function engineWithProvider() {
  const host = new FakeIdpHost(ISSUER);
  const { engine } = await makeEngine({
    fetch: host.fetch,
    connectors: [...identityProviderConnectors],
  });
  const admin = engine.auth.users.byUsername("admin")!;
  const auth = { kind: "user", userId: admin.id } as const;
  const { account } = await engine.accounts.add({
    connectorId: identityProviderConnectors.find((c) => c.id === "oidc")!.id,
    label: "Acme SSO",
    credentials: { kind: "key_pair", keyId: "client-1", secret: "s3cret" },
    config: {
      issuer: ISSUER,
      logoUrl: "https://cdn.example.com/acme.svg",
    },
  });
  return { engine, auth, account, host };
}

describe("identity providers as Connections", () => {
  it("serves the login page from the connection, with its logo and no network call", async () => {
    const { engine, account } = await engineWithProvider();
    const providers = engine.auth.federated.listPublic();
    expect(providers).toHaveLength(1);
    expect(providers[0]).toMatchObject({
      id: account.id,
      name: "Acme SSO",
      logoUrl: "https://cdn.example.com/acme.svg",
      // identify() returns the issuer, so the fingerprint IS the issuer.
      issuer: ISSUER,
    });
    expect(account.enabledCapabilities).toContain(IDENTITY_PROVIDER);
  });

  it("runs the authorization-code flow and creates a user on first sign-in", async () => {
    const { engine, account, host } = await engineWithProvider();
    const { authorizationUrl, state } = await engine.auth.federated.beginLogin(
      account.id,
      "https://trusplex.test/api/auth/oidc/cb",
    );
    const url = new URL(authorizationUrl);
    expect(url.origin + url.pathname).toBe(`${ISSUER}/authorize`);
    expect(url.searchParams.get("client_id")).toBe("client-1");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    host.nonce = url.searchParams.get("nonce")!;

    const { user } = await engine.auth.completeOidcLogin(state, host.code);
    expect(user.source).toBe(`oidc:${account.id}`);
    expect(user.username).toBe("operator@example.com");

    // The pending login is single-use: a replayed callback gets nothing.
    await expect(
      engine.auth.completeOidcLogin(state, host.code),
    ).rejects.toThrow(/expired or unknown/);
  });

  it("a disabled connection cannot start a login and is off the login page", async () => {
    const { engine, account } = await engineWithProvider();
    await engine.accounts.setStatus(account.id, "disabled");
    expect(engine.auth.federated.listPublic()).toHaveLength(0);
    await expect(
      engine.auth.federated.beginLogin(account.id, "https://trusplex.test/cb"),
    ).rejects.toThrow(/disabled/);
  });

  it("migrates a legacy provider table into a Connection, keeping its users", async () => {
    const dataDir = tempDir();
    const host = new FakeIdpHost(ISSUER);

    // A deployment as it looked before the rule: a bespoke provider table,
    // a vault-held client secret, and a user linked to the provider id.
    const store = new JsonStore(dataDir);
    const masterKey = Buffer.alloc(32, 7);
    const vault = new CredentialVault(store, masterKey);
    const secretRef = await vault.put({ kind: "api_token", token: "legacy-secret" });
    await store.update("oidc_providers", () => ({
      rows: [
        {
          id: "oidc_legacy",
          name: "Legacy SSO",
          issuer: ISSUER,
          clientId: "client-legacy",
          clientSecretRef: secretRef,
          scopes: "openid email",
          enabled: true,
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      ],
    }));
    await store.update("users", () => ({
      rows: [
        {
          id: "user_legacy",
          username: "federated@example.com",
          displayName: "Federated",
          passwordHash: null,
          mustChangePassword: false,
          source: "oidc:oidc_legacy",
          oidcSubject: "sub-legacy",
          active: true,
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      ],
    }));
    writeFileSync(join(dataDir, "master.key"), masterKey.toString("hex"));

    const engine = await createEngine({
      dataDir,
      database: { kind: "json" },
      fetch: host.fetch,
      logger: quietLogger,
      connectors: [...identityProviderConnectors],
    });

    const migrated = engine.accounts.list();
    expect(migrated).toHaveLength(1);
    expect(migrated[0]!.connectorId).toBe("oidc");
    expect(migrated[0]!.label).toBe("Legacy SSO");
    expect(migrated[0]!.config["issuer"]).toBe(ISSUER);
    expect(migrated[0]!.slug).toBe("CustomOIDCProvider1");

    // The credential moved into the connection's own key_pair.
    const credentials = engine.accounts.credentialsOf(migrated[0]!);
    expect(credentials).toEqual({
      kind: "key_pair",
      keyId: "client-legacy",
      secret: "legacy-secret",
    });

    // Federated users still resolve — their source points at the connection.
    const user = engine.auth.users.byUsername("federated@example.com")!;
    expect(user.source).toBe(`oidc:${migrated[0]!.id}`);

    // The legacy table is empty, so a second boot does not re-import.
    expect(JSON.parse(readFileSync(join(dataDir, "oidc_providers.json"), "utf8"))).toEqual([]);
    await engine.close();
  });
});
