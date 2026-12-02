import { expect, test as setup } from "@playwright/test";
import { SIGNED_IN } from "../playwright.config";

// A fictional account used by every browser test. The test database is kept between runs, so the account
// may already exist: then it is signed in to instead.
export const TEST_ACCOUNT = { email: "browser.tests@example.test", password: "correct horse battery" };
const headers = { "X-CareerStudio-Client": "web" };

setup("sign in as the test account", async ({ request }) => {
  let response = await request.post("/api/v1/auth/register", { headers, data: TEST_ACCOUNT });
  if (response.status() === 409) response = await request.post("/api/v1/auth/sign-in", { headers, data: TEST_ACCOUNT });
  expect(response.status()).toBe(200);
  await request.storageState({ path: SIGNED_IN });
});
