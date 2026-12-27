// Loaded first by playwright.quick.config.ts: its own sign-in file and run id, so it never clashes with another run.
import path from "node:path";
process.env.E2E_SIGNED_IN ??= path.join(__dirname, "e2e", ".auth", "user-quick.json");
process.env.E2E_RUN_ID ??= `q${Date.now().toString(36)}`;
