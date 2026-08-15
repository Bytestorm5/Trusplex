/**
 * OIDC discovery. Cached on the instance — never at module scope (spec
 * §8.1) — and fetched through the engine-injected fetch so recorded
 * fixtures replay without a network.
 */

import {
  type FetchLike,
  ProviderError,
  ValidationError,
} from "@trusplex/kernel";

export interface DiscoveryDocument {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
  userinfo_endpoint?: string;
  end_session_endpoint?: string;
  [key: string]: unknown;
}

const REQUIRED = [
  "issuer",
  "authorization_endpoint",
  "token_endpoint",
  "jwks_uri",
] as const;

export class Discovery {
  private readonly fetchImpl: FetchLike;
  private cached: DiscoveryDocument | null = null;

  constructor(fetchImpl: FetchLike) {
    this.fetchImpl = fetchImpl;
  }

  async document(issuer: string): Promise<DiscoveryDocument> {
    if (this.cached) return this.cached;
    const url = `${issuer.replace(/\/$/, "")}/.well-known/openid-configuration`;
    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        headers: { accept: "application/json" },
      });
    } catch (cause) {
      throw new ProviderError(`OIDC discovery unreachable: ${url}`, { cause });
    }
    if (!response.ok) {
      throw new ValidationError(
        `OIDC discovery failed for ${issuer}: HTTP ${response.status}`,
      );
    }
    const document = (await response.json().catch(() => undefined)) as
      | DiscoveryDocument
      | undefined;
    if (!document) {
      throw new ValidationError(
        `OIDC discovery for ${issuer} did not return JSON.`,
      );
    }
    for (const field of REQUIRED) {
      if (typeof document[field] !== "string") {
        throw new ValidationError(`Discovery document is missing ${field}.`);
      }
    }
    // The issuer in the document is what id_tokens will claim, and a
    // mismatch here is how open-redirect-shaped misconfiguration starts.
    if (document.issuer.replace(/\/$/, "") !== issuer.replace(/\/$/, "")) {
      throw new ValidationError(
        `Discovery document declares issuer ${document.issuer}, not ${issuer}.`,
      );
    }
    this.cached = document;
    return document;
  }

  /** Drop the cache — used when configuration changes under a live instance. */
  forget(): void {
    this.cached = null;
  }
}
