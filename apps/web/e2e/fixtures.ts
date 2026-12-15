import { expect, test as base } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

export * from "@playwright/test";

/**
 * One account per worker. Specs share nothing in the database except through their own worker's account, so a spec that
 * saves a profile, records lesson progress or creates jobs cannot change what a spec on another worker reads. The account
 * is registered when the worker starts, its signed-in state is saved for the worker, and it is deleted when the worker ends.
 * Specs that need an account with nothing in it call `freshAccount` and use what it returns.
 */
const headers = { "X-CareerStudio-Client": "web" };
const PASSWORD = "Correct-horse-9";
const runId = process.env.E2E_RUN_ID ?? "local";

type Account = { email: string; password: string };

export const test = base.extend<object, { workerAccount: Account; workerStorageState: string }>({
  workerAccount: [
    async ({ playwright }, use, workerInfo) => {
      const baseURL = workerInfo.project.use.baseURL!;
      const account = { email: `browser.tests+w${workerInfo.workerIndex}-${runId}@example.test`, password: PASSWORD };
      const api = await playwright.request.newContext({ baseURL });
      let response = await api.post("/api/v1/auth/register", { headers, data: account });
      if (response.status() === 409) response = await api.post("/api/v1/auth/sign-in", { headers, data: account });
      expect(response.status(), "the worker's own test account is registered").toBe(200);
      // The starting state every spec was written against: a saved base resume (the old shared account had one from the first
      // profile spec onwards). Specs that need an account with nothing saved use `freshAccount`.
      const entry = (id: string, fields: Record<string, string>, bullets: string[]) => ({ id, fields, bullets: bullets.map((text, i) => ({ id: `${id}_b${i}`, text })) });
      const content = {
        schemaVersion: 1,
        contact: { fullName: "Avery Example", email: "avery@example.com", phone: "", location: "", linkedin: "", portfolio: "" },
        sections: [
          { id: "sec_sk", type: "skills", title: "Skills", visible: true, entries: [entry("ent_sk", { name: "Technologies" }, ["C#", "SQL Server", "Docker"])] },
          { id: "sec_exp", type: "experience", title: "Experience", visible: true, entries: [entry("ent_1", { employer: "Northwind", title: "Lead Engineer" }, ["Rebuilt the payments ledger."])] },
        ],
      };
      const seeded = await api.post("/api/v1/profile/base-resume", { headers, data: { content } });
      expect(seeded.ok(), "the worker's account is given a base resume").toBeTruthy();
      const file = path.join(workerInfo.project.outputDir, `.auth-worker-${workerInfo.workerIndex}.json`);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      await api.storageState({ path: file });
      process.env[`E2E_STATE_${workerInfo.workerIndex}`] = file;
      await use(account);
      // Clean up: the account and everything kept for it.
      await api.post("/api/v1/auth/delete-account", { headers, data: { password: PASSWORD } }).catch(() => undefined);
      await api.dispose();
      fs.rmSync(file, { force: true });
    },
    { scope: "worker", auto: true },
  ],
  workerStorageState: [
    async ({ workerAccount }, use, workerInfo) => {
      void workerAccount;
      await use(process.env[`E2E_STATE_${workerInfo.workerIndex}`]!);
    },
    { scope: "worker" },
  ],
  storageState: async ({ workerStorageState }, use) => {
    await use(workerStorageState);
  },
});

/** A brand-new account (nothing saved: no profile, jobs or resumes), signed in on the given context, for specs that need that. */
export async function freshAccount(page: import("@playwright/test").Page, label: string): Promise<Account> {
  const account = { email: `browser.tests+${label}-${runId}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}@example.test`, password: PASSWORD };
  const response = await page.context().request.post("/api/v1/auth/register", { headers, data: account });
  expect(response.status()).toBe(200);
  return account;
}
