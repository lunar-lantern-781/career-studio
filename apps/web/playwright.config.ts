import { defineConfig, devices } from "@playwright/test";
import path from "node:path";

// E2E runs its own API (port 5281, database CareerStudio_E2E) and web build (port 4101),
// so it never touches development data. Requires: docker compose -f infra/docker-compose.yml up -d sql
process.env.E2E_RUN_ID ??= Date.now().toString(36);
const repo = path.resolve(__dirname, "../..");
const API_PORT = 5281;
const WEB_PORT = 4101;
const sql =
  process.env.CAREERSTUDIO_TEST_SQL ??
  "Server=localhost,14350;User Id=sa;Password=CareerStudio_dev_1!;TrustServerCertificate=True;Encrypt=True";

// A derived config (another port, its own database) sets E2E_SIGNED_IN so it never overwrites the standard run's sign-in file.
export const SIGNED_IN = process.env.E2E_SIGNED_IN ?? path.join(__dirname, "e2e", ".auth", "user.json");

export default defineConfig({
  testDir: "./e2e",
  // legal-on.spec.ts needs the web app built with NEXT_PUBLIC_LEGAL_PAGES=on, which the standard build is not; it runs from
  // playwright.trust.config.ts (LEGAL=on). The off-switch spec (legal-off.spec.ts) runs here.
  testIgnore: /legal-on\.spec\.ts/,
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
  // The API runs with real sign-in. One account is made (or signed in to) first, and every test starts
  // already signed in to it; the tests of sign-in itself start signed out.
  projects: [
    { name: "setup", testMatch: /.*\.setup\.ts/ },
    {
      name: "chromium",
      dependencies: ["setup"],
      use: { ...devices["Desktop Chrome"], viewport: { width: 1360, height: 900 }, storageState: SIGNED_IN },
    },
  ],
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
        JobSearch__ApiKey: "",
        // Jobs read from employers' boards are off here, whatever the development settings say: nothing in these
        // tests may depend on what a real board happened to list.
        JobInventory__Enabled: "false",
        // Finding jobs by meaning sends text to OpenAI: never from browser tests, whatever the development settings say.
        JobSemantic__Enabled: "false",
        CodeRunner__ApiKey: "",
        // Nor send real email.
        ZeptoMail__ApiKey: "",
        // Nor reach Google with a developer's registration, or accept mail or a morning run from outside.
        Gmail__ClientId: "",
        Gmail__ClientSecret: "",
        Mail__InboundSecret: "",
        Mail__RunSecret: "",
        Mail__TokenKey: "",
        RateLimit__ImportsPerMinute: "100000",
        RateLimit__AuthPerMinute: "100000",
        Auth__Mode: "Accounts",
        // Every test run starts free tries from this one machine.
        Guests__PerAddressPerDay: "100000",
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
