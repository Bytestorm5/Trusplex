/**
 * Verb signatures every git_transport implementation must satisfy (spec §6).
 *
 * Addressing: repositories are addressed by URN above the connector layer
 * (spec §7.3). An implementation must reject — with ValidationError — any
 * URN whose accountId is not its own.
 */

import {
  type Capability,
  type Resource,
  type ResourceUrn,
  asCapability,
} from "@trusplex/kernel";
import type { GitRef, GitRemote, GitRepositoryCore } from "./schema.js";

export const GIT_TRANSPORT: Capability = asCapability("git_transport");

/** URN resource types used by this capability. */
export const GIT_TRANSPORT_RESOURCE = {
  repository: "repository",
} as const;

export interface GitTransportCapability {
  /** Every repository this credential can reach, at this account. */
  listRepositories(): Promise<Resource<GitRepositoryCore>[]>;
  /** By URN. NotFoundError when the account cannot see it. */
  getRepository(repository: ResourceUrn): Promise<Resource<GitRepositoryCore>>;
  /**
   * Resolve a repository by its natural key (`owner/name`, or a remote URL
   * for hosts that have no owner concept). Null — never a guess — when this
   * account does not hold it.
   */
  findRepository(fullName: string): Promise<Resource<GitRepositoryCore> | null>;
  /**
   * Branches and tags, read over the Git wire protocol rather than a vendor
   * API: it is the one call that works identically at every host, so it is
   * the one this capability guarantees.
   */
  listRefs(repository: ResourceUrn): Promise<GitRef[]>;
  /**
   * A fetch-ready remote, credentials included. The engine uses it to drive
   * git; nothing persists or renders it.
   */
  remoteFor(repository: ResourceUrn): Promise<GitRemote>;
}
