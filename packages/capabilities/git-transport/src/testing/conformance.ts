/**
 * The git_transport conformance suite (spec §6). A connector either
 * satisfies the contract or it does not, and CI says which. The suite
 * itself never talks to a network — the harness supplies instances backed
 * by recorded fixtures (PR CI) or live credentials (nightly).
 */

import { describe, expect, it } from "vitest";
import {
  type ConnectorInstance,
  NotFoundError,
  type ResourceUrn,
  UnsupportedError,
  ValidationError,
  asAccountId,
  makeUrn,
  parseUrn,
} from "@trusplex/kernel";
import { GIT_TRANSPORT, type GitTransportCapability } from "../operations.js";
import {
  GIT_TRANSPORT_FEATURES,
  GIT_TRANSPORT_VERB_FEATURES,
} from "../declaration.js";
import { gitRefSchema, gitRepositoryCoreSchema } from "../schema.js";

export interface GitTransportConformanceContext {
  readonly instance: ConnectorInstance;
  /** A repository the fixture account is guaranteed to reach. */
  readonly repositoryFullName: string;
  /** A branch that repository is guaranteed to advertise. */
  readonly branchName: string;
  /**
   * A well-formed repository URN — in this connector's own provider-id
   * format — pointing at a repository that does not exist. The suite cannot
   * mint this itself: provider id formats are connector-specific, and a URN
   * the connector never minted is legitimately a ValidationError rather
   * than a NotFoundError.
   */
  readonly ghostRepositoryUrn: ResourceUrn;
}

export interface GitTransportConformanceHarness {
  /** Fresh instance per call; instances must not share state. */
  make(): Promise<GitTransportConformanceContext>;
}

const gitOf = (instance: ConnectorInstance): GitTransportCapability => {
  const impl = instance.capability(GIT_TRANSPORT);
  expect(
    impl,
    "connector claims git_transport but capability(git_transport) returned null",
  ).not.toBeNull();
  return impl as GitTransportCapability;
};

export function runGitTransportConformance(
  name: string,
  harness: GitTransportConformanceHarness,
): void {
  describe(`git_transport conformance — ${name}`, () => {
    it("declares the capability with recognised features", async () => {
      const { instance } = await harness.make();
      const declaration = await instance.declare(GIT_TRANSPORT);
      expect(declaration.capability).toBe(GIT_TRANSPORT);
      expect(declaration.supports.length).toBeGreaterThan(0);
      const known = new Set<string>(Object.values(GIT_TRANSPORT_FEATURES));
      for (const feature of declaration.supports) {
        expect(known, `undeclared feature name: ${feature}`).toContain(feature);
      }
    });

    it("lists repositories as well-formed envelopes (Core + raw + meta)", async () => {
      const { instance, repositoryFullName } = await harness.make();
      const git = gitOf(instance);
      const declaration = await instance.declare(GIT_TRANSPORT);
      if (!declaration.supports.includes(GIT_TRANSPORT_FEATURES.repositoryList)) {
        await expect(git.listRepositories()).rejects.toBeInstanceOf(
          UnsupportedError,
        );
        return;
      }
      const repositories = await git.listRepositories();
      expect(repositories.length).toBeGreaterThan(0);
      for (const repository of repositories) {
        gitRepositoryCoreSchema.parse(repository.core);
        expect(repository.raw, "raw is never optional (spec §5)").toBeDefined();
        expect(repository.meta.accountId).toBe(instance.accountId);
        expect(repository.meta.connectorId).toBe(instance.connectorId);
        const parsed = parseUrn(repository.urn);
        expect(parsed.accountId).toBe(instance.accountId);
        expect(parsed.capability).toBe(GIT_TRANSPORT);
        expect(parsed.resourceType).toBe("repository");
      }
      expect(
        repositories.some((r) => r.core.fullName === repositoryFullName),
      ).toBe(true);
    });

    it("finds a repository by natural key and returns null for one it cannot reach", async () => {
      const { instance, repositoryFullName } = await harness.make();
      const git = gitOf(instance);
      const found = await git.findRepository(repositoryFullName);
      expect(found).not.toBeNull();
      expect(found?.core.fullName).toBe(repositoryFullName);
      expect(
        await git.findRepository("trusplex-conformance/definitely-not-there"),
      ).toBeNull();
    });

    it("round-trips find → get by URN", async () => {
      const { instance, repositoryFullName } = await harness.make();
      const git = gitOf(instance);
      const found = await git.findRepository(repositoryFullName);
      if (!found) throw new Error("fixture repository missing");
      const fetched = await git.getRepository(found.urn);
      expect(fetched.urn).toBe(found.urn);
      expect(fetched.core.fullName).toBe(repositoryFullName);
      expect(fetched.core.cloneUrl.length).toBeGreaterThan(0);
    });

    it("maps a missing repository to NotFoundError — never a vendor error string", async () => {
      const { instance, ghostRepositoryUrn } = await harness.make();
      const git = gitOf(instance);
      await expect(git.getRepository(ghostRepositoryUrn)).rejects.toBeInstanceOf(
        NotFoundError,
      );
    });

    it("rejects URNs minted for a different account (spec §7.3)", async () => {
      const { instance } = await harness.make();
      const git = gitOf(instance);
      const foreign = makeUrn({
        accountId: asAccountId("acct_someone_else"),
        capability: GIT_TRANSPORT,
        resourceType: "repository",
        providerResourceId: "someone/else",
      });
      await expect(git.listRefs(foreign)).rejects.toBeInstanceOf(
        ValidationError,
      );
    });

    it("advertises refs over the wire protocol, including the default branch", async () => {
      const { instance, repositoryFullName, branchName } = await harness.make();
      const git = gitOf(instance);
      const declaration = await instance.declare(GIT_TRANSPORT);
      const repository = await git.findRepository(repositoryFullName);
      if (!repository) throw new Error("fixture repository missing");

      if (!declaration.supports.includes(GIT_TRANSPORT_VERB_FEATURES["listRefs"]!)) {
        await expect(git.listRefs(repository.urn)).rejects.toBeInstanceOf(
          UnsupportedError,
        );
        return;
      }
      const refs = await git.listRefs(repository.urn);
      expect(refs.length).toBeGreaterThan(0);
      for (const ref of refs) gitRefSchema.parse(ref);
      const branches = refs.filter((ref) => ref.kind === "branch");
      expect(branches.map((ref) => ref.shortName)).toContain(branchName);
    });

    it("hands back a fetch-ready remote pointing at the repository", async () => {
      const { instance, repositoryFullName } = await harness.make();
      const git = gitOf(instance);
      const repository = await git.findRepository(repositoryFullName);
      if (!repository) throw new Error("fixture repository missing");
      const remote = await git.remoteFor(repository.urn);
      expect(remote.url).toBe(repository.core.cloneUrl);
      expect(remote.refsUrl).toContain("service=git-upload-pack");
      expect(typeof remote.headers).toBe("object");
    });
  });
}
