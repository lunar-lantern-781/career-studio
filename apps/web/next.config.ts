import type { NextConfig } from "next";

// The browser only ever talks to this origin; /api/* is proxied to the API (ADR 0005).
const apiUrl = process.env.CAREERSTUDIO_API_URL ?? "http://localhost:5280";

// What a page of this site may load and talk to: itself and nothing else. It is the second line of defence should
// a script ever get into a page: such a script could not pull in code from another site, send what it reads to
// another site with a request, post a form elsewhere, or be framed.
// Two allowances keep it from being a strict policy, and both are needed today:
// - 'unsafe-inline' for scripts: the framework writes small inline scripts into each page to start it up, and
//   allowing only those (by a per-request nonce) would mean every page is built on request instead of once.
// - 'unsafe-eval': the lessons run the learner's own code in a sandboxed frame and worker, which take this
//   page's policy, and the development server needs it.
// blob: is for the file previews and that sandbox's worker; data: for small inline images and fonts.
const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "frame-src 'self' blob:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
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
  // Flow v2 (Sprint 04): the app has four places (Today, Jobs, Prepare, Me). Every older address keeps working for good, because links to them
  // are out in morning emails, Gmail drafts and bookmarks. These are permanent redirects (308) to fixed paths on this site: nothing here
  // takes a destination from the request, so none of them can send anyone to another site. The query string travels with the request, and the
  // browser carries a "#..." on to where it is sent unless the destination names its own.
  async redirects() {
    return [
      { source: "/home", destination: "/today", permanent: true },
      { source: "/find-jobs", destination: "/jobs/search", permanent: true },
      { source: "/find-jobs/:id", destination: "/jobs/search/:id", permanent: true },
      // Google's return after connecting Gmail is the Email settings; every other use of the address is the tab of My jobs.
      { source: "/job-emails", has: [{ type: "query", key: "gmail" }], destination: "/me/email", permanent: true },
      { source: "/job-emails", destination: "/jobs#email", permanent: true },
      { source: "/interview-prep", destination: "/prepare", permanent: true },
      { source: "/learn", destination: "/prepare/learn", permanent: true },
      { source: "/learn/:path*", destination: "/prepare/learn/:path*", permanent: true },
      { source: "/network", destination: "/me/people", permanent: true },
      { source: "/portfolio", destination: "/me/portfolio", permanent: true },
      { source: "/profile", destination: "/me/profile", permanent: true },
      { source: "/resumes", destination: "/me/resumes", permanent: true },
      { source: "/resumes/:path*", destination: "/me/resumes/:path*", permanent: true },
      { source: "/settings", destination: "/me/account", permanent: true },
    ];
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default config;
