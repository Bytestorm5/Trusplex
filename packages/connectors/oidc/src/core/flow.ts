/**
 * The authorization-code flow with PKCE, and the verification that makes
 * its result trustworthy.
 *
 * Claims leave this file only after the id_token's signature, issuer,
 * audience, expiry, and nonce have all been checked. The JWKS is fetched
 * through the injected fetch and verified locally, so a fixture-backed
 * test exercises the same verification path production does.
 */

import { createLocalJWKSet, decodeJwt, jwtVerify, type JSONWebKeySet } from "jose";
import {
  AuthError,
  type Credentials,
  type FetchLike,
  ProviderError,
  ValidationError,
} from "@trusplex/kernel";
import type { IdentityClaims } from "@trusplex/capability-identity-provider";
import type { DiscoveryDocument } from "./discovery.js";

export interface ClientCredentials {
  readonly clientId: string;
  /** Empty for a public client (PKCE only). */
  readonly clientSecret: string;
}

/**
 * OIDC clients are a client id plus an optional secret — which is exactly
 * `key_pair`. A connector that invented its own credential shape here
 * would be one the vault, rotation, and swap detection did not understand.
 */
export function clientCredentialsOf(
  credentials: Credentials,
): ClientCredentials {
  if (credentials.kind === "key_pair") {
    if (credentials.keyId.trim() === "") {
      throw new ValidationError("An OIDC connection needs a client id.");
    }
    return { clientId: credentials.keyId, clientSecret: credentials.secret };
  }
  throw new ValidationError(
    `An identity provider needs a client id and secret (key_pair), not ${credentials.kind}.`,
  );
}

export function authorizationUrl(input: {
  discovery: DiscoveryDocument;
  client: ClientCredentials;
  scopes: readonly string[];
  redirectUri: string;
  state: string;
  nonce: string;
  codeChallenge: string;
  loginHint?: string | null;
  prompt?: string | null;
}): string {
  const url = new URL(input.discovery.authorization_endpoint);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", input.client.clientId);
  url.searchParams.set("redirect_uri", input.redirectUri);
  url.searchParams.set("scope", input.scopes.join(" "));
  url.searchParams.set("state", input.state);
  url.searchParams.set("nonce", input.nonce);
  url.searchParams.set("code_challenge", input.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  if (input.loginHint) url.searchParams.set("login_hint", input.loginHint);
  if (input.prompt) url.searchParams.set("prompt", input.prompt);
  return url.toString();
}

interface TokenResponse {
  id_token?: string;
  access_token?: string;
  error?: string;
  error_description?: string;
}

export async function exchangeCode(input: {
  fetchImpl: FetchLike;
  discovery: DiscoveryDocument;
  client: ClientCredentials;
  code: string;
  redirectUri: string;
  codeVerifier: string;
  nonce: string;
  signal?: AbortSignal | undefined;
}): Promise<IdentityClaims> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code: input.code,
    redirect_uri: input.redirectUri,
    client_id: input.client.clientId,
    code_verifier: input.codeVerifier,
  });
  if (input.client.clientSecret !== "") {
    body.set("client_secret", input.client.clientSecret);
  }

  let response: Response;
  try {
    response = await input.fetchImpl(input.discovery.token_endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        accept: "application/json",
      },
      body: body.toString(),
      ...(input.signal ? { signal: input.signal } : {}),
    });
  } catch (cause) {
    throw new ProviderError("Token endpoint unreachable", { cause });
  }

  const tokens = (await response.json().catch(() => undefined)) as
    | TokenResponse
    | undefined;
  if (!response.ok) {
    throw new AuthError(
      `Token exchange failed: ${tokens?.error_description ?? tokens?.error ?? `HTTP ${response.status}`}`,
      { raw: tokens },
    );
  }
  if (!tokens?.id_token) {
    throw new AuthError("Provider returned no id_token.", { raw: tokens });
  }

  const payload = await verifyIdToken({
    fetchImpl: input.fetchImpl,
    discovery: input.discovery,
    clientId: input.client.clientId,
    idToken: tokens.id_token,
    nonce: input.nonce,
  });

  return {
    subject: String(payload["sub"]),
    email: typeof payload["email"] === "string" ? payload["email"] : null,
    emailVerified: payload["email_verified"] === true,
    name:
      typeof payload["name"] === "string"
        ? payload["name"]
        : typeof payload["preferred_username"] === "string"
          ? payload["preferred_username"]
          : null,
    pictureUrl:
      typeof payload["picture"] === "string" ? payload["picture"] : null,
    raw: payload,
  };
}

async function verifyIdToken(input: {
  fetchImpl: FetchLike;
  discovery: DiscoveryDocument;
  clientId: string;
  idToken: string;
  nonce: string;
}): Promise<Record<string, unknown>> {
  let jwks: JSONWebKeySet;
  try {
    const response = await input.fetchImpl(input.discovery.jwks_uri, {
      headers: { accept: "application/json" },
    });
    if (!response.ok) {
      throw new ProviderError(`JWKS fetch failed: HTTP ${response.status}`);
    }
    jwks = (await response.json()) as JSONWebKeySet;
  } catch (cause) {
    if (cause instanceof ProviderError) throw cause;
    throw new ProviderError("JWKS unreachable — cannot verify the id_token", {
      cause,
    });
  }

  const keys = createLocalJWKSet(jwks);
  const { payload } = await jwtVerify(input.idToken, keys, {
    issuer: input.discovery.issuer,
    audience: input.clientId,
  }).catch((cause: unknown) => {
    throw new AuthError(
      `id_token failed verification: ${cause instanceof Error ? cause.message : "unknown reason"}`,
      { cause },
    );
  });

  // The nonce binds this token to the login this browser started. Checking
  // it after signature verification is deliberate: an unverified token's
  // claims are attacker-controlled and must not steer control flow.
  if (payload["nonce"] !== input.nonce) {
    throw new AuthError("id_token nonce does not match the pending login.");
  }
  if (typeof payload["sub"] !== "string" || payload["sub"] === "") {
    throw new AuthError("id_token has no subject.");
  }
  return payload as Record<string, unknown>;
}

/** Read a token's claims without verifying — diagnostics only, never trust. */
export const peekClaims = decodeJwt;
