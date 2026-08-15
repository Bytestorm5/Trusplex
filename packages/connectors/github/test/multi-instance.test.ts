/**
 * Multi-instance isolation (spec §8.1): two GitHub connections, exercised
 * together, with zero cross-talk. Both accounts can see a repository at
 * the same path — the case that makes `GitHub1/owner/repo` the project key
 * rather than `owner/repo`.
 */

import { describe, expect, it } from "vitest";
import {
  GIT_TRANSPORT,
  type GitTransportCapability,
} from "@trusplex/capability-git-transport";
import { parseUrn } from "@trusplex/kernel";
import github from "../src/index.js";
import { FakeGitHub, repository } from "./fake-github.js";
import { CountingLimiter, makeCtx } from "./support.js";

describe("multi-instance isolation", () => {
  it("two connections, same repository path, no cross-talk", async () => {
    const fake = new FakeGitHub();
    fake.addToken("token-personal", {
      user: { id: 1, login: "bytestorm5" },
      repositories: [repository("acme/site", { default_branch: "main" })],
    });
    fake.addToken("token-client", {
      user: { id: 2, login: "acme-ops" },
      repositories: [
        repository("acme/site", {
          default_branch: "trunk",
          refs: { trunk: "b".repeat(40) },
        }),
        repository("acme/infra"),
      ],
    });

    const limiterA = new CountingLimiter();
    const limiterB = new CountingLimiter();
    const a = github.create(
      makeCtx({
        accountId: "acct_01personal",
        token: "token-personal",
        fetch: fake.fetch,
        limiter: limiterA,
      }),
    );
    const b = github.create(
      makeCtx({
        accountId: "acct_02client",
        token: "token-client",
        fetch: fake.fetch,
        limiter: limiterB,
      }),
    );

    // Different vendor-side identities (spec §8.4).
    const [fingerprintA, fingerprintB] = await Promise.all([
      a.identify(),
      b.identify(),
    ]);
    expect(fingerprintA).toBe("api.github.com/bytestorm5#1");
    expect(fingerprintB).toBe("api.github.com/acme-ops#2");

    const gitA = a.capability(GIT_TRANSPORT) as GitTransportCapability;
    const gitB = b.capability(GIT_TRANSPORT) as GitTransportCapability;

    const [repoA, repoB] = await Promise.all([
      gitA.findRepository("acme/site"),
      gitB.findRepository("acme/site"),
    ]);
    expect(repoA).not.toBeNull();
    expect(repoB).not.toBeNull();
    // Same path, different resources — the URN names the account.
    expect(repoA!.urn).not.toBe(repoB!.urn);
    expect(parseUrn(repoA!.urn).accountId).toBe("acct_01personal");
    expect(parseUrn(repoB!.urn).accountId).toBe("acct_02client");
    expect(repoA!.core.defaultBranch).toBe("main");
    expect(repoB!.core.defaultBranch).toBe("trunk");

    // One connection reaching a repository the other cannot.
    expect(await gitA.findRepository("acme/infra")).toBeNull();
    expect(await gitB.findRepository("acme/infra")).not.toBeNull();

    // A URN minted by A must never execute against B (spec §7.3).
    await expect(gitB.listRefs(repoA!.urn)).rejects.toThrow(
      /belongs to account acct_01personal/,
    );

    // Limiters are per instance; neither drew on the other's budget.
    expect(limiterA.acquired).toBeGreaterThan(0);
    expect(limiterB.acquired).toBeGreaterThan(0);

    const refsB = await gitB.listRefs(repoB!.urn);
    expect(refsB.map((ref) => ref.shortName)).toEqual(["trunk"]);
  });
});
