/**
 * The whole client: one GET against `info/refs`. That is the entire
 * surface of the Git wire protocol this connector needs, and the reason
 * git_transport is T1 — there is no vendor API here to normalise away.
 *
 * One client per instance (spec §8.1); all egress goes through the
 * engine-injected fetch, behind the fingerprint-keyed limiter.
 */

import {
  ProviderError,
  type Credentials,
  type InstanceContext,
} from "@trusplex/kernel";
import { mapGitHttpError } from "./errors.js";

/**
 * Credentials are optional here: a public remote needs none, which is
 * exactly why this connector accepts `none` alongside real credential
 * kinds (ADR-0009's key rule cuts both ways, but "optional" is a third
 * case the reverse rule does not cover).
 */
export function gitHeaders(credentials: Credentials): Record<string, string> {
  switch (credentials.kind) {
    case "api_token":
      // Token-as-password is what every host that takes tokens expects; the
      // username is ignored but must be present.
      return { authorization: `Basic ${btoa(`git:${credentials.token}`)}` };
    case "key_pair":
      return {
        authorization: `Basic ${btoa(`${credentials.keyId}:${credentials.secret}`)}`,
      };
    case "email_key":
      return {
        authorization: `Basic ${btoa(`${credentials.email}:${credentials.key}`)}`,
      };
    default:
      return {};
  }
}

export class GitRemoteClient {
  private readonly ctx: InstanceContext;

  constructor(ctx: InstanceContext) {
    this.ctx = ctx;
  }

  headers(): Record<string, string> {
    return gitHeaders(this.ctx.credentials);
  }

  async advertise(refsUrl: string): Promise<string> {
    await this.ctx.rateLimiter.acquire();
    let response: Response;
    try {
      response = await this.ctx.fetch(refsUrl, {
        headers: {
          ...this.headers(),
          accept: "application/x-git-upload-pack-advertisement",
        },
        ...(this.ctx.signal ? { signal: this.ctx.signal } : {}),
      });
    } catch (cause) {
      throw new ProviderError(`Git remote unreachable: ${refsUrl}`, { cause });
    }
    if (!response.ok) {
      throw mapGitHttpError(
        response.status,
        response.headers,
        `GET ${refsUrl}`,
      );
    }
    return response.text();
  }
}
