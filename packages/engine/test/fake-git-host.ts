/**
 * A GitHub-shaped host for engine tests: the REST endpoints the connector
 * calls plus the smart-HTTP ref advertisement, keyed by token so two
 * connections can be exercised together.
 */

import { FLUSH_PKT, pktLine } from "@trusplex/capability-git-transport";
import type { FetchLike } from "@trusplex/kernel";

interface HostAccount {
  user: { id: number; login: string };
  /** `owner/name` paths this token can reach. */
  repositories: string[];
}

export class FakeGitHost {
  private readonly accounts = new Map<string, HostAccount>();

  addToken(token: string, account: HostAccount): void {
    this.accounts.set(token, account);
  }

  readonly fetch: FetchLike = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input.toString());
    const account = this.accountFor(init?.headers);
    if (!account) return json({ message: "Bad credentials" }, 401);

    if (url.pathname === "/user") return json(account.user);
    if (url.pathname === "/user/repos") {
      return json(account.repositories.map((fullName) => repo(fullName)));
    }
    const single = /^\/repos\/([^/]+)\/([^/]+)$/.exec(url.pathname);
    if (single) {
      const fullName = `${single[1]}/${single[2]}`;
      return account.repositories.includes(fullName)
        ? json(repo(fullName))
        : json({ message: "Not Found" }, 404);
    }
    const refs = /^\/([^/]+)\/([^/]+)\.git\/info\/refs$/.exec(url.pathname);
    if (refs) {
      const fullName = `${refs[1]}/${refs[2]}`;
      if (!account.repositories.includes(fullName)) {
        return new Response("not found", { status: 404 });
      }
      return new Response(
        [
          pktLine("# service=git-upload-pack\n"),
          FLUSH_PKT,
          pktLine(
            `${"a".repeat(40)} refs/heads/main\0multi_ack symref=HEAD:refs/heads/main\n`,
          ),
          pktLine(`${"b".repeat(40)} refs/tags/v1.0.0\n`),
          FLUSH_PKT,
        ].join(""),
        { status: 200 },
      );
    }
    return json({ message: `unhandled ${url.pathname}` }, 404);
  };

  private accountFor(headers: HeadersInit | undefined): HostAccount | null {
    const value = new Headers(headers).get("authorization") ?? "";
    const bearer = /^Bearer (.+)$/.exec(value);
    if (bearer?.[1]) return this.accounts.get(bearer[1]) ?? null;
    const basic = /^Basic (.+)$/.exec(value);
    if (basic?.[1]) {
      const [, token] = atob(basic[1]).split(":");
      return token ? (this.accounts.get(token) ?? null) : null;
    }
    return null;
  }
}

const repo = (fullName: string) => {
  const [owner, name] = fullName.split("/") as [string, string];
  return {
    name,
    full_name: fullName,
    owner: { login: owner },
    private: true,
    visibility: "private",
    description: null,
    default_branch: "main",
    clone_url: `https://github.com/${fullName}.git`,
    html_url: `https://github.com/${fullName}`,
    archived: false,
    fork: false,
    topics: [],
    pushed_at: "2026-08-01T09:00:00Z",
    permissions: { admin: true, push: true, pull: true },
  };
};

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
