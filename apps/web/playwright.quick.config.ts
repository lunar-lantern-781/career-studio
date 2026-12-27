import "./playwright.quick.env";
import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// The Today quick actions run (Sprint 04b, story 1): web 4111, API 5291, its own database (CareerStudio_E2E_quick) and build folder
// (.next-quick), so it never touches the shared E2E setup. Secrets are blanked exactly as in playwright.config.ts (its env is reused).
const WEB = 4111;
const API = 5291;

const servers = (base.webServer as { command: string; url: string; env: Record<string, string> }[]).map((s) =>
  // The API server is the one that answers the health check (found by that, not by its place in the list).
  s.url.includes("/health/ready")
    ? {
        ...s,
        url: `http://127.0.0.1:${API}/health/ready`,
        reuseExistingServer: false,
        env: {
          ...s.env,
          ASPNETCORE_URLS: `http://127.0.0.1:${API}`,
          ConnectionStrings__CareerStudio: s.env.ConnectionStrings__CareerStudio!.replace("CareerStudio_E2E", "CareerStudio_E2E_quick"),
          Storage__RootPath: s.env.Storage__RootPath!.replace("e2e-artifacts", "e2e-artifacts-quick"),
        },
      }
    : {
        ...s,
        command: `npx next build && npx next start --hostname 127.0.0.1 --port ${WEB}`,
        url: `http://127.0.0.1:${WEB}/resumes`,
        reuseExistingServer: false,
        env: { ...s.env, CAREERSTUDIO_API_URL: `http://127.0.0.1:${API}`, CAREERSTUDIO_DIST_DIR: ".next-quick" },
      },
);

export default defineConfig({
  ...base,
  // Its own results folder: Playwright empties it at the start of a run, and the worker sign-in files are written there.
  outputDir: "./test-results-quick",
  use: { ...base.use, baseURL: `http://127.0.0.1:${WEB}` },
  webServer: servers as never,
});
