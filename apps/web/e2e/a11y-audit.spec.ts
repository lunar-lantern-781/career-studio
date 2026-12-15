import { expect, test, type Page } from "@playwright/test";
import { createResume, expectNoA11yViolations, unique } from "./helpers";

/**
 * Every screen, in light and dark and at a wide and a phone width: the automated accessibility checks, one
 * main heading, a page title, a main region, and nothing wider than a phone's screen.
 */
const WIDTHS = [
  { name: "wide", width: 1360, height: 900 },
  { name: "phone", width: 390, height: 800 },
] as const;
const MODES = ["light", "dark"] as const;

async function audit(page: Page, path: string, ready: () => Promise<void>) {
  for (const mode of MODES) {
    await page.addInitScript((m) => localStorage.setItem("careerstudio:theme", JSON.stringify({ mode: m })), mode);
    for (const size of WIDTHS) {
      await test.step(`${path} · ${mode} · ${size.name}`, async () => {
        await page.setViewportSize({ width: size.width, height: size.height });
        await page.goto(path);
        await ready();
        // Rows that arrive with the page's data fade in as they arrive: wait until nothing more is on its way, so
        // what is measured is the page at rest and not a row half faded in.
        await page.waitForLoadState("networkidle");
        await expect(page.locator("html")).toHaveAttribute("data-mode", mode);
        expect(await page.locator("html").getAttribute("lang")).toBeTruthy();
        expect((await page.title()).trim().length).toBeGreaterThan(0);
        await expect(page.locator("h1:visible")).toHaveCount(1);
        await expect(page.locator("main")).toHaveCount(1);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "nothing is wider than the window").toBeTruthy();
        await expectNoA11yViolations(page);
      });
    }
  }
}

const h1 = (page: Page) => async () => {
  await expect(page.locator("h1:visible").first()).toBeVisible();
};

test.describe("Every screen for someone signed in", () => {
  for (const path of ["/home", "/find-jobs", "/job-emails", "/jobs", "/learn", "/learn/system-design", "/learn/system-design/load-balancing", "/portfolio", "/profile", "/resumes", "/resumes/new", "/settings"]) {
    test(path, async ({ page }) => {
      test.slow();
      await audit(page, path, h1(page));
    });
  }

  test("/resumes/[id]/edit", async ({ page, request }) => {
    test.slow();
    const id = await createResume(request, unique("Audit"));
    await audit(page, `/resumes/${id}/edit`, h1(page));
  });

  test("/jobs/[id]", async ({ page, request }) => {
    test.slow();
    const created = await request.post("/api/v1/positions", {
      headers: { "X-CareerStudio-Client": "web" },
      data: { title: unique("Audit Engineer"), clientName: "Contoso Mutual", description: "Build services in C# and run them on Azure. SQL Server experience is required." },
    });
    expect(created.ok()).toBeTruthy();
    const { id } = (await created.json()) as { id: string };
    await audit(page, `/jobs/${id}`, h1(page));
  });
});

test.describe("Using the keyboard alone", () => {
  for (const path of ["/home", "/find-jobs", "/jobs", "/learn", "/profile", "/resumes", "/settings"]) {
    test(`${path}: the first stop skips to the content, and every stop can be seen`, async ({ page }) => {
      await page.goto(path);
      await expect(page.locator("h1:visible")).toHaveCount(1);
      // Walk the page once it has loaded: since the main pages lost their back row (Sprint 01) a page still
      // loading can have nothing in it to stop on yet. (The loading screens have their own audit below.)
      await expect(page.getByRole("status", { name: /^Loading/ })).toHaveCount(0);
      // and once its first requests have settled: some pages redraw their first section when the account check returns.
      await page.waitForLoadState("networkidle");

      // The first Tab lands on the link that jumps past the navigation; using it puts focus in the page itself.
      await page.keyboard.press("Tab");
      const skip = page.getByRole("link", { name: "Skip to main content" });
      await expect(skip).toBeFocused();
      await expect(skip).toBeInViewport();
      await page.keyboard.press("Enter");
      await expect(page.locator("main#main")).toBeFocused();

      // Walking on from there: each stop is something with a name, on screen, and visibly marked as focused.
      const seen = new Set<string>();
      for (let i = 0; i < 25; i++) {
        await page.keyboard.press("Tab");
        const stop = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement | null;
          if (!el || el === document.body) return null;
          const style = getComputedStyle(el);
          const box = el.getBoundingClientRect();
          const name = (el.getAttribute("aria-label") ?? el.textContent ?? (el as HTMLInputElement).value ?? "").trim() || el.getAttribute("title") || (el.id ? document.querySelector(`label[for="${el.id}"]`)?.textContent?.trim() : "") || el.closest("label")?.textContent?.trim() || "";
          const marked = (style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0) || style.boxShadow !== "none";
          return { tag: el.tagName.toLowerCase(), name: name.slice(0, 60), marked, inMain: !!el.closest("main"), size: box.width * box.height };
        });
        if (!stop) break;
        seen.add(`${stop.tag}:${stop.name}`);
        expect(stop.size, `a focus stop on ${path} has no size: ${stop.tag} "${stop.name}"`).toBeGreaterThan(0);
        expect(stop.marked, `focus cannot be seen on ${stop.tag} "${stop.name}" at ${path}`).toBeTruthy();
        expect(stop.name.length, `a focus stop on ${path} has no name: ${stop.tag}`).toBeGreaterThan(0);
      }
      expect(seen.size).toBeGreaterThan(0);
    });
  }
});

test.describe("Every screen while it is still loading", () => {
  // What a page shows before its data arrives is a screen too, and the one a slow connection sees longest.
  for (const path of ["/home", "/find-jobs", "/job-emails", "/jobs", "/learn", "/learn/system-design", "/learn/system-design/load-balancing", "/profile", "/resumes", "/settings"]) {
    test(path, async ({ page }) => {
      let release: () => void = () => {};
      const held = new Promise<void>((resolve) => (release = resolve));
      // The session answers as usual (the page cannot start without it); everything else waits.
      await page.route("**/api/v1/**", async (route) => {
        if (new URL(route.request().url()).pathname.endsWith("/auth/session")) return route.continue();
        await held;
        await route.continue().catch(() => undefined);
      });
      try {
        for (const mode of MODES) {
          await page.addInitScript((m) => localStorage.setItem("careerstudio:theme", JSON.stringify({ mode: m })), mode);
          await page.goto(path);
          await expect(page.locator("h1:visible")).toHaveCount(1);
          await expectNoA11yViolations(page);
        }
      } finally {
        release();
      }
    });
  }
});

test.describe("Every screen for a visitor", () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  for (const path of ["/home", "/signin", "/signup", "/forgot-password", "/reset-password", "/verify-email", "/complete-signup", "/learn", "/find-jobs"]) {
    test(path, async ({ page }) => {
      test.slow();
      await audit(page, path, h1(page));
    });
  }
});
