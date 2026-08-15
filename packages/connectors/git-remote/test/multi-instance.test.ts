/**
 * Multi-instance isolation (spec §8.1). Two self-hosted servers, two
 * credentials, one process — and the optional-credential path: a public
 * remote needs none, which is why this connector accepts `none` alongside
 * real kinds without becoming in-house infrastructure (ADR-0009).
 */

import { describe, expect, it } from "vitest";
import {
  GIT_TRANSPORT,
  type GitTransportCapability,
} from "@trusplex/capability-git-transport";
import { parseUrn } from "@trusplex/kernel";
import gitRemote from "../src/index.js";
import { FakeGitServer } from "./fake-server.js";
import { CountingLimiter, makeCtx } from "./support.js";

describe("multi-instance isolation", () => {
  it("two remotes, two credentials, no cross-talk", async () => {
    const server = new FakeGitServer();
    server.add("https://a.example.com/srv/thing.git", {
      refs: { "refs/heads/main": "1".repeat(40) },
      head: "refs/heads/main",
      requiresAuthorization: `Basic ${btoa("git:token-a")}`,
    });
    server.add("https://b.example.com/srv/thing.git", {
      refs: { "refs/heads/trunk": "2".repeat(40) },
      head: "refs/heads/trunk",
      requiresAuthorization: `Basic ${btoa("git:token-b")}`,
    });

    const limiterA = new CountingLimiter();
    const a = gitRemote.create(
      makeCtx({
        accountId: "acct_01a",
        token: "token-a",
        fetch: server.fetch,
        config: { remotes: "https://a.example.com/srv/thing.git" },
        limiter: limiterA,
      }),
    );
    const b = gitRemote.create(
      makeCtx({
        accountId: "acct_02b",
        token: "token-b",
        fetch: server.fetch,
        config: { remotes: "https://b.example.com/srv/thing.git" },
      }),
    );

    // The fingerprint is the host — the right rate-limit bucket (§8.5) and
    // a meaningful swap signal (§8.4).
    expect(await a.identify()).toBe("a.example.com");
    expect(await b.identify()).toBe("b.example.com");

    const gitA = a.capability(GIT_TRANSPORT) as GitTransportCapability;
    const gitB = b.capability(GIT_TRANSPORT) as GitTransportCapability;

    const [repoA, repoB] = await Promise.all([
      gitA.findRepository("a.example.com/srv/thing"),
      gitB.findRepository("b.example.com/srv/thing"),
    ]);
    expect(parseUrn(repoA!.urn).accountId).toBe("acct_01a");
    expect(parseUrn(repoB!.urn).accountId).toBe("acct_02b");
    expect(repoA!.core.defaultBranch).toBe("main");
    expect(repoB!.core.defaultBranch).toBe("trunk");

    // Neither connection can see the other's remote.
    expect(await gitA.findRepository("b.example.com/srv/thing")).toBeNull();
    await expect(gitA.getRepository(repoB!.urn)).rejects.toThrow(
      /belongs to account acct_02b/,
    );
    expect(limiterA.acquired).toBeGreaterThan(0);
  });

  it("a public remote works with no credential at all", async () => {
    const server = new FakeGitServer();
    server.add("https://public.example.com/open/thing.git", {
      refs: { "refs/heads/main": "3".repeat(40) },
      head: "refs/heads/main",
    });
    const instance = gitRemote.create(
      makeCtx({
        accountId: "acct_public",
        fetch: server.fetch,
        config: { remotes: "https://public.example.com/open/thing.git" },
      }),
    );
    const git = instance.capability(GIT_TRANSPORT) as GitTransportCapability;
    const repositories = await git.listRepositories();
    expect(repositories).toHaveLength(1);
    const remote = await git.remoteFor(repositories[0]!.urn);
    expect(remote.headers).toEqual({});
  });

  it("surfaces a rejected credential as an auth error, not an empty list", async () => {
    const server = new FakeGitServer();
    server.add("https://private.example.com/srv/thing.git", {
      refs: { "refs/heads/main": "4".repeat(40) },
      requiresAuthorization: `Basic ${btoa("git:right")}`,
    });
    const instance = gitRemote.create(
      makeCtx({
        accountId: "acct_wrong",
        token: "wrong",
        fetch: server.fetch,
        config: { remotes: "https://private.example.com/srv/thing.git" },
      }),
    );
    await expect(instance.identify()).rejects.toThrow(/credentials/);
  });

  it("refuses remotes it cannot drive, at setup rather than at first use", async () => {
    const server = new FakeGitServer();
    const instance = gitRemote.create(
      makeCtx({
        accountId: "acct_ssh",
        fetch: server.fetch,
        config: { remotes: "git@github.com:owner/repo.git" },
      }),
    );
    const git = instance.capability(GIT_TRANSPORT) as GitTransportCapability;
    await expect(git.listRepositories()).rejects.toThrow(/http\(s\) URL/);
  });

  it("rejects credentials embedded in a remote URL", async () => {
    const server = new FakeGitServer();
    const instance = gitRemote.create(
      makeCtx({
        accountId: "acct_inline",
        fetch: server.fetch,
        config: { remotes: "https://user:secret@git.example.com/srv/thing.git" },
      }),
    );
    const git = instance.capability(GIT_TRANSPORT) as GitTransportCapability;
    await expect(git.listRepositories()).rejects.toThrow(/credential field/);
  });
});
