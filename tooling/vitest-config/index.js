/**
 * Shared Vitest defaults. Packages spread this into their own
 * `vitest.config.ts` so conventions (test locations, environment) stay
 * uniform across the workspace.
 */
export const sharedTestConfig = {
  environment: "node",
  include: ["test/**/*.test.ts", "src/**/*.test.ts"],
  passWithNoTests: false,
  restoreMocks: true,
};
