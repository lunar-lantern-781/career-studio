import "./playwright.quick.env";
import { devices, defineConfig } from "@playwright/test";
import quick from "./playwright.quick.config";

// Sprint 05 UX run of the journeys (e2e/journeys/*.journey.ts) on the quick servers (web 4111, API 5291, database CareerStudio_E2E_quick).
// Same projects as playwright.ux.config.ts (desktop 1440x900, phone 390x844), same recorder. One run at a time: it uses the quick ports.
export default defineConfig({
  ...quick,
  testDir: "./e2e/journeys",
  testMatch: /.*\.journey\.ts/,
  workers: 1,
  fullyParallel: false,
  timeout: 120_000,
  expect: { timeout: 10_000 },
  use: { baseURL: "http://127.0.0.1:4111", trace: "off" },
  outputDir: "./test-results-ux5",
  projects: [
    { name: "setup", testMatch: /.*\.uxsetup\.ts/ },
    { name: "desktop", dependencies: ["setup"], use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, storageState: "../../.squadwright/tmp/ux2/auth.json" } },
    { name: "mobile", dependencies: ["setup"], use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 }, hasTouch: true, storageState: "../../.squadwright/tmp/ux2/auth.json" } },
  ],
});
