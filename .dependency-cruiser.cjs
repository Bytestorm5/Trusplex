/**
 * Layering enforcement (spec §3, §10). Dependencies point downward only:
 *
 *   apps → engine → registry → { connectors, services } → capabilities → kernel
 *
 * The load-bearing rule: a connector (or in-house service — same layer, same
 * rules) may import `kernel` and the capability packages it implements, and
 * NOTHING else in the workspace. This is what keeps extraction (spec §11) a
 * file move rather than a rewrite. CI runs `pnpm depcruise` and blocks merge.
 */

module.exports = {
  options: {
    doNotFollow: { path: "node_modules" },
    tsPreCompilationDeps: true,
    exclude: { path: "\\.(test|spec)\\.ts$|/test/|/dist/|/\\.next/" },
  },
  forbidden: [
    {
      name: "kernel-depends-on-nothing",
      comment:
        "kernel has zero runtime dependencies inside the workspace (spec §5).",
      severity: "error",
      from: { path: "^packages/kernel/src" },
      to: { path: "^(packages|apps|tooling)/", pathNot: "^packages/kernel/" },
    },
    {
      name: "capabilities-only-kernel",
      comment:
        "Capability packages depend on kernel and zod. Nothing else in the workspace (spec §6).",
      severity: "error",
      from: { path: "^packages/capabilities/[^/]+/src" },
      to: {
        path: "^(packages|apps)/",
        pathNot: "^packages/(kernel|capabilities)/",
      },
    },
    {
      name: "capability-no-sibling-capability",
      comment:
        "A capability package may not import another capability package — contracts stay independent (spec §6).",
      severity: "error",
      from: { path: "^packages/capabilities/([^/]+)/src" },
      to: {
        path: "^packages/capabilities/",
        pathNot: "^packages/capabilities/$1/",
      },
    },
    {
      name: "connector-imports-kernel-and-own-capabilities-only",
      comment:
        "A connector may import kernel, the capability packages it implements, and its own files — nothing else in the workspace. Never engine, never the database, never a secret store (spec §3).",
      severity: "error",
      from: { path: "^packages/connectors/([^/]+)/src" },
      to: {
        path: "^(packages|apps)/",
        pathNot: [
          "^packages/(kernel|capabilities)/",
          "^packages/connectors/$1/",
        ],
      },
    },
    {
      name: "service-imports-kernel-and-own-capabilities-only",
      comment:
        "In-house services sit at the connector layer and obey the same rule — the registry cannot tell the difference (spec §3).",
      severity: "error",
      from: { path: "^packages/services/([^/]+)/src" },
      to: {
        path: "^(packages|apps)/",
        pathNot: [
          "^packages/(kernel|capabilities)/",
          "^packages/services/$1/",
        ],
      },
    },
    {
      name: "no-sibling-capability-imports-inside-connector",
      comment:
        "src/<capability>/** may import src/core/** and its own capability package; it may NOT import a sibling capability directory. Cross-capability coupling is a declared linked write in manifest.ts, resolved by the engine (spec §7.2).",
      severity: "error",
      from: {
        path: "^packages/connectors/[^/]+/src/(?!core/)([^/]+)/",
      },
      to: {
        path: "^packages/connectors/[^/]+/src/(?!core/|index\\.ts$|manifest\\.ts$)[^/]+/",
        pathNot: "^packages/connectors/[^/]+/src/$1/",
      },
    },
    {
      name: "registry-below-engine",
      comment: "registry may not import engine or apps (spec §3).",
      severity: "error",
      from: { path: "^packages/registry/src" },
      to: { path: "^(packages/engine|apps)/" },
    },
    {
      name: "engine-not-into-apps",
      comment: "engine may not import apps (spec §3).",
      severity: "error",
      from: { path: "^packages/engine/src" },
      to: { path: "^apps/" },
    },
    {
      name: "ui-is-a-leaf",
      comment:
        "packages/ui holds shared presentation primitives only — no engine, registry, connector, or capability imports.",
      severity: "error",
      from: { path: "^packages/ui/src" },
      to: { path: "^packages/(engine|registry|connectors|services|capabilities)/" },
    },
    {
      name: "apps-call-engine-not-below",
      comment:
        "Apps call into engine (and ui/kernel types) and do nothing else — no direct connector construction, no registry poking (spec §9.1).",
      severity: "error",
      from: { path: "^apps/[^/]+/(src|app|lib)/" },
      to: { path: "^packages/(connectors|services|registry|capabilities)/" },
    },
    {
      name: "no-circular",
      severity: "error",
      from: {},
      to: { circular: true },
    },
  ],
};
