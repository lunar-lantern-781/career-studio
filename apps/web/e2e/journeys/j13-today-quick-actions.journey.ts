import { expect } from "@playwright/test";
import { listing, rec, standInJobSearch, test } from "./ux";
import { PATH } from "../routes";

// Journey 13 (new, Sprint 04b): the tool row on Today (Tailor a resume, Search jobs, Check my email). The first value is Check my email run in place
// (one click, the page does not move); the whole journey also opens Tailor a resume and Search jobs from Today. The mail check is stood in for.
test("today-quick-actions", async ({ page }) => {
  const r = rec(page, "today-quick-actions");
  await page.route("**/api/v1/mail", (route) => route.fulfill({ json: { forwardAddress: null, forwardConfirm: null, gmail: { available: true, connected: true, address: "avery@example.test", checkedAt: new Date(Date.now() - 20 * 60_000).toISOString(), problem: null, canDraft: true, includePromotions: false }, auto: { on: false, minTopStrengths: 1 }, digest: { on: false, hour: 8, timeZone: "UTC" }, canEmail: false, newCount: 0, readByAi: false } }));
  await page.route("**/api/v1/mail/check", (route) => route.fulfill({ json: { checked: 3, found: 1 } }));
  await standInJobSearch(page, [listing("q1"), listing("q2", { title: "Platform Engineer", company: "Fabrikam" })]); // the listings service is blanked on the test copy
  await r.run(async () => {
    await page.goto(PATH.today);
    const tools = page.getByRole("group", { name: "Start something" });
    await expect(tools).toBeVisible();
    await page.waitForTimeout(1200);
    await r.screen("Today with its tool row", tools.getByTestId("tool-search"), tools.getByTestId("tool-search"));
    await r.click(tools.getByTestId("tool-email"), "Check my email (in place)");
    await expect(page.getByTestId("tool-email")).toContainText("Checked just now");
    r.firstValue();
    await r.screen("Today, mail checked in place", tools.getByTestId("tool-search"));
    expect(new URL(page.url()).pathname).toBe(PATH.today);
    await r.click(tools.getByTestId("tool-tailor"), "Tailor a resume");
    await expect(page).toHaveURL(/\/jobs#tailor$/);
    await r.screen("Tailor start (from Today)", page.getByRole("button", { name: "Tailor my resume" }));
    await page.goBack();
    await r.click(page.getByRole("group", { name: "Start something" }).getByTestId("tool-search"), "Search jobs");
    await expect(page).toHaveURL(/\/jobs\/search$/);
    const first = page.getByRole("list", { name: "Jobs found" }).getByRole("listitem").first();
    await expect(first).toBeVisible();
    await page.waitForTimeout(1200);
    await r.screen("Search jobs (from Today)", first.locator(".btn-primary"));
  });
});
