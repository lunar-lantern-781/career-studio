import { expect, test } from "./fixtures";
import { expectNoA11yViolations } from "./helpers";
import { PATH } from "./routes";

test.describe("Theme settings", () => {
  test("Me > Appearance changes mode and color theme, persists, and resets", async ({ page }) => {
    // (Changed on purpose, Sprint 04: the theme is a page under Me, no longer a dropdown from a button in the bar.)
    await page.goto(PATH.appearance);
    await expect(page.getByRole("button", { name: "Settings" })).toHaveCount(0);
    const html = page.locator("html");
    const primary = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--primary").trim());
    const lightBg = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--bg").trim());

    await expect(page.getByRole("radio", { name: /System/ })).toBeChecked();
    await expect(page.getByRole("radio", { name: /Persimmon/ })).toBeChecked();

    await page.getByRole("radio", { name: /^Dark/ }).check();
    await page.getByRole("radio", { name: /Ocean/ }).check();
    await expect(html).toHaveAttribute("data-mode", "dark");
    await expect(html).toHaveAttribute("data-theme", "ocean");
    const darkBg = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--bg").trim());
    expect(darkBg).not.toBe(lightBg);

    // Persists across pages and reloads, applied before the page renders.
    await page.goto(PATH.settings);
    await expect(html).toHaveAttribute("data-mode", "dark");
    await expect(html).toHaveAttribute("data-theme", "ocean");

    await page.goto(PATH.appearance);
    await expect(page.getByRole("radio", { name: /^Dark/ })).toBeChecked();
    await expect(page.getByRole("radio", { name: /Ocean/ })).toBeChecked();
    // Four accents only: the background-colour control is gone.
    await expect(page.getByRole("radio", { name: /^Rich/ })).toHaveCount(0);
    // The accent really changes the main colour: Ocean first (dark), then Graphite.
    expect(await primary()).toBe("#7fb5f0");
    await page.getByRole("radio", { name: /Graphite/ }).check();
    await expect(html).toHaveAttribute("data-theme", "graphite");
    expect(await primary()).toBe("#c9cfd6");
    await page.reload();
    await expect(html).toHaveAttribute("data-theme", "graphite");

    await page.getByRole("button", { name: "Reset to default" }).click();
    await expect(html).not.toHaveAttribute("data-mode");
    await expect(html).not.toHaveAttribute("data-theme");
    await expect(page.getByRole("button", { name: "Reset to default" })).toBeDisabled();
  });

  // A status is told by its words and its colour: in no theme may "replied" or "interviewing" look like "meeting", "offer" or plain information.
  for (const theme of ["persimmon", "ocean", "forest", "graphite"] as const) {
    for (const mode of ["light", "dark"] as const) {
      test(`status colours differ from one another: ${theme}, ${mode}`, async ({ page }) => {
        await page.addInitScript(([m, t]) => window.localStorage.setItem("careerstudio:theme", JSON.stringify({ mode: m, theme: t })), [mode, theme]);
        await page.goto(PATH.learn);
        const tints = await page.evaluate(() => ["--tag", "--mint", "--sky", "--butter", "--rose"].map((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim()));
        expect(tints.every((c) => /^#[0-9a-f]{6}$/.test(c))).toBeTruthy();
        expect(new Set(tints).size).toBe(5);
      });
    }
  }

  test("the number beside Today is in the chosen colour", async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem("careerstudio:theme", JSON.stringify({ mode: "light", theme: "ocean" })));
    await page.route("**/api/v1/today**", (route) => route.fulfill({ json: { needsYou: { total: 4, interviews: 0, followUps: 0, toTailor: 4, repliesToWrite: 0 }, newJobs: { total: 0, listings: 0, emails: 0 } } }));
    await page.goto(PATH.today);
    const today = page.locator('.shell-nav a[data-count="4"]');
    await expect(today).toBeVisible();
    expect(await today.evaluate((el) => getComputedStyle(el, "::after").backgroundColor)).toBe("rgb(30, 95, 168)");
    await expectNoA11yViolations(page);
  });

  // The owner (2026-12-27): the chosen colour is for the whole app, not only the buttons. The logo and the current place follow it too.
  for (const [theme, light, dark] of [["persimmon", "rgb(255, 228, 212)", "rgb(62, 37, 24)"], ["ocean", "rgb(220, 234, 251)", "rgb(27, 44, 66)"], ["forest", "rgb(218, 241, 227)", "rgb(26, 53, 40)"], ["graphite", "rgb(228, 226, 223)", "rgb(58, 61, 66)"]] as const) {
    for (const [mode, tint] of [["light", light], ["dark", dark]] as const) {
      test(`the logo, the current place and the Learn banner follow the colour: ${theme}, ${mode}`, async ({ page }) => {
        await page.addInitScript(([m, t]) => window.localStorage.setItem("careerstudio:theme", JSON.stringify({ mode: m, theme: t })), [mode, theme]);
        await page.goto(PATH.learn);
        for (const part of [page.locator(".logo-mark").first(), page.locator('.shell-nav a[aria-current="page"]').first(), page.locator(".learn-hero")]) await expect(part).toHaveCSS("background-color", tint);
        // The page itself carries a light touch of the colour: each theme has its own background.
        const ground = { persimmon: ["rgb(251, 247, 242)", "rgb(25, 21, 19)"], ocean: ["rgb(242, 247, 253)", "rgb(17, 22, 29)"], forest: ["rgb(242, 249, 245)", "rgb(17, 24, 20)"], graphite: ["rgb(246, 246, 245)", "rgb(21, 22, 23)"] }[theme][mode === "light" ? 0 : 1]!;
        await expect(page.locator("html")).toHaveCSS("background-color", ground);
        await expectNoA11yViolations(page);
      });
    }
  }

  for (const mode of ["light", "dark"] as const) {
    // Old saved ids stay in the list: they must still resolve to a valid accent and pass.
    for (const theme of ["persimmon", "ocean", "forest", "graphite", "aurora", "sunset", "sand", "midnight", "plain"] as const) {
      test(`${theme} / ${mode} passes accessibility checks`, async ({ page }) => {
        await page.addInitScript(
          ([m, t]) => window.localStorage.setItem("careerstudio:theme", JSON.stringify({ mode: m, theme: t })),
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
        await page.goto(PATH.resumes);
        await expect(page.locator(".resume-row")).toBeVisible();
        // Whatever id was stored, the page shows the accent it maps to, in the colour set for this mode.
        const accent = { persimmon: ["#c4472d", "#f2876a"], ocean: ["#1e5fa8", "#7fb5f0"], forest: ["#2a7447", "#7fd1a0"], graphite: ["#3b4048", "#c9cfd6"] } as const;
        const mapped = { aurora: "persimmon", sunset: "persimmon", sand: "persimmon", midnight: "graphite", plain: "graphite" } as const;
        const resolved = theme in mapped ? mapped[theme as keyof typeof mapped] : (theme as keyof typeof accent);
        expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--primary").trim())).toBe(accent[resolved][mode === "light" ? 0 : 1]);
        await expectNoA11yViolations(page);
        await page.goto(PATH.appearance);
        await expect(page.getByRole("heading", { name: "Theme" })).toBeVisible();
        await expectNoA11yViolations(page);
      });
    }
  }

  // Sprint 05, story 6: the selected tab must stand out from its strip in the dark theme for every accent, by something that is not colour alone.
  for (const theme of ["persimmon", "ocean", "forest", "graphite"])
    test(`the selected tab is told apart from its strip in the dark theme, ${theme}: an underline at least 3:1 against the strip`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem("careerstudio:theme", JSON.stringify({ mode: "dark", theme: t })), theme);
      await page.goto(PATH.people);
      const tab = page.getByRole("tab", { name: /^Contacts/ });
      await expect(tab).toHaveAttribute("aria-selected", "true");
      const read = await tab.evaluate((el) => {
        // Any colour the browser reports (rgb, color(srgb ...)) is read back as plain pixels through a canvas.
        const px = (css: string) => {
          const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
          c.clearRect(0, 0, 1, 1);
          c.fillStyle = css;
          c.fillRect(0, 0, 1, 1);
          return [...c.getImageData(0, 0, 1, 1).data] as [number, number, number, number];
        };
        const style = getComputedStyle(el);
        const strip = el.closest('[role="tablist"]')!;
        let bg = "";
        for (let n: Element | null = strip; n && !bg; n = n.parentElement) {
          const b = getComputedStyle(n).backgroundColor;
          if (px(b)[3] === 255) bg = b;
        }
        return { line: style.textDecorationLine, thickness: style.textDecorationThickness, mark: px(style.textDecorationColor), strip: px(bg || "#000") };
      });
      const lum = ([r, g, b]: number[]) => {
        const f = (v: number) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
        return 0.2126 * f(r!) + 0.7152 * f(g!) + 0.0722 * f(b!);
      };
      const ratio = (a: number[], b: number[]) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
      expect(read.line).toContain("underline");
      expect(parseFloat(read.thickness)).toBeGreaterThanOrEqual(2);
      expect(ratio(read.mark, read.strip), `underline ${read.mark} on strip ${read.strip}`).toBeGreaterThanOrEqual(3);
    });
});
