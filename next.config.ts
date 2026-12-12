import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Lets a second build (tests, experiments) sit beside the running one without overwriting it: NEXT_DIST_DIR=.next-exp npm run build.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  poweredByHeader: false,
  // postgres.js must stay a runtime require so the standalone trace keeps it intact.
  serverExternalPackages: ["postgres"],
  // Phase 7: baseline headers. HSTS is ignored by browsers over plain http, so it only acts behind HTTPS.
  // Microphone is allowed for this site only. No CSP yet: Next's inline scripts need nonces (add before a public launch).
  async headers() {
    return [
      // The service worker must never be served from a stale cache, or an update could not reach the phone.
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }, { key: "Service-Worker-Allowed", value: "/" }] },
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Same-origin only: the /experience presentation embeds the elder and caregiver screens, nothing else may frame this app.
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "same-origin" },
          // Camera and microphone are delegable so a screen recorder's webcam bubble (a browser-extension frame) can show the presenter.
          // The app itself never uses the camera; nothing third-party is embedded, and X-Frame-Options still stops others framing us.
          { key: "Permissions-Policy", value: "microphone=*, camera=*, geolocation=()" },
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
        ],
      },
    ];
  },
};

export default nextConfig;
