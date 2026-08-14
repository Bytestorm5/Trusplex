import js from "@eslint/js";
import tseslint from "typescript-eslint";

/**
 * Base config for every workspace package.
 */
export const base = tseslint.config(
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    ignores: ["dist/**", ".next/**", "node_modules/**", "next-env.d.ts"],
  },
  {
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { prefer: "type-imports", fixStyle: "inline-type-imports" },
      ],
    },
  },
);

/**
 * Overlay for all `packages/**` source: configuration comes in through
 * factory options, never the process environment (spec §10).
 */
export const noProcessEnv = {
  files: ["src/**/*.ts", "src/**/*.tsx"],
  rules: {
    "no-restricted-properties": [
      "error",
      {
        object: "process",
        property: "env",
        message:
          "packages/** must not read process.env — accept configuration through factory options (spec §10). Only apps/* read the environment.",
      },
    ],
  },
};

/**
 * Overlay for connector and service packages (spec §8.1, §10):
 * - no module-level mutable state (top-level let/var);
 * - no ambient time — the clock is injected via InstanceContext;
 * - no Math.random — randomness, like time, must be deterministic in tests.
 */
export const connectorRules = {
  files: ["src/**/*.ts"],
  rules: {
    "no-restricted-syntax": [
      "error",
      {
        selector: "Program > VariableDeclaration[kind='let']",
        message:
          "No module-level mutable state in connectors/services — everything mutable lives on the instance returned by create() (spec §8.1).",
      },
      {
        selector: "Program > VariableDeclaration[kind='var']",
        message:
          "No module-level mutable state in connectors/services — everything mutable lives on the instance returned by create() (spec §8.1).",
      },
      {
        selector:
          "CallExpression[callee.object.name='Date'][callee.property.name='now']",
        message:
          "No Date.now() in connectors/services — use the injected ctx.clock (spec §10).",
      },
      {
        selector: "NewExpression[callee.name='Date'][arguments.length=0]",
        message:
          "No zero-argument new Date() in connectors/services — use the injected ctx.clock (spec §10).",
      },
      {
        selector:
          "CallExpression[callee.object.name='Math'][callee.property.name='random']",
        message:
          "No Math.random() in connectors/services — derive randomness from injected context so recorded-fixture tests stay deterministic.",
      },
    ],
  },
};

export default base;
