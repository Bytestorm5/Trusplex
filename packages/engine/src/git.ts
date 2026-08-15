/**
 * Git connections and the projects that come from them.
 *
 * A Git connection is where repositories are pulled from, and a connected
 * repository IS a project. Projects are therefore keyed by the connection
 * they came through — `GitHub1/Bytestorm5/Trusplex`, not
 * `Bytestorm5/Trusplex` — because a bare repository path collides the
 * moment a second Git connection exists, and silently importing the wrong
 * client's repository is the project-level version of writing to the wrong
 * client's zone (spec §8.6).
 *
 * Discovery deliberately does NOT go through capability binding: bindings
 * attach an account to a project, and this is the code that creates
 * projects in the first place. Every operation here is addressed by an
 * explicit account or by a URN, so the ambiguity rule has nothing to
 * resolve.
 */

import {
  type AccountId,
  NotFoundError,
  type ProjectId,
  type Resource,
  ValidationError,
  isTrusplexError,
} from "@trusplex/kernel";
import {
  GIT_TRANSPORT,
  type GitRef,
  type GitRepositoryCore,
  type GitTransportCapability,
} from "@trusplex/capability-git-transport";
import type { AccountService, ProviderAccountRow } from "./accounts.js";
import type { AccountRuntimeInfo, InstancePool } from "./instances.js";
import type { BindingService, ProjectRow } from "./bindings.js";
import type { AuditLog } from "./audit.js";
import { type AuthContext, type Authorizer, actorOf } from "./types.js";

/** A connection that serves git_transport, as the dashboard renders it. */
export interface GitConnectionSummary {
  accountId: AccountId;
  connectorId: string;
  label: string;
  slug: string;
  status: ProviderAccountRow["status"];
}

/** What one connection answered when asked for its repositories. */
export interface RepositoryListing {
  connection: GitConnectionSummary;
  repositories: Resource<GitRepositoryCore>[];
  /** Non-null when the connection could not be read — never a silent empty list. */
  error: string | null;
}

export interface ImportedProject {
  project: ProjectRow;
  /** True when the repository was already a project and nothing changed. */
  alreadyImported: boolean;
}

export class GitService {
  private readonly accounts: AccountService;
  private readonly pool: InstancePool;
  private readonly bindings: BindingService;
  private readonly audit: AuditLog;
  private readonly authorizer: Authorizer;

  constructor(options: {
    accounts: AccountService;
    pool: InstancePool;
    bindings: BindingService;
    audit: AuditLog;
    authorizer: Authorizer;
  }) {
    this.accounts = options.accounts;
    this.pool = options.pool;
    this.bindings = options.bindings;
    this.audit = options.audit;
    this.authorizer = options.authorizer;
  }

  /** Every connection serving git_transport, disabled ones included. */
  connections(): ProviderAccountRow[] {
    return this.accounts
      .list()
      .filter((account) => account.enabledCapabilities.includes(GIT_TRANSPORT));
  }

  /**
   * Repositories reachable through each Git connection. A connection that
   * fails reports its error rather than contributing nothing: "no
   * repositories" and "the token expired" must not look the same.
   */
  async listRepositories(
    auth: AuthContext,
    options: { accountId?: AccountId } = {},
  ): Promise<RepositoryListing[]> {
    await this.authorizer.require(auth, "trusplex.projects.read");
    const connections = this.connections().filter(
      (account) => !options.accountId || account.id === options.accountId,
    );
    return Promise.all(
      connections.map(async (account) => {
        const connection = summarise(account);
        if (account.status !== "active") {
          return {
            connection,
            repositories: [],
            error: `Connection is ${account.status}.`,
          };
        }
        try {
          return {
            connection,
            repositories: await this.gitOf(account).listRepositories(),
            error: null,
          };
        } catch (error) {
          return { connection, repositories: [], error: reason(error) };
        }
      }),
    );
  }

  /**
   * Turn repositories into projects. Idempotent per repository: importing
   * one twice is a no-op, not a duplicate project.
   */
  async importRepositories(
    auth: AuthContext,
    input: { accountId: AccountId; fullNames: readonly string[] },
  ): Promise<ImportedProject[]> {
    await this.authorizer.require(auth, "trusplex.projects.manage");
    const account = this.accounts.get(input.accountId);
    if (!account.enabledCapabilities.includes(GIT_TRANSPORT)) {
      throw new ValidationError(
        `${account.label} is not serving git_transport — tick the capability on the connection first.`,
      );
    }
    if (input.fullNames.length === 0) {
      throw new ValidationError("Pick at least one repository to import.");
    }

    const git = this.gitOf(account);
    const imported: ImportedProject[] = [];
    for (const fullName of input.fullNames) {
      const repository = await git.findRepository(fullName);
      if (!repository) {
        throw new NotFoundError(
          `${account.label} cannot reach a repository called ${fullName}.`,
        );
      }
      const key = projectKeyOf(account.slug, repository.core.fullName);
      const existing = this.bindings.projectByKey(key);
      if (existing) {
        imported.push({ project: existing, alreadyImported: true });
        continue;
      }
      const project = await this.bindings.createProject({
        name: repository.core.name,
        key,
        source: {
          kind: "git_repository",
          accountId: account.id,
          connectorId: account.connectorId,
          urn: repository.urn,
          fullName: repository.core.fullName,
          defaultBranch: repository.core.defaultBranch,
          cloneUrl: repository.core.cloneUrl,
          webUrl: repository.core.webUrl,
          visibility: repository.core.visibility,
          syncedAt: new Date().toISOString(),
        },
      });
      await this.audit.append({
        actor: actorOf(auth),
        action: "project.import",
        accountId: account.id,
        connectorId: account.connectorId,
        capability: GIT_TRANSPORT,
        urn: repository.urn,
        diff: { before: null, after: { key, repository: repository.core.fullName } },
        linkedWrites: [],
        note: `Imported ${repository.core.fullName} from ${account.label} as ${key}`,
      });
      imported.push({ project, alreadyImported: false });
    }
    return imported;
  }

  /** Re-read a project's repository metadata from its host. */
  async syncProject(auth: AuthContext, projectId: ProjectId): Promise<ProjectRow> {
    await this.authorizer.require(auth, "trusplex.projects.manage");
    const { project, account, source } = this.repositoryProject(projectId);
    const repository = await this.gitOf(account).getRepository(source.urn);
    return this.bindings.updateProjectSource(project.id, {
      ...source,
      fullName: repository.core.fullName,
      defaultBranch: repository.core.defaultBranch,
      cloneUrl: repository.core.cloneUrl,
      webUrl: repository.core.webUrl,
      visibility: repository.core.visibility,
      syncedAt: new Date().toISOString(),
    });
  }

  /** Branches and tags, straight off the wire protocol. */
  async listRefs(auth: AuthContext, projectId: ProjectId): Promise<GitRef[]> {
    await this.authorizer.require(auth, "trusplex.projects.read");
    const { account, source } = this.repositoryProject(projectId);
    return this.gitOf(account).listRefs(source.urn);
  }

  async removeProject(auth: AuthContext, projectId: ProjectId): Promise<void> {
    await this.authorizer.require(auth, "trusplex.projects.manage");
    const project = this.bindings.getProject(projectId);
    await this.bindings.removeProject(projectId);
    await this.audit.append({
      actor: actorOf(auth),
      action: "project.remove",
      accountId: project.source?.accountId ?? null,
      connectorId: project.source?.connectorId ?? null,
      capability: project.source ? GIT_TRANSPORT : null,
      urn: project.source?.urn ?? null,
      diff: { before: { key: project.key }, after: null },
      linkedWrites: [],
      note: `Removed project ${project.key}. The repository itself is untouched.`,
    });
  }

  /** The project plus the connection it came through, or a clear error. */
  private repositoryProject(projectId: ProjectId): {
    project: ProjectRow;
    account: ProviderAccountRow;
    source: Extract<
      NonNullable<ProjectRow["source"]>,
      { kind: "git_repository" }
    >;
  } {
    const project = this.bindings.getProject(projectId);
    if (project.source?.kind !== "git_repository") {
      throw new ValidationError(`Project ${project.key} is not based on a repository.`);
    }
    return {
      project,
      account: this.accounts.get(project.source.accountId),
      source: project.source,
    };
  }

  private gitOf(account: ProviderAccountRow): GitTransportCapability {
    const info: AccountRuntimeInfo = {
      accountId: account.id,
      connectorId: account.connectorId,
      credentials: this.accounts.credentialsOf(account),
      config: account.config,
      fingerprint: account.fingerprint,
    };
    return this.pool.capabilityFor<GitTransportCapability>(info, GIT_TRANSPORT);
  }
}

/** `GitHub1` + `Bytestorm5/Trusplex` → `GitHub1/Bytestorm5/Trusplex`. */
export const projectKeyOf = (slug: string, fullName: string): string =>
  `${slug}/${fullName}`;

const summarise = (account: ProviderAccountRow): GitConnectionSummary => ({
  accountId: account.id,
  connectorId: account.connectorId as string,
  label: account.label,
  slug: account.slug,
  status: account.status,
});

/**
 * A connection-level failure reaches the UI as prose. Kernel errors carry
 * a message written for a human; anything else is a bug and says so.
 */
const reason = (error: unknown): string => {
  if (isTrusplexError(error)) return error.message;
  return error instanceof Error ? error.message : String(error);
};
