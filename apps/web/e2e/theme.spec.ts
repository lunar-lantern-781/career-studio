import { expect, test } from "@playwright/test";
import { expectNoA11yViolations } from "./helpers";

test.describe("Theme settings", () => {
  test("the settings button changes mode and colour theme, persists, and resets", async ({ page }) => {
    await page.goto("/resumes");
    const html = page.locator("html");
    const settings = page.getByRole("button", { name: "Settings" });
    await expect(settings).toHaveAttribute("aria-expanded", "false");
    const lightBg = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--bg").trim());

    await settings.click();
    await expect(settings).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("radio", { name: /System/ })).toBeChecked();
    await expect(page.getByRole("radio", { name: /Persimmon/ })).toBeChecked();

    await page.getByRole("radio", { name: /^Dark/ }).check();
    await page.getByRole("radio", { name: /Ocean/ }).check();
    await expect(html).toHaveAttribute("data-mode", "dark");
    await expect(html).toHaveAttribute("data-theme", "ocean");
    const darkBg = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--bg").trim());
    expect(darkBg).not.toBe(lightBg);

    // Escape closes the menu and returns focus to the button.
    await page.keyboard.press("Escape");
    await expect(page.getByRole("radio", { name: /Ocean/ })).toHaveCount(0);
    await expect(settings).toBeFocused();

    // Persists across pages and reloads, applied before the page renders.
    await page.goto("/settings");
    await expect(html).toHaveAttribute("data-mode", "dark");
    await expect(html).toHaveAttribute("data-theme", "ocean");

    await page.getByRole("button", { name: "Settings" }).click();
    await expect(page.getByRole("radio", { name: /^Dark/ })).toBeChecked();
    await expect(page.getByRole("radio", { name: /Ocean/ })).toBeChecked();
    // Four accents only: the background-colour control is gone.
    await expect(page.getByRole("radio", { name: /^Rich/ })).toHaveCount(0);
    await page.getByRole("radio", { name: /Graphite/ }).check();
    await expect(html).toHaveAttribute("data-theme", "graphite");
    await page.reload();
    await expect(html).toHaveAttribute("data-theme", "graphite");
    await page.getByRole("button", { name: "Settings" }).click();

    await page.getByRole("button", { name: "Reset to default" }).click();
    await expect(html).not.toHaveAttribute("data-mode");
    await expect(html).not.toHaveAttribute("data-theme");
    await expect(page.getByRole("button", { name: "Reset to default" })).toBeDisabled();

    // Clicking elsewhere closes it.
    // (At the left: the panel hangs from the right-hand end of the bar and lies over that side of the page.)
    await page.locator("main").click({ position: { x: 40, y: 12 } });
    await expect(page.getByRole("radio", { name: /Persimmon/ })).toHaveCount(0);
  });

  for (const mode of ["light", "dark"] as const) {
    // Old saved ids stay in the list: they must still resolve to a valid accent and pass.
    for (const theme of ["persimmon", "ocean", "forest", "graphite", "aurora", "sunset", "sand", "midnight", "plain"] as const) {
      test(`${theme} / ${mode} passes accessibility checks`, async ({ page }) => {
        await page.addInitScript(
          ([m, t]) => window.localStorage.setItem("careerstudio:theme", JSON.stringify({ mode: m, theme: t, wash: "rich" })),
          [mode, theme],
        );
        await page.route("**/api/v1/resumes?*", (r) =>
          r.fulfill({
            json: {
              page: 1, pageSize: 20, total: 1,
              items: [{ id: "1", name: "Senior Developer", targetRole: "Backend", status: "draft", revisionNo: 1, updatedAt: new Date().toISOString(), etag: "x", latestExport: null }],
            },
          }),
        );
        await page.goto("/resumes");
        await expect(page.locator(".resume-row")).toBeVisible();
        await expectNoA11yViolations(page);
        await page.getByRole("button", { name: "Settings" }).click();
        await expect(page.getByRole("heading", { name: "Theme" })).toBeVisible();
        await expectNoA11yViolations(page);
      });
    }
  }
});
