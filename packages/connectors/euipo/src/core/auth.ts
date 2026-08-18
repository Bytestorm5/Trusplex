/**
 * EUIPO authentication. The developer portal issues an application a
 * Client ID (labelled "API Key" in the portal UI) and a Client Secret —
 * a key/secret pair, so `key_pair` credentials — and the API takes both
 * halves on every call, differently:
 *
 * - The Client ID rides as the `X-IBM-Client-Id` header (EUIPO's gateway
 *   is IBM API Connect and routes subscriptions by it).
 * - The pair is exchanged at the OAuth token endpoint
 *   (client_credentials, scope `uid`) for a short-lived bearer token.
 *
 * The token cache lives on this object — per instance, never at module
 * scope (spec §8.1) — and expiry math uses the injected clock.
 */

import {
  AuthError,
  ProviderError,
  ValidationError,
  type InstanceContext,
} from "@trusplex/kernel";

export const EUIPO_AUTH_BASE = "https://euipo.europa.eu/cas-server-webapp/oidc";

const TOKEN_PATH = "/accessToken";
/** Refresh this long before the vendor's expiry, so a token never dies mid-request. */
const EXPIRY_MARGIN_MS = 30_000;

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
}

export class EuipoAuth {
  private readonly ctx: InstanceContext;
  private readonly authBaseUrl: string;
  private readonly id: string;
  private readonly secret: string;
  private cached: { token: string; expiresAt: number } | null = null;

  constructor(ctx: InstanceContext) {
    if (ctx.credentials.kind !== "key_pair") {
      throw new ValidationError(
        `euipo does not accept ${ctx.credentials.kind} credentials`,
      );
    }
    this.ctx = ctx;
    this.id = ctx.credentials.keyId;
    this.secret = ctx.credentials.secret;
    this.authBaseUrl = trimSlash(
      readString(ctx.config?.["authBaseUrl"]) ?? EUIPO_AUTH_BASE,
    );
  }

  /** The application's Client ID — header material and fingerprint material. */
  clientId(): string {
    return this.id;
  }

  async bearer(): Promise<string> {
    const now = this.ctx.clock.now();
    if (this.cached && this.cached.expiresAt > now) {
      return this.cached.token;
    }
    const token = await this.requestToken();
    this.cached = token;
    return token.token;
  }

  /** Drop the cache — called once when the API answers 401 to a cached token. */
  invalidate(): void {
    this.cached = null;
  }

  private async requestToken(): Promise<{ token: string; expiresAt: number }> {
    const url = `${this.authBaseUrl}${TOKEN_PATH}`;
    const body = new URLSearchParams({
      grant_type: "client_credentials",
      client_id: this.id,
      client_secret: this.secret,
      scope: "uid",
    });
    await this.ctx.rateLimiter.acquire();
    let response: Response;
    try {
      response = await this.ctx.fetch(url, {
        method: "POST",
        headers: {
          accept: "application/json",
          "content-type": "application/x-www-form-urlencoded",
        },
        body: body.toString(),
        ...(this.ctx.signal ? { signal: this.ctx.signal } : {}),
      });
    } catch (cause) {
      throw new ProviderError(`EUIPO token endpoint unreachable: ${url}`, {
        cause,
      });
    }
    const payload = (await response.json().catch(() => undefined)) as
      | TokenResponse
      | undefined;
    if (response.status === 400 || response.status === 401) {
      throw new AuthError(
        "EUIPO rejected the client credentials — check the Client ID and Client Secret against the developer portal application",
        { raw: payload },
      );
    }
    if (!response.ok || typeof payload?.access_token !== "string") {
      throw new ProviderError(
        `EUIPO token endpoint answered HTTP ${response.status}: ${url}`,
        { raw: payload },
      );
    }
    const lifetimeMs = (payload.expires_in ?? 0) * 1000;
    return {
      token: payload.access_token,
      expiresAt:
        this.ctx.clock.now() + Math.max(lifetimeMs - EXPIRY_MARGIN_MS, 0),
    };
  }
}

const trimSlash = (value: string): string => value.replace(/\/+$/, "");

const readString = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : undefined;
