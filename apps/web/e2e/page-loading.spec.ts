import { expect, test } from "@playwright/test";
import { expectNoA11yViolations } from "./helpers";

// While data is on its way a page shows its frame, a turning ring and what is coming: never an empty screen.
const PAGES = [
  ["/today", /^Loading/],
  ["/jobs", /^Loading your jobs/],
  ["/jobs/00000000-0000-7000-8000-000000000001", /^Loading the job/],
  ["/jobs/search", /^Loading job search/],
  ["/prepare", /^Loading interview prep/],
  ["/me/resumes", /^Loading resumes/],
  ["/me/profile", /^Loading profile/],
] as const;

test.describe("Waiting for data", () => {
  for (const [path, label] of PAGES) {
    test(`${path} says what is loading, with a ring`, async ({ page }) => {
      let release = () => {};
      const held = new Promise<void>((r) => (release = r));
      await page.route("**/api/v1/**", async (route) => {
        await held;
        await route.continue().catch(() => undefined);
      });
      await page.goto(path);
      const waiting = page.getByRole("status", { name: label }).first();
      await expect(waiting).toBeVisible();
      const drawn = await waiting.evaluate((el) => ({
        words: getComputedStyle(el, "::before").content,
        ring: getComputedStyle(el, "::after").borderTopWidth,
      }));
      expect(drawn.words).toContain("Loading");
      expect(drawn.ring).toBe("3px");
      await expectNoA11yViolations(page);
      // The bar at the top stays the same one when the page arrives: a rebuilt bar blinks, and loses the keyboard's place.
      const bar = await page.getByRole("banner").elementHandle();
      release();
      await expect(waiting).toHaveCount(0, { timeout: 20_000 });
      expect(await bar!.evaluate((el) => el.isConnected), "the bar was not rebuilt").toBe(true);
    });
  }

  test("the ring stands still for someone who asked for less movement", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.route("**/api/v1/**", () => undefined);
    await page.goto("/me/resumes");
    const waiting = page.getByRole("status", { name: /^Loading resumes/ });
    await expect(waiting).toBeVisible();
    expect(await waiting.evaluate((el) => getComputedStyle(el, "::after").animationName)).toBe("none");
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });

  test("a page that cannot find out who is signed in says so and offers another try", async ({ page }) => {
    await page.route("**/api/v1/auth/session", (route) => route.abort());
    await page.goto("/prepare");
    await expect(page.getByText("This page could not be loaded.")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  });
});
