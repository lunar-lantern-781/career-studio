import { defineConfig, devices } from "@playwright/test";

// Sprint 02 UX test run against an already-running copy (web 4107, API 5287, database CareerStudio_E2E_ux, every secret blanked).
// Start it with .squadwright/tmp/start-ux.sh. Journey files are *.journey.ts so the standard e2e run never picks them up.
export default defineConfig({
  testDir: "./e2e/journeys",
  testMatch: /.*\.journey\.ts/,
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: [["list"]],
  timeout: 120_000,
  expect: { timeout: 10_000 },
  use: { baseURL: `http://127.0.0.1:${process.env.UX_WEB_PORT ?? 4116}`, trace: "off" },
  outputDir: "./test-results-ux",
  projects: [
    { name: "setup", testMatch: /.*\.uxsetup\.ts/ },
    { name: "desktop", dependencies: ["setup"], use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, storageState: "../../.squadwright/tmp/ux2/auth.json" } },
    { name: "mobile", dependencies: ["setup"], use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 }, hasTouch: true, storageState: "../../.squadwright/tmp/ux2/auth.json" } },
  ],
});
