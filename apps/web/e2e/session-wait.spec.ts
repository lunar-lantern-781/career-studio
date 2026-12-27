import { expect, test } from "./fixtures";
import { PATH, barLink } from "./routes";

// The session is asked for once. A place pressed before the answer waits for it, but only briefly: if the call fails or is very slow the link
// works as a normal link, and a press that is waiting is dropped by any other navigation (Sprint 04b, last review, A1).

const slowSession = (page: import("@playwright/test").Page, ms: number) =>
  page.route("**/api/v1/auth/session", async (route) => {
    await new Promise((r) => setTimeout(r, ms));
    await route.continue();
  });

test.describe("A place pressed before the server has said who is there", () => {
  test("a failed session call: Jobs, Prepare and Me work as normal links", async ({ page }) => {
    await page.route("**/api/v1/auth/session", (route) => route.abort());
    await page.goto(PATH.today);
    await barLink(page, "jobs").first().click();
    await expect(page).toHaveURL(/\/jobs$/, { timeout: 6_000 });
    await barLink(page, "prepare").first().click();
    await expect(page).toHaveURL(/\/prepare/, { timeout: 6_000 });
  });

  test("a failed session call: on a phone Me works too", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.route("**/api/v1/auth/session", (route) => route.abort());
    await page.goto(PATH.today);
    await barLink(page, "me").first().click();
    await expect(page).toHaveURL(/\/me$/, { timeout: 6_000 });
  });

  test("a very slow session call: after about 3 seconds the press goes where the link points", async ({ page }) => {
    await slowSession(page, 12_000);
    await page.goto(PATH.today, { waitUntil: "domcontentloaded" });
    await barLink(page, "jobs").first().click();
    await expect(page).toHaveURL(/\/jobs$/, { timeout: 7_000 });
  });

  test("Jobs, then Today: nobody is pulled to Jobs later", async ({ page }) => {
    await slowSession(page, 5_000);
    await page.goto(PATH.prepare, { waitUntil: "domcontentloaded" });
    await barLink(page, "jobs").first().click();
    await barLink(page, "today").first().click();
    await expect(page).toHaveURL(/\/today$/);
    await page.waitForTimeout(6_500); // past the answer and past the 3 seconds
    await expect(page).toHaveURL(/\/today$/);
  });

  test("Jobs, then the logo", async ({ page }) => {
    await slowSession(page, 5_000);
    await page.goto(PATH.prepare, { waitUntil: "domcontentloaded" });
    await barLink(page, "jobs").first().click();
    await page.getByRole("banner").getByRole("link", { name: /go to the start page/ }).click();
    await expect(page).toHaveURL(/\/today$/);
    await page.waitForTimeout(6_500);
    await expect(page).toHaveURL(/\/today$/);
  });

  test("Jobs, then Back: the page before stays", async ({ page }) => {
    await slowSession(page, 5_000);
    await page.goto(PATH.prepare, { waitUntil: "domcontentloaded" });
    await barLink(page, "today").first().click();
    await expect(page).toHaveURL(/\/today$/);
    await barLink(page, "jobs").first().click();
    await page.goBack();
    await expect(page).toHaveURL(/\/prepare/);
    await page.waitForTimeout(6_500);
    await expect(page).toHaveURL(/\/prepare/);
  });
});
