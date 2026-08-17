/**
 * The GitHub connector factory (spec §8.1). A pure factory: called once per
 * Provider Account per process; the HTTP client and capability
 * implementation live on the returned instance. No module state, no
 * singletons, no process.env — lint-enforced.
 *
 * One operator holding a personal GitHub account and three client
 * organisations is the normal case, and two instances of this connector
 * share nothing.
 */

import {
  type CapabilityDeclaration,
  type Capability,
  type Connector,
  type ConnectorInstance,
  type InstanceContext,
  type StatusHistoryEntry,
  type StatusReport,
  UnsupportedError,
} from "@trusplex/kernel";
import { GIT_TRANSPORT } from "@trusplex/capability-git-transport";
import { GitHubClient } from "./core/client.js";
import { GitHubStatusSource } from "./core/status.js";
import { identifyAccount } from "./core/identify.js";
import { GitHubGitTransport } from "./git-transport/index.js";
import { githubManifest } from "./manifest.js";

class GitHubInstance implements ConnectorInstance {
  readonly connectorId = githubManifest.id;
  readonly accountId;
  private readonly client: GitHubClient;
  private readonly git: GitHubGitTransport;
  private readonly statusSource: GitHubStatusSource;
  private fingerprint: string | null | undefined;

  constructor(ctx: InstanceContext) {
    this.accountId = ctx.accountId;
    this.client = new GitHubClient(ctx);
    this.git = new GitHubGitTransport(ctx, this.client);
    this.statusSource = new GitHubStatusSource(ctx);
  }

  async identify(): Promise<string | null> {
    if (this.fingerprint === undefined) {
      this.fingerprint = await identifyAccount(this.client);
    }
    return this.fingerprint;
  }

  async declare(capability: Capability): Promise<CapabilityDeclaration> {
    if (capability === GIT_TRANSPORT) return this.git.declaration();
    throw new UnsupportedError(
      `github does not implement capability ${capability}`,
    );
  }

  capability(capability: Capability): unknown {
    return capability === GIT_TRANSPORT ? this.git : null;
  }

  /** General status from www.githubstatus.com — no capability narrows it yet. */
  status(): Promise<StatusReport> {
    return this.statusSource.overall();
  }

  statusHistory(): Promise<StatusHistoryEntry[]> {
    return this.statusSource.history();
  }
}

export const github: Connector = {
  id: githubManifest.id,
  manifest: githubManifest,
  create: (ctx: InstanceContext): ConnectorInstance => new GitHubInstance(ctx),
};

export default github;
export { githubManifest } from "./manifest.js";
