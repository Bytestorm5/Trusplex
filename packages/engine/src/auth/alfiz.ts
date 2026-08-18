/**
 * Alfiz wiring: the permission catalog, the application (standalone org
 * root over our JSON storage driver), the typed client, and the seeded
 * roles. Permissions live in code beside what they gate — publishing and
 * role composition come with Alfiz for free once more teams exist
 * (https://www.alfiz.dev).
 */

import { defineCatalog, createAlfizClient, parentPointerResolver } from "@alfiz/core";
import { createApplication } from "@alfiz/application";
import type { StateStore } from "../store/state-store.js";
import { jsonStorageDriver } from "./alfiz-driver.js";

export const ORG_SCOPE = "trusplex.org:root";
export const projectScope = (projectId: string) => `trusplex.project:${projectId}`;

export const catalog = defineCatalog({
  namespaces: ["trusplex"],
  permissions: {
    "trusplex.accounts.read": { scopes: ["trusplex.org"] },
    "trusplex.accounts.manage": { scopes: ["trusplex.org"] },
    "trusplex.bindings.manage": { scopes: ["trusplex.org", "trusplex.project"] },
    "trusplex.projects.read": { scopes: ["trusplex.org", "trusplex.project"] },
    "trusplex.projects.manage": {
      destructive: true,
      scopes: ["trusplex.org", "trusplex.project"],
    },
    "trusplex.dns.read": { scopes: ["trusplex.org", "trusplex.project"] },
    "trusplex.dns.write": { scopes: ["trusplex.org", "trusplex.project"] },
    "trusplex.dns.delete": {
      destructive: true,
      scopes: ["trusplex.org", "trusplex.project"],
    },
    "trusplex.domains.search": { scopes: ["trusplex.org", "trusplex.project"] },
    "trusplex.domains.register": {
      destructive: true,
      scopes: ["trusplex.org", "trusplex.project"],
    },
    "trusplex.monitoring.read": { scopes: ["trusplex.org", "trusplex.project"] },
    "trusplex.monitoring.write": { scopes: ["trusplex.org", "trusplex.project"] },
    "trusplex.deployments.read": { scopes: ["trusplex.org", "trusplex.project"] },
    "trusplex.deployments.write": { scopes: ["trusplex.org", "trusplex.project"] },
    // Moving production traffic; some release moves have no inverse (§5.4).
    "trusplex.deployments.release": {
      destructive: true,
      scopes: ["trusplex.org", "trusplex.project"],
    },
    "trusplex.audit.read": { scopes: ["trusplex.org"] },
    "trusplex.users.manage": { scopes: ["trusplex.org"] },
    "trusplex.auth.manage": { scopes: ["trusplex.org"] },
  },
  scopeTypes: {
    "trusplex.org": { parent: null },
    "trusplex.project": { parent: "trusplex.org" },
  },
});

export type TrusplexCatalog = typeof catalog;

/** Well-known role ids — seeded by id so infra and UI agree on identity. */
export const ROLES = {
  admin: "role_admin",
  operator: "role_operator",
  viewer: "role_viewer",
} as const;

export function createAlfiz(store: StateStore) {
  const app = createApplication({
    catalog,
    storage: jsonStorageDriver(store),
    // Every project hangs off the org root — checks at project scope walk up.
    ancestry: parentPointerResolver((scope) =>
      scope.startsWith("trusplex.project:") ? ORG_SCOPE : null,
    ),
  });
  const client = createAlfizClient({ catalog, provider: app });
  return { app, client };
}

export type AlfizRuntime = ReturnType<typeof createAlfiz>;

/** Idempotent role seeding. */
export async function seedRoles(app: AlfizRuntime["app"]): Promise<void> {
  const provenance = { kind: "system", note: "engine boot seed" } as const;
  const wanted: Array<{ id: string; name: string; description: string; patterns: string[] }> = [
    {
      id: ROLES.admin,
      name: "Admin",
      description: "Full control, including user, access, and connection management.",
      patterns: ["trusplex.*", "alfiz_internal.*"],
    },
    {
      id: ROLES.operator,
      name: "Operator",
      description:
        "Day-to-day web operations: DNS, domain search and registration, deployments, and the projects repositories are imported into.",
      patterns: [
        "trusplex.dns.*",
        "trusplex.domains.*",
        "trusplex.projects.*",
        "trusplex.monitoring.*",
        "trusplex.deployments.*",
        "trusplex.accounts.read",
        "trusplex.audit.read",
      ],
    },
    {
      id: ROLES.viewer,
      name: "Viewer",
      description: "Read-only, plus domain search.",
      patterns: [
        "trusplex.dns.read",
        "trusplex.accounts.read",
        "trusplex.audit.read",
        "trusplex.domains.search",
        "trusplex.projects.read",
        "trusplex.monitoring.read",
        "trusplex.deployments.read",
      ],
    },
  ];
  const existing = new Map(
    (await app.listRoles()).map((role) => [role.id, role]),
  );
  for (const role of wanted) {
    const current = existing.get(role.id);
    if (!current) {
      await app.createRole(
        {
          id: role.id,
          name: role.name,
          description: role.description,
          patterns: role.patterns,
        },
        provenance,
      );
      continue;
    }
    // The seeded roles are ours, not the operator's, so their patterns are
    // reconciled rather than left frozen at whatever the first boot wrote:
    // a new capability would otherwise be invisible to every existing
    // deployment's Operators until someone edited three roles by hand.
    const same =
      current.patterns.length === role.patterns.length &&
      role.patterns.every((pattern) => current.patterns.includes(pattern));
    if (!same) {
      await app.updateRole(
        role.id,
        { description: role.description, patterns: role.patterns },
        provenance,
      );
    }
  }
}
