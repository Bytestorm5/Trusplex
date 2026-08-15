/**
 * Remote configuration. A bare Git server has no API to ask "what
 * repositories do you have", so the operator names them — one clone URL per
 * line — and everything else is read off the wire.
 */

import { ValidationError } from "@trusplex/kernel";

export interface ConfiguredRemote {
  /** The clone URL exactly as configured. */
  readonly url: string;
  /** `git.example.com/srv/thing` — unique within this connection. */
  readonly fullName: string;
  /** The path segment before the repository name, or "". */
  readonly owner: string;
  readonly name: string;
}

const HTTP = /^https?:\/\//i;

/**
 * Parses the configured remote list.
 *
 * Only smart HTTP is accepted: `ssh://` and `git://` cannot be driven from
 * the engine's injected fetch, and silently accepting one would produce a
 * connection that fails at first use rather than at setup.
 */
export function parseRemotes(value: unknown): ConfiguredRemote[] {
  const lines =
    typeof value === "string"
      ? value.split(/[\n,]/)
      : Array.isArray(value)
        ? value.map((entry) => String(entry))
        : [];
  const remotes: ConfiguredRemote[] = [];
  const seen = new Set<string>();
  for (const raw of lines) {
    const url = raw.trim();
    if (url.length === 0) continue;
    if (!HTTP.test(url)) {
      throw new ValidationError(
        `Remote ${url} is not an http(s) URL — the Git wire protocol over smart HTTP is what this connector speaks.`,
      );
    }
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw new ValidationError(`Remote ${url} is not a valid URL.`);
    }
    if (parsed.username || parsed.password) {
      throw new ValidationError(
        `Remote ${parsed.host} carries credentials in its URL — put them in the credential field instead, where they are encrypted.`,
      );
    }
    const path = parsed.pathname.replace(/\.git$/, "").replace(/^\/+|\/+$/g, "");
    if (path.length === 0) {
      throw new ValidationError(`Remote ${url} has no repository path.`);
    }
    const segments = path.split("/");
    const name = segments[segments.length - 1]!;
    const owner = segments.length > 1 ? segments[segments.length - 2]! : "";
    // Host-qualified, because two hosts may both serve `/srv/thing` and the
    // full name is the URN's provider id.
    const fullName = `${parsed.host}/${path}`;
    if (seen.has(fullName)) continue;
    seen.add(fullName);
    remotes.push({ url, fullName, owner, name });
  }
  return remotes;
}
