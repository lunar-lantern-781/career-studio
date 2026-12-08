import { expect, test } from "@playwright/test";
import { expectNoA11yViolations } from "./helpers";

const job = (n: number, score: number | null) => ({
  id: `00000000-0000-7000-8000-0000000000${n.toString().padStart(2, "0")}`,
  title: `Example role ${n}`,
  clientName: n % 2 ? "Contoso Bank" : null,
  createdAt: new Date().toISOString(),
  analysis: score === null ? null : { matchScore: score },
});

test.describe("Home and navigation", () => {
  test("the app opens on a start page with one main button, the base resume and the latest jobs", async ({ page }) => {
    await page.route("**/api/v1/profile", async (route) => {
      const real = await route.fetch();
      const body = (await real.json()) as Record<string, unknown>;
      await route.fulfill({ response: real, json: { ...body, fullName: "AVERY Example", baseResume: { id: "00000000-0000-7000-8000-00000000d001", name: "Avery base", updatedAt: new Date().toISOString() } } });
    });
    await page.route("**/api/v1/positions", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ items: [1, 2, 3, 4, 5, 6, 7].map((n) => job(n, n === 2 ? null : 80 + n)), aiEnabled: false }) }),
    );

    await page.goto("/");
    await expect(page).toHaveURL(/\/home$/);
    await expect(page.getByRole("heading", { level: 1, name: "Welcome back, Avery" })).toBeVisible();

    // The places, in working order, with settings once and not among them.
    const nav = page.getByRole("navigation", { name: "Primary" });
    await expect(nav.getByRole("link")).toHaveText(["Home", "Find jobs", "Jobs", "Learn", "Resumes", "Profile"]);

    // Every main page has a back arrow to Home; Home itself has none.
    await expect(page.getByRole("link", { name: /^Back to / })).toHaveCount(0);
    for (const path of ["/jobs", "/find-jobs", "/resumes", "/profile", "/settings", "/learn"]) {
      await page.goto(path);
      await page.getByRole("link", { name: "Back to Home" }).click();
      await expect(page).toHaveURL(/\/home$/);
    }
    await expect(nav.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("button", { name: "Settings" })).toHaveCount(1);
    // Who is signed in, and the way out, are in the side bar where they can be seen: not inside the Settings panel.
    const side = page.getByRole("banner");
    await expect(side.getByText(/^Signed in as .+@.+/)).toBeAttached();
    await expect(side.getByRole("button", { name: "Sign out" })).toBeVisible();
    await page.getByRole("button", { name: "Settings" }).click();
    await expect(page.getByRole("button", { name: "Sign out" })).toHaveCount(1);
    await page.keyboard.press("Escape");
    // The four places to go, as tiles.
    await expect(page.getByRole("navigation", { name: "Where to go" }).getByRole("link")).toHaveCount(4);

    await expect(page.getByRole("region", { name: "Your base resume" }).getByRole("link", { name: "Avery base" })).toHaveAttribute("href", /\/resumes\/.+\/edit$/);
    const recent = page.getByRole("list", { name: "Recent jobs" }).getByRole("listitem");
    await expect(recent).toHaveCount(5);
    await expect(recent.nth(0)).toContainText("81% match");
    await expect(recent.nth(1)).toContainText("Not analysed");
    await expectNoA11yViolations(page);

    // On a phone the places sit along the bottom and nothing scrolls sideways.
    await page.setViewportSize({ width: 390, height: 800 });
    await expect(nav.getByRole("link", { name: "Jobs", exact: true })).toBeInViewport();
    // On a phone there is no side bar: the account and the way out head the Settings panel.
    await expect(side.getByRole("button", { name: "Sign out" })).toHaveCount(0);
    await page.getByRole("button", { name: "Settings" }).click();
    await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
    await page.keyboard.press("Escape");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    await expectNoA11yViolations(page);
    await page.setViewportSize({ width: 1280, height: 800 });

    // The main button goes to the new-job form with the first field ready.
    await page.unroute("**/api/v1/positions");
    await page.getByRole("link", { name: "Tailor a resume", exact: true }).click();
    await expect(page).toHaveURL(/\/jobs#tailor$/);
    await expect(page.getByLabel("Job title")).toBeFocused();
  });

  test("without a base resume the start page asks for one, and a failure can be retried", async ({ page }) => {
    let fail = true;
    await page.route("**/api/v1/profile", async (route) => {
      if (fail) return route.fulfill({ status: 500, contentType: "application/problem+json", body: JSON.stringify({ title: "Server error", status: 500 }) });
      const real = await route.fetch();
      const body = (await real.json()) as Record<string, unknown>;
      await route.fulfill({ response: real, json: { ...body, fullName: null, baseResume: null, currentTitle: null, targetRole: null, skills: [] } });
    });
    await page.route("**/api/v1/positions", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ items: [], aiEnabled: false }) }));

    await page.goto("/home");
    await expect(page.locator(".notice.error")).toContainText("Your resume and jobs could not be loaded.");
    fail = false;
    await page.getByRole("button", { name: "Try again" }).click();

    await expect(page.getByRole("heading", { level: 1, name: "Welcome" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Upload your resume", exact: true })).toHaveAttribute("href", "/profile");
    await expect(page.getByText("None yet. The jobs you tailor a resume to are listed here.")).toBeVisible();

    // A new account is shown its first steps, in order, with the next one marked.
    const started = page.getByRole("region", { name: "Get started" });
    const steps = started.getByRole("listitem");
    await expect(steps.locator("strong")).toHaveText([/^Say what you do \(to do\)$/, /^Add your resume \(to do\)$/, /^Add your first job \(to do\)$/, /^Take your first lesson/]);
    await expect(steps.first().getByRole("link", { name: "Open your profile" })).toHaveAttribute("href", "/profile");
    await expect(steps.nth(2).getByRole("link", { name: "Add a job" })).toHaveAttribute("href", "/jobs#tailor");
    await expect(started.getByText(/^[01] of 4 done$/)).toBeVisible();
    if (process.env.LOOK_SHOTS) await page.screenshot({ path: `${process.env.LOOK_SHOTS}/home-new-account.png`, fullPage: true });
    await expectNoA11yViolations(page);
  });
});
