import { expect, test } from "@playwright/test";
import { expectNoA11yViolations } from "./helpers";

const headers = { "X-CareerStudio-Client": "web" };

test.describe("Portfolio", () => {
  // Both tests use the one shared test account's portfolio, so they take turns.
  test.describe.configure({ mode: "serial" });
  test.beforeEach(async ({ request }) => {
    // The test account is shared: start from no portfolio.
    await request.delete("/api/v1/portfolio", { headers });
  });

  test("is filled in, previewed, saved, published at its own address, taken down and deleted", async ({ page, browser }) => {
    const slug = `avery-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    await page.goto("/portfolio");
    await expect(page.getByRole("heading", { level: 1, name: "Portfolio" })).toBeVisible();
    const status = page.getByRole("region", { name: /Your portfolio is not saved yet/ });
    await expect(status).toContainText("nothing is public until you publish");

    // What a resume lacks is typed here; the phone number has no box at all.
    await page.getByLabel("Name", { exact: true }).fill("Avery Example");
    await page.getByLabel("What you do, in a line").fill("Senior backend engineer");
    await page.getByLabel(/^Introduction/).fill("I build payment systems.\n\nMost recently a ledger that settles in seconds.");
    await page.getByLabel(/^Email address/).fill("avery@example.com");
    await expect(page.getByLabel("Show my email address on the page")).not.toBeChecked();
    await expect(page.getByLabel(/phone/i)).toHaveCount(0);

    const contact = page.getByRole("region", { name: "Contact and links" });
    await contact.getByRole("button", { name: "Add a link" }).click();
    await contact.getByLabel("What it is").fill("GitHub");
    await contact.getByLabel("Web address").fill("javascript:alert(1)");

    await page.getByLabel("Skills to show, with commas between").fill("C#, SQL Server, Azure");
    const projects = page.getByRole("region", { name: "Projects" });
    await projects.getByRole("button", { name: "Add a project" }).click();
    await projects.getByLabel("Name").fill("Ledger");
    await projects.getByLabel("What it is and what you did").fill("Rebuilt the payments ledger so it settles in seconds.");
    await projects.getByLabel(/^Built with/).fill("C#, SQL Server");
    await projects.getByRole("button", { name: "Add a project" }).click();
    const hidden = projects.getByRole("group", { name: "Project 2" });
    await hidden.getByLabel("Name").fill("Internal tool");
    await page.getByRole("group", { name: "Internal tool" }).getByLabel(/Show on the page/).uncheck();

    await page.getByLabel("Page address").fill(slug);
    await page.getByRole("radio", { name: /Classic/ }).check();
    await expectNoA11yViolations(page);

    // A link that is not a web address is refused, and said where it is; nothing was saved.
    await page.getByRole("button", { name: "Save", exact: true }).click();
    const problems = page.getByRole("alert").filter({ hasText: "needs putting right" });
    await expect(problems).toContainText("Link 1: Enter a web address");
    await expect(problems).toBeFocused();
    await contact.getByLabel("Web address").fill("github.com/avery-example");

    // The preview is the page as a visitor would see it: no hidden project, no email address.
    await page.getByRole("group", { name: "Show" }).getByRole("button", { name: "Preview" }).click();
    const preview = page.getByRole("region", { name: "Preview of the page" });
    await expect(preview.getByRole("heading", { level: 1, name: "Avery Example" })).toBeVisible();
    await expect(preview).toContainText("Rebuilt the payments ledger");
    await expect(preview).not.toContainText("Internal tool");
    await expect(preview).not.toContainText("avery@example.com");
    await expect(preview.getByRole("link", { name: /Email me/ })).toHaveCount(0);
    await page.getByRole("group", { name: "Show" }).getByRole("button", { name: "Edit" }).click();

    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "Saved. It is not public until you publish it." })).toBeVisible();
    await expect(page.getByRole("region", { name: "Your portfolio is saved, and not public" })).toBeVisible();

    // Saved is not public: to a visitor the address is no page at all.
    const visitorContext = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const visitor = await visitorContext.newPage();
    expect((await visitor.goto(`/p/${slug}`))?.status()).toBe(404);
    await expect(visitor.getByRole("heading", { level: 1, name: "This page does not exist" })).toBeVisible();

    // Publishing says exactly what becomes readable, and asks first.
    await page.getByRole("button", { name: "Publish…" }).click();
    const dialog = page.getByRole("dialog", { name: "Publish your portfolio?" });
    await expect(dialog).toContainText(`/p/${slug}`);
    await expect(dialog).toContainText("Search engines are asked not to list it.");
    await expect(dialog).not.toContainText("your email address");
    await dialog.getByRole("button", { name: "Publish", exact: true }).click();
    const live = page.getByRole("region", { name: "Your portfolio is public" });
    await expect(live.getByRole("link", { name: new RegExp(`/p/${slug}$`) })).toBeVisible();

    // The public page, for someone who is not signed in.
    const response = await visitor.goto(`/p/${slug}`);
    expect(response?.status()).toBe(200);
    await expect(visitor).toHaveTitle("Avery Example · Senior backend engineer · Career Studio");
    await expect(visitor.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await expect(visitor.getByRole("heading", { level: 1, name: "Avery Example" })).toBeVisible();
    await expect(visitor.locator("article.pf")).toHaveClass(/pf-classic/);
    await expect(visitor.getByRole("list", { name: "Contact and links" }).getByRole("listitem")).toHaveCount(1);
    const github = visitor.getByRole("link", { name: /GitHub/ });
    await expect(github).toHaveAttribute("href", "https://github.com/avery-example");
    await expect(github).toHaveAttribute("rel", /noopener/);
    await expect(github).toHaveAttribute("target", "_blank");
    await expect(visitor.getByRole("main")).toContainText("Most recently a ledger that settles in seconds.");
    await expect(visitor.getByRole("main")).not.toContainText("Internal tool");
    await expect(visitor.getByRole("main")).not.toContainText("avery@example.com");
    // A visitor is not sent to sign in, and the page stands on its own in the dark and on a phone.
    await expect(visitor).toHaveURL(new RegExp(`/p/${slug}$`));
    await expectNoA11yViolations(visitor);
    await visitor.setViewportSize({ width: 390, height: 800 });
    await visitor.emulateMedia({ colorScheme: "dark" });
    await visitor.reload();
    await expectNoA11yViolations(visitor);
    expect(await visitor.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBeTruthy();

    // Taken down: gone at once for everyone else.
    await live.getByRole("button", { name: "Take it down" }).click();
    await expect(page.getByRole("region", { name: "Your portfolio is saved, and not public" })).toBeVisible();
    expect((await visitor.goto(`/p/${slug}`))?.status()).toBe(404);
    await visitorContext.close();

    // Deleted: back to the start.
    await page.getByRole("button", { name: "Delete portfolio…" }).click();
    await page.getByRole("dialog", { name: "Delete your portfolio?" }).getByRole("button", { name: "Delete portfolio" }).click();
    await expect(page.getByRole("region", { name: /Your portfolio is not saved yet/ })).toBeVisible();
  });

  test("text that looks like markup is shown as text on the public page, and never runs", async ({ page, request, browser }) => {
    const slug = `markup-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const hostile = `<img src=x onerror="window.hostileRan=true"><script>window.hostileRan=true</script>`;
    const saved = await request.put("/api/v1/portfolio", {
      headers,
      data: { slug, design: "modern", content: { name: `Avery ${hostile}`, headline: hostile, about: hostile, skills: [hostile], projects: [{ name: hostile, description: hostile, url: "", technologies: [hostile], shown: true }] } },
    });
    expect(saved.ok()).toBeTruthy();
    expect((await request.post("/api/v1/portfolio/publish", { headers, data: { published: true } })).ok()).toBeTruthy();

    const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const visitor = await context.newPage();
    await visitor.goto(`/p/${slug}`);
    await expect(visitor.getByRole("heading", { level: 1 })).toContainText("<script>");
    await expect(visitor.locator("article.pf img, article.pf script")).toHaveCount(0);
    expect(await visitor.evaluate(() => (window as unknown as { hostileRan?: boolean }).hostileRan ?? false)).toBe(false);
    await context.close();
    void page;
  });
});

test.describe("Portfolio without an account", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("the editor is for accounts: a visitor is sent to sign in, and cannot save one", async ({ page }) => {
    await page.goto("/portfolio");
    await expect(page).toHaveURL(/\/signin\?next=%2Fportfolio$/);
    expect((await page.request.put("/api/v1/portfolio", { headers, data: { slug: "nobody-here", design: "modern", content: { name: "x" } } })).status()).toBe(401);
  });
});
