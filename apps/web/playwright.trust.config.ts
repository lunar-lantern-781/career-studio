import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// The trust-pack developer's own run: web 4104, API 5285, its own database (CareerStudio_E2E_trust) and build folder (.next-trust),
// so it never touches the shared E2E setup. Secrets are blanked exactly as in playwright.config.ts (the base config's env is reused).
// LEGAL=on builds with the legal pages switched on (for e2e/legal-on.spec.ts); anything else builds with them off, as shipped.
const WEB = 4104;
const API = 5285;
const legal = process.env.LEGAL === "on";

const servers = (base.webServer as { command: string; url: string; env: Record<string, string> }[]).map((s, i) =>
  i === 0
    ? {
        ...s,
        command: s.command,
        url: `http://127.0.0.1:${API}/health/ready`,
        reuseExistingServer: false,
        env: {
          ...s.env,
          ASPNETCORE_URLS: `http://127.0.0.1:${API}`,
          ConnectionStrings__CareerStudio: s.env.ConnectionStrings__CareerStudio!.replace("CareerStudio_E2E", "CareerStudio_E2E_trust"),
          Storage__RootPath: s.env.Storage__RootPath!.replace("e2e-artifacts", "e2e-artifacts-trust"),
        },
      }
    : {
        ...s,
        command: `npx next build && npx next start --hostname 127.0.0.1 --port ${WEB}`,
        url: `http://127.0.0.1:${WEB}/resumes`,
        reuseExistingServer: false,
        env: { ...s.env, CAREERSTUDIO_API_URL: `http://127.0.0.1:${API}`, CAREERSTUDIO_DIST_DIR: ".next-trust", NEXT_PUBLIC_LEGAL_PAGES: legal ? "on" : "" },
      },
);

export default defineConfig({
  ...base,
  outputDir: "./test-results-trust",
  testIgnore: legal ? undefined : /legal-on\.spec\.ts/,
  testMatch: legal ? /legal-on\.spec\.ts|.*\.setup\.ts/ : undefined,
  use: { ...base.use, baseURL: `http://127.0.0.1:${WEB}` },
  projects: legal
    ? [{ ...base.projects![0]!, testMatch: /.*\.setup\.ts/ }, { ...base.projects![1]!, testMatch: /legal-on\.spec\.ts/ }]
    : base.projects,
  webServer: servers as never,
});
