// Loaded first by playwright.profile.config.ts: its own sign-in file and run id, so it never clashes with the standard run.
import path from "node:path";
process.env.E2E_SIGNED_IN ??= path.join(__dirname, "e2e", ".auth", "user-profile.json");
process.env.E2E_RUN_ID ??= `p${Date.now().toString(36)}`;
