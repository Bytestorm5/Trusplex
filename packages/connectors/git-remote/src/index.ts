/**
 * The Custom Git remote factory (spec §8.1). A pure factory: called once
 * per Provider Account per process. Two connections pointing at two
 * self-hosted servers share nothing.
 */

import {
  type CapabilityDeclaration,
  type Capability,
  type Connector,
  type ConnectorInstance,
  type InstanceContext,
  UnsupportedError,
} from "@trusplex/kernel";
import { GIT_TRANSPORT } from "@trusplex/capability-git-transport";
import { GitRemoteClient } from "./core/client.js";
import { identifyRemotes } from "./core/identify.js";
import { BareGitTransport } from "./git-transport/index.js";
import { gitRemoteManifest } from "./manifest.js";

class GitRemoteInstance implements ConnectorInstance {
  readonly connectorId = gitRemoteManifest.id;
  readonly accountId;
  private readonly client: GitRemoteClient;
  private readonly git: BareGitTransport;
  private fingerprint: string | null | undefined;

  constructor(ctx: InstanceContext) {
    this.accountId = ctx.accountId;
    this.client = new GitRemoteClient(ctx);
    this.git = new BareGitTransport(ctx, this.client);
  }

  async identify(): Promise<string | null> {
    if (this.fingerprint === undefined) {
      this.fingerprint = await identifyRemotes(this.client, this.git.remotes());
    }
    return this.fingerprint;
  }

  async declare(capability: Capability): Promise<CapabilityDeclaration> {
    if (capability === GIT_TRANSPORT) return this.git.declaration();
    throw new UnsupportedError(
      `git-remote does not implement capability ${capability}`,
    );
  }

  capability(capability: Capability): unknown {
    return capability === GIT_TRANSPORT ? this.git : null;
  }
}

export const gitRemote: Connector = {
  id: gitRemoteManifest.id,
  manifest: gitRemoteManifest,
  create: (ctx: InstanceContext): ConnectorInstance =>
    new GitRemoteInstance(ctx),
};

export default gitRemote;
export { gitRemoteManifest } from "./manifest.js";
