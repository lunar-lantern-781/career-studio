import { defineConfig, devices } from "@playwright/test";
import path from "node:path";

// E2E runs its own API (port 5281, database CareerStudio_E2E) and web build (port 4101),
// so it never touches development data. Requires: docker compose -f infra/docker-compose.yml up -d sql
const repo = path.resolve(__dirname, "../..");
const API_PORT = 5281;
const WEB_PORT = 4101;
const sql =
  process.env.CAREERSTUDIO_TEST_SQL ??
  "Server=localhost,14350;User Id=sa;Password=CareerStudio_dev_1!;TrustServerCertificate=True;Encrypt=True";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [["list"]],
  timeout: 30_000,
  expect: { timeout: 7_000 },
  use: {
    baseURL: `http://127.0.0.1:${WEB_PORT}`,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1360, height: 900 } } }],
  webServer: [
    {
      command: `"${repo}/scripts/dotnet" run --project "${repo}/src/CareerStudio.Api" --no-launch-profile`,
      url: `http://127.0.0.1:${API_PORT}/health/ready`,
      timeout: 180_000,
      reuseExistingServer: false,
      env: {
        ASPNETCORE_ENVIRONMENT: "Development",
        ASPNETCORE_URLS: `http://127.0.0.1:${API_PORT}`,
        ConnectionStrings__CareerStudio: `${sql};Database=CareerStudio_E2E`,
        Storage__RootPath: path.join(repo, ".data", "e2e-artifacts"),
        RateLimit__PermitsPerMinute: "100000",
        // Browser tests must never call the real AI provider, even when a developer key is in user secrets.
        OpenAI__ApiKey: "",
        RateLimit__ImportsPerMinute: "100000",
      },
    },
    {
      command: `npx next build && npx next start --hostname 127.0.0.1 --port ${WEB_PORT}`,
      url: `http://127.0.0.1:${WEB_PORT}/resumes`,
      timeout: 240_000,
      reuseExistingServer: false,
      env: {
        CAREERSTUDIO_API_URL: `http://127.0.0.1:${API_PORT}`,
        CAREERSTUDIO_DIST_DIR: ".next-e2e",
      },
    },
  ],
});
