/**
 * A real OIDC provider in miniature: a discovery document, a JWKS, a token
 * endpoint, and genuinely signed id_tokens. The signatures are real because
 * the verification under test is real — a double that hands back unsigned
 * claims would test nothing worth testing.
 */

import { SignJWT, exportJWK, generateKeyPair, type CryptoKey } from "jose";
import type { FetchLike } from "@trusplex/kernel";

export interface FakeIdpOptions {
  issuer: string;
  clientId: string;
  clientSecret?: string;
  subject?: string;
  email?: string;
  /** The nonce baked into the issued id_token. */
  nonce: string;
  /** Codes the provider accepts. */
  code: string;
}

export interface FakeIdp {
  fetch: FetchLike;
  requests: string[];
  /** Bodies posted to the token endpoint, for asserting PKCE round-trips. */
  tokenRequests: URLSearchParams[];
}

export async function createFakeIdp(options: FakeIdpOptions): Promise<FakeIdp> {
  const { publicKey, privateKey } = await generateKeyPair("RS256", {
    extractable: true,
  });
  const jwk = { ...(await exportJWK(publicKey)), kid: "test-key", alg: "RS256" };
  const requests: string[] = [];
  const tokenRequests: URLSearchParams[] = [];
  const issuer = options.issuer.replace(/\/$/, "");

  const idToken = async (nonce: string): Promise<string> =>
    new SignJWT({
      nonce,
      email: options.email ?? "operator@example.com",
      email_verified: true,
      name: "Operator",
    })
      .setProtectedHeader({ alg: "RS256", kid: "test-key" })
      .setIssuer(issuer)
      .setAudience(options.clientId)
      .setSubject(options.subject ?? "sub-0001")
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(privateKey as CryptoKey);

  const fetch: FetchLike = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input.toString());
    requests.push(url.toString());

    if (url.pathname.endsWith("/.well-known/openid-configuration")) {
      return json({
        issuer,
        authorization_endpoint: `${issuer}/authorize`,
        token_endpoint: `${issuer}/token`,
        jwks_uri: `${issuer}/jwks`,
        userinfo_endpoint: `${issuer}/userinfo`,
      });
    }
    if (url.pathname.endsWith("/jwks")) {
      return json({ keys: [jwk] });
    }
    if (url.pathname.endsWith("/token")) {
      const body = new URLSearchParams(String(init?.body ?? ""));
      tokenRequests.push(body);
      if (body.get("code") !== options.code) {
        return json({ error: "invalid_grant" }, 400);
      }
      if (
        options.clientSecret !== undefined &&
        body.get("client_secret") !== options.clientSecret
      ) {
        return json({ error: "invalid_client" }, 401);
      }
      return json({
        access_token: "at",
        token_type: "Bearer",
        id_token: await idToken(options.nonce),
      });
    }
    return json({ error: "not_found" }, 404);
  };

  return { fetch, requests, tokenRequests };
}

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
