/**
 * Projects and capability bindings (spec §8.6). A project may bind several
 * accounts to one capability — two Cloudflare accounts holding different
 * (or the same!) zones is normal, not an edge case.
 */

import {
  type AccountId,
  type Capability,
  NotFoundError,
  type ProjectId,
  asProjectId,
} from "@trusplex/kernel";
import type { CapabilityBinding } from "@trusplex/registry";
import type { StateStore } from "./store/state-store.js";
import { ulid } from "./store/ulid.js";

const PROJECTS = "projects";
const BINDINGS = "capability_bindings";

export interface ProjectRow {
  id: ProjectId;
  name: string;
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

  async ensureDefaultProject(): Promise<ProjectRow> {
    const existing = this.listProjects();
    if (existing.length > 0) return existing[0]!;
    const project: ProjectRow = {
      id: asProjectId(`proj_${ulid()}`),
      name: "default",
      createdAt: new Date().toISOString(),
    };
    await this.store.update<ProjectRow>(PROJECTS, (rows) =>
      rows.length > 0 ? { rows } : { rows: [project] },
    );
    return this.listProjects()[0]!;
  }

  async createProject(name: string): Promise<ProjectRow> {
    const project: ProjectRow = {
      id: asProjectId(`proj_${ulid()}`),
      name,
      createdAt: new Date().toISOString(),
    };
    await this.store.update<ProjectRow>(PROJECTS, (rows) => ({
      rows: [...rows, project],
    }));
    return project;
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
