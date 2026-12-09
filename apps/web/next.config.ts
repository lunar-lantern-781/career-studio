import type { NextConfig } from "next";

// The browser only ever talks to this origin; /api/* is proxied to the API (ADR 0005).
const apiUrl = process.env.CAREERSTUDIO_API_URL ?? "http://localhost:5280";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

// Hosted, the site is only ever served over https: tell browsers to never try plain http for it.
if (process.env.CAREERSTUDIO_HOSTED === "1") {
  securityHeaders.push({ key: "Strict-Transport-Security", value: "max-age=31536000" });
}

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Standalone output is only for the container image; `next start` (used by E2E) needs the default.
  output: process.env.CAREERSTUDIO_STANDALONE === "1" ? "standalone" : undefined,
  distDir: process.env.CAREERSTUDIO_DIST_DIR ?? ".next",
  // AI steps (reading a resume, analysis, tailoring) can take a minute or two. The proxy's default wait is
  // 30 seconds, after which it drops the connection and the browser sees "server unavailable". The API has its
  // own, shorter limit on each AI call, so this is only ever reached if the API itself hangs.
  experimental: { proxyTimeout: 330_000 },
  async rewrites() {
    return [
      { source: "/api/:path*", destination: `${apiUrl}/api/:path*` },
      // The service that receives forwarded mail hands each email over here (ADR 0039). It needs its secret; without
      // one the API answers as if this did not exist. The door that starts the morning run is not passed on: only
      // the scheduler, inside the hosting network, can reach it.
      { source: "/hooks/mail/inbound", destination: `${apiUrl}/hooks/mail/inbound` },
    ];
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default config;
