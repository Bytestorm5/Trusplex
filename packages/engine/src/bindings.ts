/**
 * Projects and capability bindings (spec §8.6). A project may bind several
 * accounts to one capability — two Cloudflare accounts holding different
 * (or the same!) zones is normal, not an edge case.
 */

import {
  type AccountId,
  type Capability,
  type ConnectorId,
  ConflictError,
  NotFoundError,
  type ProjectId,
  type ResourceUrn,
  ValidationError,
  asProjectId,
} from "@trusplex/kernel";
import type { CapabilityBinding } from "@trusplex/registry";
import type { StateStore } from "./store/state-store.js";
import { ulid } from "./store/ulid.js";

const PROJECTS = "projects";
const BINDINGS = "capability_bindings";

/**
 * Where a project came from. A project based on a repository carries the
 * connection it was imported through, because "Bytestorm5/Trusplex" alone
 * is ambiguous the moment two Git connections exist — the same path can be
 * served by a personal GitHub account, a client organisation, and a
 * self-hosted mirror.
 */
export interface GitProjectSource {
  kind: "git_repository";
  accountId: AccountId;
  connectorId: ConnectorId;
  /** The repository's URN — names its account by construction (spec §7.3). */
  urn: ResourceUrn;
  /** `Bytestorm5/Trusplex`, as the host spells it. */
  fullName: string;
  defaultBranch: string | null;
  cloneUrl: string;
  webUrl: string | null;
  visibility: string;
  /** When the repository metadata was last read from the host. */
  syncedAt: string;
}

export type ProjectSource = GitProjectSource;

export interface ProjectRow {
  id: ProjectId;
  /**
   * The operator-facing key, unique across the deployment. Repository
   * projects are `<connection slug>/<repo full name>` —
   * `GitHub1/Bytestorm5/Trusplex`.
   */
  key: string;
  name: string;
  /** null for the workspace project that exists before anything is imported. */
  source: ProjectSource | null;
  createdAt: string;
}

export class BindingService {
  private readonly store: StateStore;

  constructor(store: StateStore) {
    this.store = store;
  }

  listProjects(): ProjectRow[] {
    return this.store.read<ProjectRow>(PROJECTS);
  }

  getProject(projectId: ProjectId): ProjectRow {
    const project = this.listProjects().find((row) => row.id === projectId);
    if (!project) throw new NotFoundError(`No project ${projectId}`);
    return project;
  }

  projectByKey(key: string): ProjectRow | null {
    return (
      this.listProjects().find(
        (row) => row.key.toLowerCase() === key.toLowerCase(),
      ) ?? null
    );
  }

  /** Repository-backed projects, newest first. */
  repositoryProjects(): ProjectRow[] {
    return this.listProjects()
      .filter((row) => row.source?.kind === "git_repository")
      .reverse();
  }

  async ensureDefaultProject(): Promise<ProjectRow> {
    const existing = this.listProjects();
    if (existing.length > 0) return existing[0]!;
    const project: ProjectRow = {
      id: asProjectId(`proj_${ulid()}`),
      key: "default",
      name: "default",
      source: null,
      createdAt: new Date().toISOString(),
    };
    await this.store.update<ProjectRow>(PROJECTS, (rows) =>
      rows.length > 0 ? { rows } : { rows: [project] },
    );
    return this.listProjects()[0]!;
  }

  /**
   * Backfill for deployments that predate keys and sources: a project
   * without a key is keyed by its name, which is what it was called before
   * anything else could be imported.
   */
  async backfillProjectKeys(): Promise<void> {
    if (this.listProjects().every((row) => typeof row.key === "string" && row.key)) {
      return;
    }
    await this.store.update<ProjectRow>(PROJECTS, (rows) => ({
      rows: rows.map((row) => ({
        ...row,
        key: row.key ?? row.name,
        source: row.source ?? null,
      })),
    }));
  }

  async createProject(input: {
    name: string;
    key?: string;
    source?: ProjectSource | null;
  }): Promise<ProjectRow> {
    const key = (input.key ?? input.name).trim();
    if (key === "") throw new ValidationError("A project needs a key.");
    if (this.projectByKey(key)) {
      throw new ConflictError(`A project keyed ${key} already exists.`);
    }
    const project: ProjectRow = {
      id: asProjectId(`proj_${ulid()}`),
      key,
      name: input.name,
      source: input.source ?? null,
      createdAt: new Date().toISOString(),
    };
    await this.store.update<ProjectRow>(PROJECTS, (rows) => ({
      rows: [...rows, project],
    }));
    return project;
  }

  /** Refresh the cached repository metadata on a project. */
  async updateProjectSource(
    projectId: ProjectId,
    source: ProjectSource,
  ): Promise<ProjectRow> {
    this.getProject(projectId);
    return this.store.update<ProjectRow, ProjectRow>(PROJECTS, (rows) => {
      const next = rows.map((row) =>
        row.id === projectId ? { ...row, source } : row,
      );
      return { rows: next, result: next.find((row) => row.id === projectId)! };
    });
  }

  /** Deletes a project and every binding held against it. */
  async removeProject(projectId: ProjectId): Promise<void> {
    const project = this.getProject(projectId);
    if (project.source === null) {
      throw new ValidationError(
        "The workspace project is not deletable — it is what capability bindings hang off before anything is imported.",
      );
    }
    await this.store.update<ProjectRow>(PROJECTS, (rows) => ({
      rows: rows.filter((row) => row.id !== projectId),
    }));
    await this.store.update<CapabilityBinding & { id: string }>(
      BINDINGS,
      (rows) => ({ rows: rows.filter((row) => row.projectId !== projectId) }),
    );
  }

  bindingsFor(projectId: ProjectId): CapabilityBinding[] {
    return this.store
      .read<CapabilityBinding & { id: string }>(BINDINGS)
      .filter((row) => row.projectId === projectId);
  }

  async bind(input: {
    projectId: ProjectId;
    capability: Capability;
    accountId: AccountId;
    isDefault?: boolean;
  }): Promise<void> {
    this.getProject(input.projectId);
    await this.store.update<CapabilityBinding & { id: string }>(
      BINDINGS,
      (rows) => {
        const withoutDupe = rows.filter(
          (row) =>
            !(
              row.projectId === input.projectId &&
              row.capability === input.capability &&
              row.accountId === input.accountId
            ),
        );
        // A new default demotes any previous default for the capability.
        const demoted = input.isDefault
          ? withoutDupe.map((row) =>
              row.projectId === input.projectId &&
              row.capability === input.capability
                ? { ...row, isDefault: false }
                : row,
            )
          : withoutDupe;
        return {
          rows: [
            ...demoted,
            {
              id: `bind_${ulid()}`,
              projectId: input.projectId,
              capability: input.capability,
              accountId: input.accountId,
              isDefault: input.isDefault ?? false,
            },
          ],
        };
      },
    );
  }

  /** Removes every binding of an account across all projects/capabilities. */
  async unbindAccountEverywhere(accountId: AccountId): Promise<void> {
    await this.store.update<CapabilityBinding & { id: string }>(
      BINDINGS,
      (rows) => ({ rows: rows.filter((row) => row.accountId !== accountId) }),
    );
  }

  async unbind(input: {
    projectId: ProjectId;
    capability: Capability;
    accountId: AccountId;
  }): Promise<void> {
    await this.store.update<CapabilityBinding & { id: string }>(
      BINDINGS,
      (rows) => ({
        rows: rows.filter(
          (row) =>
            !(
              row.projectId === input.projectId &&
              row.capability === input.capability &&
              row.accountId === input.accountId
            ),
        ),
      }),
    );
  }
}
