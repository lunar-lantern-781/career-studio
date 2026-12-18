import { expect, test, type Page } from "./fixtures";
import { expectNoA11yViolations } from "./helpers";
import { PATH, AT } from "./routes";

/** What each screen does when things go wrong: an address that is no page, a fault in a page, and a server that cannot be reached. */
test.describe("When things go wrong", () => {
  test("an address that is not a page says so and offers the way back", async ({ page }) => {
    const response = await page.goto("/no-such-page-anywhere");
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { level: 1, name: "This page does not exist" })).toBeVisible();
    await expect(page).toHaveTitle(/Page not found/);
    await expectNoA11yViolations(page);
    await page.getByRole("link", { name: "Go to the start page" }).click();
    await expect(page).toHaveURL(AT.today);

    // A made-up address under a real section is the same.
    await page.goto(PATH.learnAt("no-such-course/no-such-lesson/extra"));
    await expect(page.getByRole("heading", { level: 1, name: "This page does not exist" })).toBeVisible();
  });

  test("a page that fails while being drawn says it is our fault, and can be tried again", async ({ page }) => {
    // The server answers with something the page cannot make sense of, as a fault on our side would.
    let broken = true;
    await page.route("**/api/v1/resumes?*", (route) => (broken ? route.fulfill({ json: { items: "not a list" } }) : route.continue()));
    await page.goto(PATH.resumes);

    const heading = page.getByRole("heading", { level: 1, name: "This page ran into a problem" });
    await expect(heading).toBeVisible();
    await expect(heading).toBeFocused();
    await expect(page.getByRole("alert").filter({ hasText: "This page ran into a problem" })).toContainText("What you have saved is safe.");
    await expect(page).toHaveTitle(/Something went wrong/);
    await expectNoA11yViolations(page);

    broken = false;
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Resumes" })).toBeVisible();
  });

  // The server cannot be reached at all: every screen that needs it must say so in words, and stay standing.
  const SCREENS: { path: string; says: RegExp }[] = [
    { path: "/home", says: /could not|Could not|not be loaded|unavailable|try again/i },
    { path: "/resumes", says: /could not|Could not|not be loaded|unavailable|try again/i },
    { path: "/jobs", says: /could not|Could not|not be loaded|unavailable|try again/i },
    { path: "/profile", says: /could not|Could not|not be loaded|unavailable|try again/i },
    { path: "/find-jobs", says: /could not|Could not|not be loaded|unavailable|try again|did not work/i },
    { path: "/job-emails", says: /could not|Could not|not be loaded|unavailable|try again/i },
    { path: "/learn", says: /./ },
    { path: "/settings", says: /./ },
  ];
  for (const { path, says } of SCREENS) {
    test(`${path} with the server unreachable`, async ({ page }) => {
      const faults: string[] = [];
      page.on("pageerror", (e) => faults.push(e.message));
      await unreachable(page);
      await page.goto(path);
      await expect(page.locator("h1:visible")).toHaveCount(1);
      await expect(page.getByRole("heading", { level: 1, name: "This page ran into a problem" })).toHaveCount(0);
      await expect(page.locator("main")).toContainText(says);
      // Nothing is left looking as if it were still loading.
      await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
      await expectNoA11yViolations(page);
      expect(faults).toEqual([]);
    });
  }
});

/** Every request to the server fails, except the one that says who is signed in (without it there is no page at all). */
async function unreachable(page: Page) {
  await page.route("**/api/v1/**", (route) => (new URL(route.request().url()).pathname.endsWith("/auth/session") ? route.continue() : route.abort()));
}
