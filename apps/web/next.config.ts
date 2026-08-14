import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@trusplex/ui"],
  // The engine is server-only Node code (node:sqlite, pg, node:crypto) —
  // keep it and pg external so the bundler never touches them.
  serverExternalPackages: ["@trusplex/engine", "pg"],
  outputFileTracingRoot: path.join(import.meta.dirname, "../../"),
};

export default nextConfig;
