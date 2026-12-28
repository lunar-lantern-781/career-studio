import { expect, test } from "./fixtures";
import { expectNoA11yViolations } from "./helpers";
import { PATH } from "./routes";

test.describe("Your allowances", () => {
  // A fixed place on the clock: midnight UTC is 6:00 PM in Chicago in winter and 7:00 PM in summer.
  test.use({ timezoneId: "America/Chicago" });

  test("shows what the existing endpoints report and says when the limits reset", async ({ page }) => {
    await page.route("**/api/v1/job-search/defaults", (route) =>
      route.fulfill({ json: { configured: true, keywords: null, skillWords: null, location: null, searchesLeftToday: 12, skills: 0, limit: 15 } }));
    await page.route("**/api/v1/network", (route) =>
      route.fulfill({ json: { contacts: 0, remindersDue: 0, messagesThisMonth: 2, aiMessagesLeft: 28, aiEnabled: true, aiMessagesLimit: 30 } }));
    await page.goto(PATH.settings);
    const card = page.getByRole("region", { name: "Your allowances" });
    await expect(card.getByTestId("allowance-searches")).toHaveText("Job searches: 3 of 15 used today");
    await expect(card.getByTestId("allowance-ai")).toHaveText(/^AI runs: \d+ of \d+ used today$/);
    await expect(card.getByTestId("allowance-network")).toHaveText("Network messages: 2 of 30 used this month");
    await expect(card).toContainText(/Daily limits start again at [67]:00 PM your time\. The monthly one starts again at the start of each month\./);
    await expectNoA11yViolations(page);
  });

  test("says what is left when a server does not report the limit", async ({ page }) => {
    await page.route("**/api/v1/job-search/defaults", (route) =>
      route.fulfill({ json: { configured: true, keywords: null, skillWords: null, location: null, searchesLeftToday: 12, skills: 0 } }));
    await page.goto(PATH.settings);
    await expect(page.getByTestId("allowance-searches")).toHaveText("Job searches: 12 left today");
  });

  test("leaves out a line whose service is not set up here", async ({ page }) => {
    await page.route("**/api/v1/job-search/defaults", (route) =>
      route.fulfill({ json: { configured: false, keywords: null, skillWords: null, location: null, searchesLeftToday: 0, skills: 0 } }));
    await page.route("**/api/v1/network", (route) => route.fulfill({ status: 500, json: { status: 500, title: "No" } }));
    await page.goto(PATH.settings);
    const card = page.getByRole("region", { name: "Your allowances" });
    await expect(card.getByTestId("allowance-ai")).toBeVisible();
    await expect(card.getByTestId("allowance-searches")).toHaveCount(0);
    await expect(card.getByTestId("allowance-network")).toHaveCount(0);
  });

  test("the tailor form says how many AI runs are left before the button is pressed", async ({ page }) => {
    await page.route("**/api/v1/ai-budget", (route) => route.fulfill({ json: { limit: 50, used: 8, remaining: 42, resetsAt: "2026-12-16T00:00:00Z" } }));
    await page.goto(PATH.jobs);
    const open = page.getByRole("button", { name: "Tailor a resume" });
    if (await page.getByLabel("Job title").isHidden()) await open.click();
    await expect(page.getByTestId("ai-runs-left")).toHaveText(/^42 of 50 AI runs left today\./);
  });
});
