import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // postgres.js must stay a runtime require so the standalone trace keeps it intact.
  serverExternalPackages: ["postgres"],
};

export default nextConfig;
