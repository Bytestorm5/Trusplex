import { defineConfig } from "vitest/config";
import { sharedTestConfig } from "@trusplex/vitest-config";

export default defineConfig({ test: { ...sharedTestConfig, testTimeout: 20_000 } });
