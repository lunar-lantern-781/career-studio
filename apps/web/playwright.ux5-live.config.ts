import "./playwright.quick.env";
import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// Sprint 05 UX run: the same specs as playwright.quick.config.ts, against servers that are already running on web 4111 / API 5291
// (started with e2e/journeys/start-ux.sh, UX_API_PORT=5291 UX_WEB_PORT=4111 UX_DB=CareerStudio_E2E_ux5). No server of its own.
export default defineConfig({
  ...base,
  outputDir: "./test-results-ux5-live",
  use: { ...base.use, baseURL: "http://127.0.0.1:4111" },
  webServer: undefined,
});
