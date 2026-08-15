/**
 * GitHub authentication. Two shapes, two transports:
 *
 * - REST takes `Authorization: Bearer <token>` (classic PATs, fine-grained
 *   PATs, and installation tokens all accept it).
 * - The Git wire protocol takes HTTP Basic. GitHub ignores the username on
 *   token auth, but sending `x-access-token` is what its own docs and the
 *   credential helper do, and some proxies in front of GHES care.
 */

import { type Credentials, ValidationError } from "@trusplex/kernel";

const basic = (user: string, password: string): string =>
  `Basic ${btoa(`${user}:${password}`)}`;

export function restHeaders(
  credentials: Credentials,
): Record<string, string> {
  const base = {
    accept: "application/vnd.github+json",
    "x-github-api-version": "2022-11-28",
  };
  switch (credentials.kind) {
    case "api_token":
      return { ...base, authorization: `Bearer ${credentials.token}` };
    case "key_pair":
      return {
        ...base,
        authorization: basic(credentials.keyId, credentials.secret),
      };
    default:
      throw new ValidationError(
        `github does not accept ${credentials.kind} credentials`,
      );
  }
}

/** Headers for `git-upload-pack` over smart HTTP. */
export function gitHeaders(credentials: Credentials): Record<string, string> {
  switch (credentials.kind) {
    case "api_token":
      return { authorization: basic("x-access-token", credentials.token) };
    case "key_pair":
      return { authorization: basic(credentials.keyId, credentials.secret) };
    default:
      throw new ValidationError(
        `github does not accept ${credentials.kind} credentials`,
      );
  }
}
