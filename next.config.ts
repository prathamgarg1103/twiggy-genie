import type { NextConfig } from "next";

const config: NextConfig = {
  // PGlite ships a WASM binary that must be loaded from node_modules, not bundled.
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  // Otherwise `next dev` writes an AGENTS.md of its own into the repository.
  agentRules: false,
  experimental: { agentUpgrade: false },
  devIndicators: false,
};

export default config;
