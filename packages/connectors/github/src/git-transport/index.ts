/**
 * GitHub's git_transport implementation.
 *
 * Discovery uses the REST API because that is the only way to answer "what
 * can this credential reach"; everything after discovery — refs, fetch —
 * goes over the Git wire protocol, which is why the capability is T1 and
 * why a bare remote can implement the same contract.
 */

import {
  NotFoundError,
  type CapabilityDeclaration,
  type InstanceContext,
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
  parseRefAdvertisement,
  refAdvertisementUrl,
} from "@trusplex/capability-git-transport";
import type { GitHubClient } from "../core/client.js";
import {
  splitFullName,
  toCore,
  toExtensions,
  type GitHubRepository,
} from "./mapping.js";

export const GITHUB_ID = asConnectorId("github");

export class GitHubGitTransport implements GitTransportCapability {
  private readonly ctx: InstanceContext;
  private readonly client: GitHubClient;

  constructor(ctx: InstanceContext, client: GitHubClient) {
    this.ctx = ctx;
    this.client = client;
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
      limits: {},
      notes: [
        "Push is not declared: Trusplex reads repositories, and declaring a verb it never exercises would be a promise nothing keeps.",
      ],
    };
  }

  async listRepositories(): Promise<Resource<GitRepositoryCore>[]> {
    const { results } = await this.client.paginate<GitHubRepository>(
      "/user/repos",
      {
        affiliation: "owner,collaborator,organization_member",
        sort: "full_name",
      },
    );
    return results.map((repository) => this.envelope(repository));
  }

  async findRepository(
    fullName: string,
  ): Promise<Resource<GitRepositoryCore> | null> {
    const parts = splitFullName(fullName);
    if (!parts) return null;
    try {
      const { body } = await this.client.request<GitHubRepository>(
        `/repos/${parts.owner}/${parts.name}`,
      );
      return this.envelope(body);
    } catch (error) {
      if (error instanceof NotFoundError) return null;
      throw error;
    }
  }

  async getRepository(
    repository: ResourceUrn,
  ): Promise<Resource<GitRepositoryCore>> {
    const fullName = this.providerIdOf(repository);
    const found = await this.findRepository(fullName);
    if (!found) {
      throw new NotFoundError(
        `No repository ${fullName} reachable from this connection`,
      );
    }
    return found;
  }

  async listRefs(repository: ResourceUrn): Promise<GitRef[]> {
    const remote = await this.remoteFor(repository);
    const body = await this.client.gitFetch(remote.refsUrl);
    return parseRefAdvertisement(body);
  }

  async remoteFor(repository: ResourceUrn): Promise<GitRemote> {
    const fullName = this.providerIdOf(repository);
    const parts = splitFullName(fullName);
    if (!parts) {
      throw new ValidationError(`Not a GitHub repository name: ${fullName}`);
    }
    const url = `${this.client.webBaseUrl}/${parts.owner}/${parts.name}.git`;
    return {
      url,
      refsUrl: refAdvertisementUrl(url),
      headers: this.client.gitHeaders(),
    };
  }

  /**
   * A URN minted by another account must never be executed against this
   * one (spec §7.3) — the check that makes multi-account safe by
   * construction rather than by care.
   */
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

  private envelope(repository: GitHubRepository): Resource<GitRepositoryCore> {
    const core = toCore(repository);
    return {
      urn: makeUrn({
        accountId: this.ctx.accountId,
        capability: GIT_TRANSPORT,
        resourceType: GIT_TRANSPORT_RESOURCE.repository,
        providerResourceId: core.fullName,
      }),
      core,
      ext: toExtensions(repository),
      raw: repository,
      meta: {
        accountId: this.ctx.accountId,
        connectorId: GITHUB_ID,
        fetchedAt: new Date(this.ctx.clock.now()).toISOString(),
      },
    };
  }
}
