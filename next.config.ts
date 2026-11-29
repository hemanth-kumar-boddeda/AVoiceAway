import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // postgres.js must stay a runtime require so the standalone trace keeps it intact.
  serverExternalPackages: ["postgres"],
  // Phase 7: baseline headers. HSTS is ignored by browsers over plain http, so it only acts behind HTTPS.
  // Microphone is allowed for this site only. No CSP yet: Next's inline scripts need nonces (add before a public launch).
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Same-origin only: the /experience presentation embeds the elder and caregiver screens, nothing else may frame this app.
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "Permissions-Policy", value: "microphone=(self), camera=(), geolocation=()" },
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
        ],
      },
    ];
  },
};

export default nextConfig;
