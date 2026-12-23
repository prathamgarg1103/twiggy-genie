import type { NextConfig } from "next";

const config: NextConfig = {
  // PGlite ships a WASM binary that must be loaded from node_modules, not bundled.
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
};

export default config;
