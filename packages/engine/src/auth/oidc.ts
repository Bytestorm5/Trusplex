/**
 * Arbitrary SSO: an admin can register ANY OIDC-compliant provider (issuer
 * URL + client id/secret) and it appears on the login page. Standard
 * authorization-code flow with PKCE; discovery via
 * `.well-known/openid-configuration`; id_token signatures verified against
 * the provider's JWKS via jose. Client secrets are envelope-encrypted like
 * every other credential.
 */

import { createHash, randomBytes } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";
import {
  AuthError,
  type FetchLike,
  NotFoundError,
  ValidationError,
} from "@trusplex/kernel";
import type { StateStore } from "../store/state-store.js";
import { ulid } from "../store/ulid.js";
import type { CredentialVault } from "../credentials.js";

const PROVIDERS = "oidc_providers";
const PENDING = "oidc_pending";
const PENDING_TTL_MS = 10 * 60 * 1000;

export interface OidcProviderRow {
  id: string;
  name: string;
  issuer: string;
  clientId: string;
  /** Envelope-encrypted client secret (empty string ref for public clients). */
  clientSecretRef: string | null;
  scopes: string;
  enabled: boolean;
  createdAt: string;
}

/** What the login page needs — no secrets. */
export interface OidcProviderPublic {
  id: string;
  name: string;
  issuer: string;
  enabled: boolean;
}

interface PendingAuthRow {
  state: string;
  providerId: string;
  nonce: string;
  codeVerifier: string;
  redirectUri: string;
  expiresAt: string;
}

interface DiscoveryDocument {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
  [key: string]: unknown;
}

export class OidcService {
  private readonly store: StateStore;
  private readonly vault: CredentialVault;
  private readonly fetchImpl: FetchLike;
  private readonly discoveryCache = new Map<string, DiscoveryDocument>();

  constructor(store: StateStore, vault: CredentialVault, fetchImpl: FetchLike) {
    this.store = store;
    this.vault = vault;
    this.fetchImpl = fetchImpl;
  }

  listProviders(): OidcProviderRow[] {
    return this.store.read<OidcProviderRow>(PROVIDERS);
  }

  listPublic(): OidcProviderPublic[] {
    return this.listProviders()
      .filter((p) => p.enabled)
      .map(({ id, name, issuer, enabled }) => ({ id, name, issuer, enabled }));
  }

  async addProvider(input: {
    name: string;
    issuer: string;
    clientId: string;
    clientSecret: string | null;
    scopes?: string;
  }): Promise<OidcProviderRow> {
    const issuer = input.issuer.replace(/\/$/, "");
    if (!issuer.startsWith("https://") && !issuer.startsWith("http://localhost")) {
      throw new ValidationError("Issuer must be an https URL.");
    }
    // Probe discovery now so misconfiguration fails at add time, not login time.
    await this.discover(issuer);

    const clientSecretRef =
      input.clientSecret === null
        ? null
        : await this.vault.put({ kind: "api_token", token: input.clientSecret });

    const row: OidcProviderRow = {
      id: `oidc_${ulid()}`,
      name: input.name,
      issuer,
      clientId: input.clientId,
      clientSecretRef,
      scopes: input.scopes ?? "openid email profile",
      enabled: true,
      createdAt: new Date().toISOString(),
    };
    await this.store.update<OidcProviderRow>(PROVIDERS, (rows) => ({
      rows: [...rows, row],
    }));
    return row;
  }

  async setEnabled(providerId: string, enabled: boolean): Promise<void> {
    this.providerOf(providerId);
    await this.store.update<OidcProviderRow>(PROVIDERS, (rows) => ({
      rows: rows.map((row) => (row.id === providerId ? { ...row, enabled } : row)),
    }));
  }

  async removeProvider(providerId: string): Promise<void> {
    const provider = this.providerOf(providerId);
    await this.store.update<OidcProviderRow>(PROVIDERS, (rows) => ({
      rows: rows.filter((row) => row.id !== providerId),
    }));
    if (provider.clientSecretRef) {
      await this.vault.destroy(provider.clientSecretRef);
    }
  }

  /** Step 1: build the authorization redirect. */
  async beginLogin(
    providerId: string,
    redirectUri: string,
  ): Promise<{ authorizationUrl: string; state: string }> {
    const provider = this.providerOf(providerId);
    if (!provider.enabled) throw new AuthError("Provider is disabled.");
    const discovery = await this.discover(provider.issuer);

    const state = randomBytes(24).toString("base64url");
    const nonce = randomBytes(24).toString("base64url");
    const codeVerifier = randomBytes(48).toString("base64url");
    const challenge = createHash("sha256")
      .update(codeVerifier)
      .digest("base64url");

    await this.store.update<PendingAuthRow>(PENDING, (rows) => ({
      rows: [
        ...rows.filter((r) => new Date(r.expiresAt) > new Date()),
        {
          state,
          providerId,
          nonce,
          codeVerifier,
          redirectUri,
          expiresAt: new Date(Date.now() + PENDING_TTL_MS).toISOString(),
        },
      ],
    }));

    const url = new URL(discovery.authorization_endpoint);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("client_id", provider.clientId);
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("scope", provider.scopes);
    url.searchParams.set("state", state);
    url.searchParams.set("nonce", nonce);
    url.searchParams.set("code_challenge", challenge);
    url.searchParams.set("code_challenge_method", "S256");
    return { authorizationUrl: url.toString(), state };
  }

  /** Step 2: exchange the code, verify the id_token, return the claims. */
  async completeLogin(
    state: string,
    code: string,
  ): Promise<{
    providerId: string;
    subject: string;
    email: string | null;
    name: string | null;
  }> {
    const pending = this.store
      .read<PendingAuthRow>(PENDING)
      .find((row) => row.state === state);
    if (!pending || new Date(pending.expiresAt) <= new Date()) {
      throw new AuthError("Login attempt expired or unknown — start again.");
    }
    await this.store.update<PendingAuthRow>(PENDING, (rows) => ({
      rows: rows.filter((row) => row.state !== state),
    }));

    const provider = this.providerOf(pending.providerId);
    const discovery = await this.discover(provider.issuer);

    const body = new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: pending.redirectUri,
      client_id: provider.clientId,
      code_verifier: pending.codeVerifier,
    });
    if (provider.clientSecretRef) {
      const secret = this.vault.reveal(provider.clientSecretRef);
      if (secret.kind === "api_token") {
        body.set("client_secret", secret.token);
      }
    }

    const tokenResponse = await this.fetchImpl(discovery.token_endpoint, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });
    if (!tokenResponse.ok) {
      throw new AuthError(
        `Token exchange failed: HTTP ${tokenResponse.status}`,
      );
    }
    const tokens = (await tokenResponse.json()) as { id_token?: string };
    if (!tokens.id_token) {
      throw new AuthError("Provider returned no id_token.");
    }

    const jwks = createRemoteJWKSet(new URL(discovery.jwks_uri));
    const { payload } = await jwtVerify(tokens.id_token, jwks, {
      issuer: discovery.issuer,
      audience: provider.clientId,
    });
    if (payload["nonce"] !== pending.nonce) {
      throw new AuthError("id_token nonce mismatch.");
    }
    if (typeof payload.sub !== "string") {
      throw new AuthError("id_token has no subject.");
    }

    return {
      providerId: provider.id,
      subject: payload.sub,
      email: typeof payload["email"] === "string" ? payload["email"] : null,
      name: typeof payload["name"] === "string" ? payload["name"] : null,
    };
  }

  private providerOf(providerId: string): OidcProviderRow {
    const provider = this.listProviders().find((row) => row.id === providerId);
    if (!provider) throw new NotFoundError(`No OIDC provider ${providerId}`);
    return provider;
  }

  private async discover(issuer: string): Promise<DiscoveryDocument> {
    const cached = this.discoveryCache.get(issuer);
    if (cached) return cached;
    const response = await this.fetchImpl(
      `${issuer}/.well-known/openid-configuration`,
      { headers: { accept: "application/json" } },
    );
    if (!response.ok) {
      throw new ValidationError(
        `OIDC discovery failed for ${issuer}: HTTP ${response.status}`,
      );
    }
    const doc = (await response.json()) as DiscoveryDocument;
    for (const field of [
      "issuer",
      "authorization_endpoint",
      "token_endpoint",
      "jwks_uri",
    ] as const) {
      if (typeof doc[field] !== "string") {
        throw new ValidationError(`Discovery document is missing ${field}.`);
      }
    }
    this.discoveryCache.set(issuer, doc);
    return doc;
  }
}
