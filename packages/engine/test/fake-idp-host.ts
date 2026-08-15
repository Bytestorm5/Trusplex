/**
 * An OIDC issuer for engine tests: discovery, JWKS, and a token endpoint
 * that signs a real id_token carrying whatever nonce the flow minted.
 */

import { SignJWT, exportJWK, generateKeyPair, type CryptoKey } from "jose";
import type { FetchLike } from "@trusplex/kernel";

export class FakeIdpHost {
  readonly code = "code-1";
  /** Set to the nonce the engine minted, so the id_token matches. */
  nonce = "unset";
  private readonly issuer: string;
  private keys:
    | { privateKey: CryptoKey; jwk: Record<string, unknown> }
    | null = null;

  constructor(issuer: string) {
    this.issuer = issuer.replace(/\/$/, "");
  }

  readonly fetch: FetchLike = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input.toString());
    const { privateKey, jwk } = await this.material();

    if (url.pathname.endsWith("/.well-known/openid-configuration")) {
      return json({
        issuer: this.issuer,
        authorization_endpoint: `${this.issuer}/authorize`,
        token_endpoint: `${this.issuer}/token`,
        jwks_uri: `${this.issuer}/jwks`,
      });
    }
    if (url.pathname.endsWith("/jwks")) return json({ keys: [jwk] });
    if (url.pathname.endsWith("/token")) {
      const body = new URLSearchParams(String(init?.body ?? ""));
      if (body.get("code") !== this.code) {
        return json({ error: "invalid_grant" }, 400);
      }
      const idToken = await new SignJWT({
        nonce: this.nonce,
        email: "operator@example.com",
        email_verified: true,
        name: "Operator",
      })
        .setProtectedHeader({ alg: "RS256", kid: "k" })
        .setIssuer(this.issuer)
        .setAudience(body.get("client_id") ?? "")
        .setSubject("sub-0001")
        .setIssuedAt()
        .setExpirationTime("5m")
        .sign(privateKey);
      return json({ id_token: idToken, token_type: "Bearer" });
    }
    return json({ error: "not_found" }, 404);
  };

  private async material() {
    if (!this.keys) {
      const pair = await generateKeyPair("RS256", { extractable: true });
      this.keys = {
        privateKey: pair.privateKey as CryptoKey,
        jwk: { ...(await exportJWK(pair.publicKey)), kid: "k", alg: "RS256" },
      };
    }
    return this.keys;
  }
}

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
