/**
 * A bare Git server over smart HTTP: `info/refs` and nothing else, because
 * that is all this connector speaks. Remotes can be public or require a
 * credential, so the "optional credential" path is exercised for real.
 */

import { FLUSH_PKT, pktLine } from "@trusplex/capability-git-transport";
import type { FetchLike } from "@trusplex/kernel";

export interface FakeRemote {
  /** Advertised refs: fully-qualified ref name → object id. */
  refs: Record<string, string>;
  /** HEAD's symref target, e.g. `refs/heads/main`. */
  head?: string;
  /** When set, the remote demands exactly this Authorization header value. */
  requiresAuthorization?: string;
}

export class FakeGitServer {
  private readonly remotes = new Map<string, FakeRemote>();
  readonly requests: string[] = [];

  /** `https://git.example.com/srv/thing.git` → its advertisement. */
  add(cloneUrl: string, remote: FakeRemote): void {
    // Keyed by host AND path: two servers serving the same path is exactly
    // the case the connection key exists for, so the double must model it.
    const url = new URL(cloneUrl);
    this.remotes.set(`${url.host}${url.pathname.replace(/\/+$/, "")}`, remote);
  }

  readonly fetch: FetchLike = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input.toString());
    this.requests.push(url.toString());
    const match = /^(.*)\/info\/refs$/.exec(url.pathname);
    if (!match || url.searchParams.get("service") !== "git-upload-pack") {
      return new Response("not found", { status: 404 });
    }
    const remote = this.remotes.get(`${url.host}${match[1]!}`);
    if (!remote) return new Response("not found", { status: 404 });
    if (remote.requiresAuthorization) {
      const sent = new Headers(init?.headers).get("authorization");
      if (sent !== remote.requiresAuthorization) {
        return new Response("auth required", { status: 401 });
      }
    }
    return new Response(advertisementOf(remote), { status: 200 });
  };
}

export function advertisementOf(remote: FakeRemote): string {
  const entries = Object.entries(remote.refs);
  const lines = [pktLine("# service=git-upload-pack\n"), FLUSH_PKT];
  if (entries.length === 0) {
    lines.push(
      pktLine(`${"0".repeat(40)} capabilities^{}\0multi_ack agent=git/2.45\n`),
      FLUSH_PKT,
    );
    return lines.join("");
  }
  entries.forEach(([name, id], index) => {
    lines.push(
      index === 0
        ? pktLine(
            `${id} ${name}\0multi_ack${remote.head ? ` symref=HEAD:${remote.head}` : ""} agent=git/2.45\n`,
          )
        : pktLine(`${id} ${name}\n`),
    );
  });
  lines.push(FLUSH_PKT);
  return lines.join("");
}
