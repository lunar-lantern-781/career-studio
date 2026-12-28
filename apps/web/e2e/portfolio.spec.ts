import { expect, test } from "./fixtures";
import { expectNoA11yViolations } from "./helpers";
import { PATH, AT } from "./routes";

const headers = { "X-CareerStudio-Client": "web" };

// An account has one portfolio and these tests share one account, so the whole file takes turns.
test.describe.configure({ mode: "serial" });

test.describe("Portfolio", () => {
  // Both tests use the one shared test account's portfolio, so they take turns.
  test.describe.configure({ mode: "serial" });
  test.beforeEach(async ({ request }) => {
    // The test account is shared: start from no portfolio.
    await request.delete("/api/v1/portfolio", { headers });
  });

  test("is filled in, previewed, saved, published at its own address, taken down and deleted", async ({ page, browser }) => {
    const slug = `avery-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    await page.goto(PATH.portfolio);
    await expect(page.getByRole("heading", { level: 1, name: "Portfolio" })).toBeVisible();
    const status = page.getByRole("region", { name: /Your portfolio is not saved yet/ });
    await expect(status).toContainText("nothing is public until you publish");

    // The form is in parts, one shown at a time, with the preview beside it on a wide screen.
    const parts = page.getByRole("tablist", { name: "Parts of the portfolio" }).getByRole("tab");
    await expect(parts).toHaveText(["About you", "Contact", "Skills", "Projects", "Experience", "Education", "Design"]);
    await expect(parts.nth(0)).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("region", { name: "Preview of the page" })).toBeVisible();
    await expect(page.getByRole("group", { name: "Show" })).toBeHidden();
    const part = (name: string) => page.getByRole("tabpanel", { name });
    const open = (name: string) => page.getByRole("tab", { name, exact: true }).click();

    // What a resume lacks is typed here; the phone number has no box at all.
    await page.getByLabel("Name", { exact: true }).fill("Avery Example");
    await page.getByLabel("What you do, in a line").fill("Senior backend engineer");
    await page.getByLabel(/^Introduction/).fill("I build payment systems.\n\nMost recently a ledger that settles in seconds.");
    // The arrow keys move between the parts.
    await parts.nth(0).focus();
    await page.keyboard.press("ArrowRight");
    await expect(parts.nth(1)).toBeFocused();
    await expect(part("Contact")).toBeVisible();
    await expect(part("About you")).toBeHidden();
    await page.getByLabel(/^Email address/).fill("avery@example.com");
    await expect(page.getByLabel("Show my email address on the page")).not.toBeChecked();
    await expect(page.getByLabel(/phone/i)).toHaveCount(0);

    const contact = part("Contact");
    await contact.getByRole("button", { name: "Add a link" }).click();
    await contact.getByLabel("What it is").fill("GitHub");
    await contact.getByLabel("Web address").fill("javascript:alert(1)");

    await open("Skills");
    await page.getByLabel("Skills to show, with commas between").fill("C#, SQL Server, Azure");
    await open("Projects");
    const projects = part("Projects");
    await projects.getByRole("button", { name: "Add a project" }).click();
    await projects.getByLabel("Name").fill("Ledger");
    await projects.getByLabel("What it is and what you did").fill("Rebuilt the payments ledger so it settles in seconds.");
    await projects.getByLabel(/^Built with/).fill("C#, SQL Server");
    await projects.getByRole("button", { name: "Add a project" }).click();
    const hidden = projects.getByRole("group", { name: "Project 2" });
    await hidden.getByLabel("Name").fill("Internal tool");
    await page.getByRole("group", { name: "Internal tool" }).getByLabel(/Show on the page/).uncheck();

    await open("Design");
    await page.getByLabel("Page address").fill(slug);
    await page.getByRole("radio", { name: /Classic/ }).check();
    await expectNoA11yViolations(page);

    // A link that is not a web address is refused, and said where it is, with its part of the form opened; nothing was saved.
    await page.getByRole("button", { name: "Save", exact: true }).click();
    // (Sprint 05, story 7: the shared notice, a labelled group that takes focus, replaces the alert so it is read once; its line is a link.)
    const problems = page.getByTestId("portfolio-form-errors");
    await expect(problems).toContainText("Your portfolio is not saved yet. 1 thing to fix:");
    await expect(problems).toContainText("Link 1: Enter a web address");
    await expect(problems).toBeFocused();
    await expect(page.getByRole("tab", { name: "Contact", exact: true })).toHaveAttribute("aria-selected", "true");
    await contact.getByLabel("Web address").fill("github.com/avery-example");

    // The preview is the page as a visitor would see it: no hidden project, no email address.
    const preview = page.getByRole("region", { name: "Preview of the page" });
    await expect(preview.getByRole("heading", { level: 2, name: "Avery Example" })).toBeVisible();
    await expect(preview).toContainText("Rebuilt the payments ledger");
    await expect(preview).not.toContainText("Internal tool");
    await expect(preview).not.toContainText("avery@example.com");
    await expect(preview.getByRole("link", { name: /Email me/ })).toHaveCount(0);

    // On a narrower screen there is room for one: Edit and Preview choose which.
    await page.setViewportSize({ width: 1000, height: 800 });
    await expect(preview).toBeHidden();
    await page.getByRole("group", { name: "Show" }).getByRole("button", { name: "Preview" }).click();
    await expect(preview.getByRole("heading", { level: 2, name: "Avery Example" })).toBeVisible();
    await expect(page.getByRole("tablist", { name: "Parts of the portfolio" })).toBeHidden();
    await page.getByRole("group", { name: "Show" }).getByRole("button", { name: "Edit" }).click();
    await expect(preview).toBeHidden();
    await page.setViewportSize({ width: 1280, height: 720 });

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

test.describe("Portfolio, the interactive design", () => {
  test.describe.configure({ mode: "serial" });
  const content = {
    name: "Avery Example", headline: "Senior backend engineer", location: "Austin, Texas", email: "avery@example.com", showEmail: true,
    about: "I build payment systems.\n\nMost recently a ledger that settles in seconds.",
    links: [{ label: "GitHub", url: "https://github.com/example" }, { label: "Bad", url: "javascript:alert(1)" }],
    skills: ["C#", "SQL Server", "Azure"],
    projects: [
      { name: "Ledger", description: "Rebuilt the payments ledger.", url: "https://example.com/ledger", technologies: ["C#"], shown: true },
      { name: "Secret", description: "Not for strangers.", url: "", technologies: [], shown: false },
    ],
    experience: [{ title: "Senior Engineer", organisation: "Northwind Bank", period: "2021 – now", summary: "", points: ["Cut settlement time"], shown: true }],
    education: [{ qualification: "BSc Computer Science", institution: "University of Texas", period: "2013 – 2017", shown: true }],
  };

  test("is a website of its own that follows the pointer, and is whole without scripts, motion or a mouse", async ({ page, request, browser }) => {
    await request.delete("/api/v1/portfolio", { headers });
    const slug = `site-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    // A link that is not a web address is refused when saving, as in every design.
    expect((await request.put("/api/v1/portfolio", { headers, data: { slug, design: "interactive", content } })).status()).toBe(422);
    const clean = { ...content, links: content.links.slice(0, 1) };
    expect((await request.put("/api/v1/portfolio", { headers, data: { slug, design: "interactive", content: clean } })).ok()).toBeTruthy();
    expect((await request.post("/api/v1/portfolio/publish", { headers, data: { published: true } })).ok()).toBeTruthy();

    // The editor offers it by name, and previews it inside its box.
    await page.goto(PATH.portfolio);
    await page.getByRole("tab", { name: "Design", exact: true }).click();
    await expect(page.getByRole("radio", { name: /^Interactive/ })).toBeChecked();

    const context = await browser.newContext({ storageState: { cookies: [], origins: [] }, viewport: { width: 1280, height: 800 } });
    const visitor = await context.newPage();
    await visitor.goto(`/p/${slug}`);
    await expect(visitor.getByRole("heading", { level: 1, name: "Avery Example" })).toBeVisible();
    const menu = visitor.getByRole("navigation", { name: "Sections of this page" });
    await expect(menu.getByRole("listitem")).toHaveText(["About", "Skills", "Projects", "Experience", "Education", "Contact"]);
    // What is hidden is not on the page; the email is, because it was chosen to be.
    await expect(visitor.getByText("Not for strangers.")).toHaveCount(0);
    await expect(visitor.getByRole("list", { name: "Contact and links" }).getByRole("link", { name: "Email me" })).toHaveAttribute("href", "mailto:avery@example.com");
    await expect(visitor.getByRole("list", { name: "Contact and links" }).getByRole("link", { name: /GitHub/ })).toHaveAttribute("rel", /noopener noreferrer nofollow/);
    await expectNoA11yViolations(visitor);

    // The page follows the pointer: a light under it, a ring that trails it, and a card that leans towards it.
    const site = visitor.locator(".pfx");
    await visitor.mouse.move(600, 300);
    await expect(site).toHaveAttribute("data-pointer", "on");
    await expect(visitor.locator(".pfx-ring")).toHaveCSS("opacity", "0.55");
    await menu.getByRole("link", { name: "Projects" }).click();
    await expect(visitor).toHaveURL(/#pfx-projects$/);
    await expect(menu.getByRole("link", { name: "Projects" })).toHaveAttribute("aria-current", "location");
    const card = visitor.locator(".pfx-card").first();
    await expect(card).toBeVisible();
    const box = (await card.boundingBox())!;
    await visitor.mouse.move(box.x + box.width * 0.85, box.y + box.height * 0.2);
    await expect.poll(() => card.evaluate((el) => el.style.getPropertyValue("--pfx-ry"))).toMatch(/^\d/);
    await visitor.mouse.move(5, 300);
    await expect.poll(() => card.evaluate((el) => el.style.getPropertyValue("--pfx-ry"))).toBe("");
    // How far down the reader is shows in the menu.
    expect(Number(await site.evaluate((el) => el.style.getPropertyValue("--pfx-progress")))).toBeGreaterThan(0);
    await visitor.keyboard.press("End");
    await expect(visitor.getByRole("heading", { level: 2, name: "Get in touch" })).toBeVisible();
    await expectNoA11yViolations(visitor);
    await context.close();

    // Asked for less motion: nothing waits to glide in, and nothing follows the pointer.
    const calm = await browser.newContext({ storageState: { cookies: [], origins: [] }, reducedMotion: "reduce" });
    const still = await calm.newPage();
    await still.goto(`/p/${slug}`);
    await still.mouse.move(400, 300);
    await expect(still.getByRole("heading", { level: 1, name: "Avery Example" })).toBeVisible();
    await expect(still.locator(".pfx")).not.toHaveAttribute("data-motion", "on");
    await expect(still.locator(".pfx")).not.toHaveAttribute("data-pointer", "on");
    await expect(still.getByRole("heading", { level: 3, name: "Ledger" })).toHaveCSS("opacity", "1");
    await calm.close();

    // Without scripts the whole page is still there to read, and on a phone nothing runs off the side.
    const plain = await browser.newContext({ storageState: { cookies: [], origins: [] }, javaScriptEnabled: false, viewport: { width: 390, height: 800 } });
    const bare = await plain.newPage();
    await bare.goto(`/p/${slug}`);
    await expect(bare.getByRole("heading", { level: 1, name: "Avery Example" })).toBeVisible();
    await expect(bare.getByRole("heading", { level: 3, name: "Senior Engineer" })).toBeVisible();
    await expect(bare.getByText("BSc Computer Science")).toBeVisible();
    await plain.close();
    const phone = await browser.newContext({ storageState: { cookies: [], origins: [] }, viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
    const small = await phone.newPage();
    await small.goto(`/p/${slug}`);
    await expect(small.getByRole("heading", { level: 1, name: "Avery Example" })).toBeVisible();
    expect(await small.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    await expectNoA11yViolations(small);
    await phone.close();

    await request.delete("/api/v1/portfolio", { headers });
  });
});

test.describe("Portfolio without an account", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("the editor is for accounts: a visitor is sent to sign in, and cannot save one", async ({ page }) => {
    await page.goto(PATH.portfolio);
    await expect(page).toHaveURL(AT.signinNext(PATH.portfolio));
    expect((await page.request.put("/api/v1/portfolio", { headers, data: { slug: "nobody-here", design: "modern", content: { name: "x" } } })).status()).toBe(401);
  });
});
