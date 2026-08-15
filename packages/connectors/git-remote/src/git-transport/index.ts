/**
 * git_transport over a bare remote.
 *
 * This implementation is the honesty check on the capability: if the
 * contract cannot be satisfied by `info/refs` alone, it had a vendor API
 * smuggled into it. Repository metadata comes from the configured URL and
 * from the advertisement's `symref=HEAD`, and nothing else is invented —
 * visibility is `unknown`, not a guess.
 */

import {
  type CapabilityDeclaration,
  type InstanceContext,
  NotFoundError,
  type Resource,
  type ResourceUrn,
  UnsupportedError,
  ValidationError,
  asConnectorId,
  makeUrn,
  parseUrn,
} from "@trusplex/kernel";
import {
  GIT_TRANSPORT,
  GIT_TRANSPORT_FEATURES,
  GIT_TRANSPORT_RESOURCE,
  type GitRef,
  type GitRemote,
  type GitRepositoryCore,
  type GitTransportCapability,
  defaultBranchFrom,
  parseRefAdvertisement,
  refAdvertisementUrl,
} from "@trusplex/capability-git-transport";
import type { GitRemoteClient } from "../core/client.js";
import { parseRemotes, type ConfiguredRemote } from "../core/remotes.js";

export const GIT_REMOTE_ID = asConnectorId("git-remote");

export class BareGitTransport implements GitTransportCapability {
  private readonly ctx: InstanceContext;
  private readonly client: GitRemoteClient;

  constructor(ctx: InstanceContext, client: GitRemoteClient) {
    this.ctx = ctx;
    this.client = client;
  }

  /** Configured remotes, re-read per call so a config edit takes effect. */
  remotes(): ConfiguredRemote[] {
    return parseRemotes(this.ctx.config?.["remotes"]);
  }

  declaration(): CapabilityDeclaration {
    return {
      capability: GIT_TRANSPORT,
      supports: [
        GIT_TRANSPORT_FEATURES.repositoryList,
        GIT_TRANSPORT_FEATURES.repositoryRead,
        GIT_TRANSPORT_FEATURES.refList,
        GIT_TRANSPORT_FEATURES.fetchHttps,
      ],
      limits: { maxRepositories: this.remotes().length },
      notes: [
        "A bare remote cannot be asked what repositories it holds — this connection serves exactly the remotes configured on it.",
      ],
    };
  }

  async listRepositories(): Promise<Resource<GitRepositoryCore>[]> {
    return Promise.all(
      this.remotes().map((remote) => this.describe(remote)),
    );
  }

  async findRepository(
    fullName: string,
  ): Promise<Resource<GitRepositoryCore> | null> {
    // Accept either the natural key or the clone URL the operator typed —
    // both name the same thing, and only one of them is memorable.
    const remote = this.remotes().find(
      (candidate) =>
        candidate.fullName === fullName ||
        candidate.url === fullName ||
        candidate.url.replace(/\.git$/, "") === fullName.replace(/\.git$/, ""),
    );
    if (!remote) return null;
    return this.describe(remote);
  }

  async getRepository(
    repository: ResourceUrn,
  ): Promise<Resource<GitRepositoryCore>> {
    const fullName = this.providerIdOf(repository);
    const remote = this.remoteFullNamed(fullName);
    return this.describe(remote);
  }

  async listRefs(repository: ResourceUrn): Promise<GitRef[]> {
    const remote = this.remoteFullNamed(this.providerIdOf(repository));
    return parseRefAdvertisement(
      await this.client.advertise(refAdvertisementUrl(remote.url)),
    );
  }

  async remoteFor(repository: ResourceUrn): Promise<GitRemote> {
    const remote = this.remoteFullNamed(this.providerIdOf(repository));
    return {
      url: remote.url,
      refsUrl: refAdvertisementUrl(remote.url),
      headers: this.client.headers(),
    };
  }

  private remoteFullNamed(fullName: string): ConfiguredRemote {
    const remote = this.remotes().find(
      (candidate) => candidate.fullName === fullName,
    );
    if (!remote) {
      throw new NotFoundError(
        `${fullName} is not one of this connection's configured remotes`,
      );
    }
    return remote;
  }

  /**
   * One wire round-trip per repository: the advertisement is both the
   * reachability check and the only source of a default branch.
   */
  private async describe(
    remote: ConfiguredRemote,
  ): Promise<Resource<GitRepositoryCore>> {
    const body = await this.client.advertise(refAdvertisementUrl(remote.url));
    const refs = parseRefAdvertisement(body);
    const symref = defaultBranchFrom(body);
    const branches = refs.filter((ref) => ref.kind === "branch");
    const defaultBranch =
      symref ??
      branches.find((ref) => ref.shortName === "main")?.shortName ??
      branches.find((ref) => ref.shortName === "master")?.shortName ??
      branches[0]?.shortName ??
      null;

    return {
      urn: makeUrn({
        accountId: this.ctx.accountId,
        capability: GIT_TRANSPORT,
        resourceType: GIT_TRANSPORT_RESOURCE.repository,
        providerResourceId: remote.fullName,
      }),
      core: {
        fullName: remote.fullName,
        owner: remote.owner,
        name: remote.name,
        defaultBranch,
        cloneUrl: remote.url,
        // A bare remote discloses nothing about who may read it. Saying
        // "public" here would be a reassurance nobody checked.
        visibility: "unknown",
        description: null,
        webUrl: null,
        archived: false,
        lastPushedAt: null,
      },
      ext: {},
      raw: { refs, advertisement: body },
      meta: {
        accountId: this.ctx.accountId,
        connectorId: GIT_REMOTE_ID,
        fetchedAt: new Date(this.ctx.clock.now()).toISOString(),
      },
    };
  }

  private providerIdOf(urn: ResourceUrn): string {
    const parsed = parseUrn(urn);
    if (parsed.accountId !== this.ctx.accountId) {
      throw new ValidationError(
        `URN ${urn} belongs to account ${parsed.accountId}, not ${this.ctx.accountId}`,
      );
    }
    if (parsed.capability !== GIT_TRANSPORT) {
      throw new ValidationError(`URN ${urn} is not a git_transport resource`);
    }
    if (parsed.resourceType !== GIT_TRANSPORT_RESOURCE.repository) {
      throw new UnsupportedError(
        `git_transport addresses repositories, not ${parsed.resourceType}`,
      );
    }
    return parsed.providerResourceId;
  }
}
