import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants.js";

export default function config(phase: string): NextConfig {
  // CLADE_WEB_DIST_DIR builds the static export into another folder (e.g. preview-out), so a verification build never
  // overwrites apps/web/out while the agents are serving it (their CSP script hashes are read from out/ at startup).
  const distDir = process.env.CLADE_WEB_DIST_DIR;
  if (distDir !== undefined && !/^[a-z][a-z0-9-]{0,30}$/.test(distDir)) throw new Error("CLADE_WEB_DIST_DIR must be a simple folder name");
  if (phase !== PHASE_DEVELOPMENT_SERVER) return { output: "export", trailingSlash: true, ...(distDir ? { distDir } : {}) };

  return {
    trailingSlash: true,
    async rewrites() {
      const backend = process.env.CLADE_BACKEND_URL ?? "http://127.0.0.1:4021";
      return [
        { source: "/api/:path*", destination: `${backend}/api/:path*` },
        { source: "/a/:path*", destination: `${backend}/a/:path*` },
      ];
    },
  };
}
