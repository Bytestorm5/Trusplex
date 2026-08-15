/**
 * A recorded-fixture GitHub: the REST endpoints the connector calls, plus
 * the smart-HTTP ref advertisement, keyed by token so two instances can be
 * exercised together without seeing each other's data.
 */

import {
  FLUSH_PKT,
  pktLine,
} from "@trusplex/capability-git-transport";
import type { FetchLike } from "@trusplex/kernel";

export interface FakeRepository {
  id: number;
  name: string;
  full_name: string;
  owner: { login: string };
  private: boolean;
  visibility: string;
  description: string | null;
  default_branch: string;
  clone_url: string;
  html_url: string;
  archived: boolean;
  fork: boolean;
  topics: string[];
  pushed_at: string;
  permissions: { admin: boolean; push: boolean; pull: boolean };
  /** Advertised refs: shortName → oid. */
  refs: Record<string, string>;
}

export interface FakeAccount {
  user: { id: number; login: string };
  repositories: FakeRepository[];
}

export function repository(
  fullName: string,
  overrides: Partial<FakeRepository> = {},
): FakeRepository {
  const [owner, name] = fullName.split("/") as [string, string];
  return {
    id: hash(fullName),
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
    refs: { main: oid(fullName, "main"), "v1.0.0": oid(fullName, "v1") },
    ...overrides,
  };
}

export class FakeGitHub {
  private readonly accounts = new Map<string, FakeAccount>();
  /** Every URL requested, for asserting isolation. */
  readonly requests: string[] = [];

  addToken(token: string, account: FakeAccount): void {
    this.accounts.set(token, account);
  }

  readonly fetch: FetchLike = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input.toString());
    this.requests.push(url.toString());
    const account = this.accountFor(init?.headers);
    if (!account) return json({ message: "Bad credentials" }, 401);

    if (url.pathname === "/user") {
      return json(account.user);
    }
    if (url.pathname === "/user/repos") {
      return json(account.repositories);
    }
    const repoMatch = /^\/repos\/([^/]+)\/([^/]+)$/.exec(url.pathname);
    if (repoMatch) {
      const fullName = `${repoMatch[1]}/${repoMatch[2]}`;
      const found = account.repositories.find(
        (candidate) => candidate.full_name === fullName,
      );
      return found ? json(found) : json({ message: "Not Found" }, 404);
    }
    // Smart HTTP: /<owner>/<repo>.git/info/refs?service=git-upload-pack
    const refsMatch = /^\/([^/]+)\/([^/]+)\.git\/info\/refs$/.exec(url.pathname);
    if (refsMatch && url.searchParams.get("service") === "git-upload-pack") {
      const fullName = `${refsMatch[1]}/${refsMatch[2]}`;
      const found = account.repositories.find(
        (candidate) => candidate.full_name === fullName,
      );
      if (!found) return new Response("no such repository", { status: 404 });
      return new Response(advertisement(found), { status: 200 });
    }
    return json({ message: `unhandled ${url.pathname}` }, 404);
  };

  private accountFor(headers: HeadersInit | undefined): FakeAccount | null {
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

/** A v1 advertisement with the capability list and a HEAD symref. */
export function advertisement(repo: FakeRepository): string {
  const entries = Object.entries(repo.refs);
  const lines = [pktLine("# service=git-upload-pack\n"), FLUSH_PKT];
  entries.forEach(([shortName, id], index) => {
    const name = shortName.startsWith("v")
      ? `refs/tags/${shortName}`
      : `refs/heads/${shortName}`;
    lines.push(
      index === 0
        ? pktLine(
            `${id} ${name}\0multi_ack symref=HEAD:refs/heads/${repo.default_branch} agent=git/2.45\n`,
          )
        : pktLine(`${id} ${name}\n`),
    );
  });
  lines.push(FLUSH_PKT);
  return lines.join("");
}

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

/** Deterministic ids — recorded fixtures must replay identically. */
function hash(value: string): number {
  let total = 0;
  for (const character of value) total = (total * 31 + character.charCodeAt(0)) % 1_000_000;
  return total;
}

function oid(fullName: string, ref: string): string {
  const seed = `${fullName}:${ref}`;
  let out = "";
  for (let index = 0; out.length < 40; index += 1) {
    out += ((hash(seed + index) % 16).toString(16)).repeat(3);
  }
  return out.slice(0, 40);
}
