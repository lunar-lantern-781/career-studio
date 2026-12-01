import type { NextConfig } from "next";

// The browser only ever talks to this origin; /api/* is proxied to the API (ADR 0005).
const apiUrl = process.env.CAREERSTUDIO_API_URL ?? "http://localhost:5280";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Standalone output is only for the container image; `next start` (used by E2E) needs the default.
  output: process.env.CAREERSTUDIO_STANDALONE === "1" ? "standalone" : undefined,
  distDir: process.env.CAREERSTUDIO_DIST_DIR ?? ".next",
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiUrl}/api/:path*` }];
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default config;
