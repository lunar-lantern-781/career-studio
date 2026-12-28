import { expect, test } from "./fixtures";
import { expectNoA11yViolations } from "./helpers";
import { PATH } from "./routes";

// Run with LEGAL=on (see playwright.trust.config.ts): the switch is read when the web app is built.
test.describe("legal pages while the switch is on", () => {
  test("privacy renders, says what is sent to OpenAI per feature, states the owner's facts and Google's Limited Use, and can be indexed", async ({ page }) => {
    const response = await page.goto("/privacy");
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1, name: "Privacy" })).toBeVisible();
    // Published (owner decision, 2026-12-17): search engines and Google's reviewers may read it.
    await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
    const main = page.getByRole("main");
    await expect(main.getByText("Reading a resume you upload:")).toBeVisible();
    await expect(main.getByText(/Not your name, contact details or your own current company/)).toBeVisible();
    await expect(main.getByText(/Not sent: your name, email, phone, location and links/)).toBeVisible();
    await expect(main.getByText(/Not your resume summary, standing answers, name or contact/)).toBeVisible();
    await expect(main.getByText(/signatures and quoted replies/)).toBeVisible();
    await expect(main.getByText("Writing lessons (the site owner only):")).toBeVisible();
    // The owner's approved wording (2026-12-27).
    await expect(main.getByText(/OpenAI is asked not to store these requests, except those for finding jobs by meaning, where that setting is not used\./)).toBeVisible();
    await expect(main.getByRole("listitem").filter({ hasText: "Finding jobs by meaning:" })).toContainText("only its title is sent, with any email address, phone number or link taken out. Its description, your notes and the recruiter's details are not sent.");
    await expect(main.getByText(/gmail\.readonly/)).toBeVisible();
    await expect(main.getByText(/gmail\.compose/)).toBeVisible();
    // (Changed on purpose, final wording check X7: no stored export files exist any more, so the 30-day link sentence is gone.)
    await expect(main.getByText(/Files you download are made when you ask for them and are not kept/)).toBeVisible();
    await expect(main.getByText(/backups age out after 14 days/)).toBeVisible();
    await expect(main.getByText(/Requests by email are done within 30 days/)).toBeVisible();
    await expect(main.getByText(/December 28, 2026/)).toBeVisible();
    await expect(main.getByRole("link", { name: "Google API Services User Data Policy" })).toHaveAttribute("href", "https://developers.google.com/terms/api-services-user-data-policy");
    await expect(main.getByText(/including the Limited Use requirements/)).toBeVisible();
    // No fact is left to be filled in.
    await expect(main.locator("mark.legal-placeholder")).toHaveCount(0);
    await expect(main).not.toContainText("[");
    await expectNoA11yViolations(page);
  });

  test("terms and about render, can be indexed, and have no fact left to fill in", async ({ page }) => {
    for (const [path, heading] of [["/terms", "Terms"], ["/about", "About Career Studio"]] as const) {
      expect((await page.goto(path))?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
      await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
      await expect(page.locator("mark.legal-placeholder")).toHaveCount(0);
      await expectNoA11yViolations(page);
    }
  });

  test("the footer is on pages and links to Privacy, Terms, Contact and About", async ({ page }) => {
    await page.goto(PATH.today);
    const footer = page.getByTestId("site-footer");
    await expect(footer).toBeVisible();
    await expect(footer.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
    await expect(footer.getByRole("link", { name: "Terms" })).toHaveAttribute("href", "/terms");
    await expect(footer.getByRole("link", { name: "Contact" })).toHaveAttribute("href", "mailto:support@scoutzo.app");
    await expect(footer.getByRole("link", { name: "About" })).toHaveAttribute("href", "/about");
    await expect(footer).toContainText("© 2026 Scoutzo. Made in Dallas, TX.");
    await expectNoA11yViolations(page);
    await footer.getByRole("link", { name: "Terms" }).click();
    await expect(page).toHaveURL(/\/terms$/);
  });

  test("a signed-out visitor can read them", async ({ browser }) => {
    const context = await browser.newContext({ baseURL: "http://127.0.0.1:4104" });
    const page = await context.newPage();
    await page.goto("/privacy");
    await expect(page.getByRole("heading", { level: 1, name: "Privacy" })).toBeVisible();
    await expect(page).toHaveURL(/\/privacy$/);
    await context.close();
  });
});
