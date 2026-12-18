import { expect, test } from "./fixtures";
import { expectNoA11yViolations } from "./helpers";
import { PATH } from "./routes";

// Run with LEGAL=on (see playwright.trust.config.ts): the switch is read when the web app is built.
test.describe("legal pages while the switch is on", () => {
  test("privacy renders, says what is sent to OpenAI per feature, shows placeholders, and is noindex", async ({ page }) => {
    const response = await page.goto("/privacy");
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1, name: "Privacy" })).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    const main = page.getByRole("main");
    await expect(main.getByText("Reading a resume you upload:")).toBeVisible();
    await expect(main.getByText(/Not your name, contact details or your own current company/)).toBeVisible();
    await expect(main.getByText(/Not sent: your name, email, phone, location and links/)).toBeVisible();
    await expect(main.getByText(/Not your resume summary, standing answers, name or contact/)).toBeVisible();
    await expect(main.getByText(/signatures and quoted replies/)).toBeVisible();
    await expect(main.getByText("Writing lessons (the site owner only):")).toBeVisible();
    await expect(main.getByText(/OpenAI is asked not to store any of these requests/)).toBeVisible();
    await expect(main.getByText(/gmail\.readonly/)).toBeVisible();
    await expect(main.getByText(/gmail\.compose/)).toBeVisible();
    await expect(main.getByText("[link expiry days]")).toBeVisible();
    await expect(main.getByText("[deletion days]")).toBeVisible();
    await expect(main.getByText("[date]")).toBeVisible();
    await expectNoA11yViolations(page);
  });

  test("terms and about render and are noindex", async ({ page }) => {
    for (const [path, heading] of [["/terms", "Terms"], ["/about", "About Career Studio"]] as const) {
      expect((await page.goto(path))?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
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
    await expect(footer.getByText("[legal entity name]")).toBeVisible();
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
