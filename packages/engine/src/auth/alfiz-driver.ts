/**
 * Alfiz StorageDriver over the engine's JSON store. `memoryDriver()` is
 * explicitly non-durable and "a store that vanishes comes back MORE
 * permissive than it went away" (Alfiz storage docs) — revokes and
 * deactivations must survive restarts, so grants live here with everything
 * else.
 */

import type {
  AccessRequest,
  AuditEvent,
  CatalogDocument,
  GrantRow,
  RevokeRow,
  RoleRecord,
  UserGroup,
} from "@alfiz/core";
import type {
  AuditFilter,
  GrantFilter,
  RequestStorageFilter,
  RevokeFilter,
  StorageDriver,
  StoredUser,
} from "@alfiz/application";
import type { StateStore } from "../store/state-store.js";

const T = {
  grants: "alfiz_grants",
  revokes: "alfiz_revokes",
  roles: "alfiz_roles",
  groups: "alfiz_groups",
  users: "alfiz_users",
  requests: "alfiz_requests",
  catalog: "alfiz_catalog",
  audit: "alfiz_audit",
} as const;

interface CatalogRow {
  version: number;
  document: CatalogDocument;
  publishedAt?: number;
}

export function jsonStorageDriver(store: StateStore): StorageDriver {
  return {
    durable: true,
    driverName: "trusplex-json",

    async insertGrant(row: GrantRow) {
      await store.update<GrantRow>(T.grants, (rows) => ({ rows: [...rows, row] }));
    },
    async deleteGrant(id: string) {
      return store.update<GrantRow, GrantRow | null>(T.grants, (rows) => {
        const found = rows.find((r) => r.id === id) ?? null;
        return { rows: rows.filter((r) => r.id !== id), result: found };
      });
    },
    async listGrants(filter?: GrantFilter) {
      let rows = store.read<GrantRow>(T.grants);
      if (filter?.subjects) {
        const subjects = new Set(filter.subjects);
        rows = rows.filter((r) => subjects.has(r.subject));
      }
      if (filter?.subject) rows = rows.filter((r) => r.subject === filter.subject);
      if (filter?.scope) rows = rows.filter((r) => r.scope === filter.scope);
      if (filter?.roleId) rows = rows.filter((r) => r.roleId === filter.roleId);
      return rows;
    },
    async countGrants(filter?: GrantFilter) {
      return (await this.listGrants(filter)).length;
    },

    async insertRevoke(row: RevokeRow) {
      await store.update<RevokeRow>(T.revokes, (rows) => ({ rows: [...rows, row] }));
    },
    async deleteRevoke(id: string) {
      return store.update<RevokeRow, RevokeRow | null>(T.revokes, (rows) => {
        const found = rows.find((r) => r.id === id) ?? null;
        return { rows: rows.filter((r) => r.id !== id), result: found };
      });
    },
    async listRevokes(filter?: RevokeFilter) {
      let rows = store.read<RevokeRow>(T.revokes);
      if (filter?.userId) rows = rows.filter((r) => r.userId === filter.userId);
      if (filter?.scope) rows = rows.filter((r) => r.scope === filter.scope);
      return rows;
    },

    async upsertRole(role: RoleRecord) {
      await store.update<RoleRecord>(T.roles, (rows) => ({
        rows: [...rows.filter((r) => r.id !== role.id), role],
      }));
    },
    async getRole(id: string) {
      return store.read<RoleRecord>(T.roles).find((r) => r.id === id) ?? null;
    },
    async listRoles() {
      return store.read<RoleRecord>(T.roles);
    },
    async deleteRole(id: string) {
      await store.update<RoleRecord>(T.roles, (rows) => ({
        rows: rows.filter((r) => r.id !== id),
      }));
    },

    async upsertGroup(group: UserGroup) {
      await store.update<UserGroup>(T.groups, (rows) => ({
        rows: [...rows.filter((g) => g.id !== group.id), group],
      }));
    },
    async getGroup(id: string) {
      return store.read<UserGroup>(T.groups).find((g) => g.id === id) ?? null;
    },
    async listGroups() {
      return store.read<UserGroup>(T.groups);
    },
    async deleteGroup(id: string) {
      await store.update<UserGroup>(T.groups, (rows) => ({
        rows: rows.filter((g) => g.id !== id),
      }));
    },

    async getUser(userId: string) {
      return (
        store.read<StoredUser>(T.users).find((u) => u.userId === userId) ?? null
      );
    },
    async upsertUser(user: StoredUser) {
      await store.update<StoredUser>(T.users, (rows) => ({
        rows: [...rows.filter((u) => u.userId !== user.userId), user],
      }));
    },
    async deleteUser(userId: string) {
      await store.update<StoredUser>(T.users, (rows) => ({
        rows: rows.filter((u) => u.userId !== userId),
      }));
    },
    async listUsers() {
      return store.read<StoredUser>(T.users);
    },
    async listUsersInGroup(groupId: string) {
      return store
        .read<StoredUser>(T.users)
        .filter((u) => u.groupIds.includes(groupId))
        .map((u) => u.userId);
    },

    async insertRequest(request: AccessRequest) {
      await store.update<AccessRequest>(T.requests, (rows) => ({
        rows: [...rows, request],
      }));
    },
    async updateRequest(request: AccessRequest) {
      await store.update<AccessRequest>(T.requests, (rows) => ({
        rows: rows.map((r) => (r.id === request.id ? request : r)),
      }));
    },
    async getRequest(id: string) {
      return store.read<AccessRequest>(T.requests).find((r) => r.id === id) ?? null;
    },
    async listRequests(filter?: RequestStorageFilter) {
      let rows = store.read<AccessRequest>(T.requests);
      if (filter?.state) rows = rows.filter((r) => r.state === filter.state);
      if (filter?.requesterUserId)
        rows = rows.filter((r) => r.requesterUserId === filter.requesterUserId);
      return rows;
    },

    async putCatalog(version: number, document: CatalogDocument, publishedAt?: number) {
      await store.update<CatalogRow>(T.catalog, (rows) => ({
        rows: [
          ...rows.filter((r) => r.version !== version),
          { version, document, ...(publishedAt !== undefined ? { publishedAt } : {}) },
        ],
      }));
    },
    async getCatalog() {
      const rows = store.read<CatalogRow>(T.catalog);
      if (rows.length === 0) return null;
      const head = rows.reduce((a, b) => (a.version >= b.version ? a : b));
      return { version: head.version, document: head.document };
    },

    async appendAudit(event: AuditEvent) {
      await store.update<AuditEvent>(T.audit, (rows) => ({
        rows: [...rows, event],
      }));
    },
    async listAudit(filter?: AuditFilter) {
      let rows = store.read<AuditEvent>(T.audit);
      if (filter?.target) rows = rows.filter((e) => e.target === filter.target);
      if (filter?.actor) rows = rows.filter((e) => e.actor === filter.actor);
      if (filter?.action) rows = rows.filter((e) => e.action === filter.action);
      if (filter?.from !== undefined) rows = rows.filter((e) => e.at >= filter.from!);
      if (filter?.to !== undefined) rows = rows.filter((e) => e.at < filter.to!);
      rows = [...rows].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
      const limit = filter?.limit ?? 100;
      if (filter?.cursor) {
        const { at, id } = filter.cursor;
        rows = rows.filter((e) => e.at > at || (e.at === at && e.id > id));
        return rows.slice(0, limit);
      }
      return rows.slice(-limit);
    },

    async runExclusive<T2>(key: string, fn: () => Promise<T2>) {
      return store.runExclusive(`alfiz:${key}`, fn);
    },
  };
}
