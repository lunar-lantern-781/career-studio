import { expect, test as setup } from "@playwright/test";
import { SIGNED_IN } from "../playwright.config";

// A fictional account used by every browser test. The test database is kept between runs, so the account
// may already exist: then it is signed in to instead.
export const TEST_ACCOUNT = { email: "browser.tests2@example.test", password: "Correct-horse-9" };
const headers = { "X-CareerStudio-Client": "web" };

setup("sign in as the test account", async ({ request }) => {
  let response = await request.post("/api/v1/auth/register", { headers, data: TEST_ACCOUNT });
  if (response.status() === 409) response = await request.post("/api/v1/auth/sign-in", { headers, data: TEST_ACCOUNT });
  expect(response.status()).toBe(200);
  await request.storageState({ path: SIGNED_IN });

  // The test database is kept between runs and every run makes resumes, so the account would in time reach the
  // number of resumes one account may keep. What earlier runs left is cleared first; each test makes its own.
  for (const status of ["active", "archived"]) {
    for (let round = 0; round < 50; round++) {
      const list = await request.get(`/api/v1/resumes?status=${status}&pageSize=100`);
      expect(list.ok()).toBeTruthy();
      const { items } = (await list.json()) as { items: { id: string }[] };
      if (items.length === 0) break;
      for (let i = 0; i < items.length; i += 10)
        await Promise.all(items.slice(i, i + 10).map((r) => request.delete(`/api/v1/resumes/${r.id}?active=true`, { headers })));
    }
  }
});
