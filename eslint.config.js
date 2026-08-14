/**
 * Root ESLint flat config. Packages are linted from the repo root so the
 * layer-specific overlays (spec §10) apply by path, not by per-package
 * opt-in — enforcement that must be adopted to be skipped is enforcement
 * that decays on connector two.
 */
import { base, noProcessEnv, connectorRules } from "@trusplex/eslint-config";

export default [
  ...base,
  {
    ignores: [
      "**/dist/**",
      "**/.next/**",
      "**/node_modules/**",
      ".claude/**",
      "**/*.d.ts",
      ".dependency-cruiser.cjs",
    ],
  },
  // packages/** never read process.env (spec §10)
  {
    ...noProcessEnv,
    files: ["packages/*/src/**/*.ts", "packages/*/*/src/**/*.ts"],
  },
  // connectors and in-house services: no module state, no ambient clock (spec §8.1, §10)
  {
    ...connectorRules,
    files: [
      "packages/connectors/*/src/**/*.ts",
      "packages/services/*/src/**/*.ts",
    ],
  },
];
