// Loaded first by playwright.back.config.ts: its own sign-in file and run id, so it never clashes with another run.
import path from "node:path";
process.env.E2E_SIGNED_IN ??= path.join(__dirname, "e2e", ".auth", "user-back.json");
process.env.E2E_RUN_ID ??= `b${Date.now().toString(36)}`;
