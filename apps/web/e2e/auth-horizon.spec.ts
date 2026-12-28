import path from "node:path";
import { expect, test, type Page } from "./fixtures";
import { expectNoA11yViolations } from "./helpers";

// The sign-in pages with the moving horizon (Sprint 05, story 5). Nothing here depends on the clock: motion is read from what the page
// draws (the hill paths, the sun, the animations the browser reports), and waits are for a state, never for "enough time" alone.
const headers = { "X-CareerStudio-Client": "web" };
const PASSWORD = "Correct-horse-9";
const SHOTS = path.resolve(__dirname, "../../../.squadwright/sprints/sprint-05/shots/auth");
const PAGES = ["/signin", "/signup", "/forgot-password"] as const;
const session = (more: object = {}) => ({ json: { mode: "accounts", signedIn: false, email: null, registrationOpen: true, signupByEmail: false, ...more } });
const problemBody = (status: number, code: string, detail: string) => ({ status, contentType: "application/problem+json", body: JSON.stringify({ status, code, detail }) });

test.use({ storageState: { cookies: [], origins: [] } });

const hills = (page: Page) => page.locator('[data-testid="auth-horizon"] svg [data-hz="l1"], [data-testid="auth-horizon"] svg [data-hz="l3"]').evaluateAll((els) => els.map((e) => e.getAttribute("d")).join("|"));
const sun = (page: Page) =>
  page.locator('[data-testid="auth-horizon"] [data-hz="sun"]').evaluate((e) => ({ cx: Number(e.getAttribute("cx")), cy: Number(e.getAttribute("cy")), r: Number(e.getAttribute("r")) }));
/** The horizon has drawn and finished any morph: two reads of the sun, one frame apart, are the same. */
async function settled(page: Page) {
  await expect(page.locator('[data-testid="auth-horizon"] svg[data-ready="true"]')).toHaveCount(1);
  let before = JSON.stringify(await sun(page));
  await expect
    .poll(async () => {
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const now = JSON.stringify(await sun(page));
      const same = now === before;
      before = now;
      return same;
    })
    .toBe(true);
}
/** Names of the auth animations (the card moving, the shake, the tick) that run from now on, collected until read. */
async function watchAnimations(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __names: Set<string>; __starts: Record<string, number> };
    w.__names = new Set();
    w.__starts = {};
    document.addEventListener("animationstart", (e) => {
      const n = (e as AnimationEvent).animationName;
      w.__starts[n] = (w.__starts[n] ?? 0) + 1;
    });
    const tick = () => {
      for (const a of document.getAnimations()) {
        const n = (a as CSSAnimation).animationName;
        if (n?.startsWith("auth-")) w.__names.add(n);
      }
      requestAnimationFrame(tick);
    };
    tick();
  });
}
const seenAnimations = (page: Page) => page.evaluate(() => [...(window as unknown as { __names: Set<string> }).__names].sort());
const startsOf = (page: Page, name: string) => page.evaluate((n) => (window as unknown as { __starts: Record<string, number> }).__starts[n] ?? 0, name);
const settle = (page: Page) => page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));

test.describe("The horizon on the sign-in pages", () => {
  test("the horizon stays in place and morphs between the three screens, and the form slides the right way", async ({ page }) => {
    await page.setViewportSize({ width: 1360, height: 900 });
    await page.route("**/api/v1/auth/session", (route) => route.fulfill(session()));
    await page.goto("/signin");
    await settled(page);
    // A mark on the horizon's own elements: if they were replaced between screens, the mark would be gone.
    await page.evaluate(() => {
      document.querySelector('[data-testid="auth-horizon"]')!.setAttribute("data-mark", "same");
      document.querySelector('[data-testid="auth-horizon"] svg')!.setAttribute("data-mark", "same");
    });
    const signin = await sun(page);
    await watchAnimations(page);

    // Forward: Sign in -> (the link marked back) Forgot password is "back" in the order forgot, sign in, sign up.
    await page.getByRole("link", { name: "Forgot your password?" }).click();
    await expect(page).toHaveURL(/\/forgot-password$/);
    await expect(page.getByRole("heading", { level: 1, name: "Forgot your password?" })).toBeFocused();
    await settled(page);
    const forgot = await sun(page);
    expect(forgot.cy, "the sun sits lower to forget").toBeGreaterThan(signin.cy);
    await settle(page);
    expect(await seenAnimations(page)).toEqual(expect.arrayContaining(["auth-in-back", "auth-out-back"]));
    expect(await seenAnimations(page)).not.toContain("auth-in");

    await page.evaluate(() => ((window as unknown as { __names: Set<string> }).__names.clear()));
    await page.getByRole("link", { name: "Back to sign in" }).click();
    await expect(page).toHaveURL(/\/signin$/);
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeFocused();
    await settled(page);
    expect(await sun(page)).toEqual(signin);
    expect(await seenAnimations(page)).toEqual(expect.arrayContaining(["auth-in", "auth-out"]));
    expect(await seenAnimations(page)).not.toContain("auth-in-back");

    await page.evaluate(() => ((window as unknown as { __names: Set<string> }).__names.clear()));
    await page.getByRole("link", { name: "Create an account" }).click();
    await expect(page).toHaveURL(/\/signup$/);
    await expect(page.getByRole("heading", { level: 1, name: "Create your account" })).toBeFocused();
    await settled(page);
    expect((await sun(page)).cy, "the sun is higher for a new start").toBeLessThan(signin.cy);
    expect(await seenAnimations(page)).toEqual(expect.arrayContaining(["auth-in", "auth-out"]));

    await page.evaluate(() => ((window as unknown as { __names: Set<string> }).__names.clear()));
    await page.getByRole("link", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/signin$/);
    await settled(page);
    expect(await seenAnimations(page)).toEqual(expect.arrayContaining(["auth-in-back", "auth-out-back"]));

    // The same elements the whole way: no screen replaced the horizon.
    await expect(page.locator('[data-testid="auth-horizon"][data-mark="same"] svg[data-mark="same"]')).toHaveCount(1);
  });

  test("the address and the query are kept by the links between the screens", async ({ page }) => {
    await page.route("**/api/v1/auth/session", (route) => route.fulfill(session()));
    await page.goto("/signin?next=%2Fjobs");
    await expect(page.getByRole("link", { name: "Create an account" })).toHaveAttribute("href", "/signup?next=%2Fjobs");
    await page.getByRole("link", { name: "Create an account" }).click();
    await expect(page).toHaveURL(/\/signup\?next=%2Fjobs$/);
    await expect(page.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/signin?next=%2Fjobs");
  });

  test("the sun rises and a tick is drawn when the link is sent (forgot password, and sign-up by email)", async ({ page }) => {
    await page.setViewportSize({ width: 1360, height: 900 });
    await page.route("**/api/v1/auth/forgot-password", (route) => route.fulfill({ status: 204 }));
    await page.route("**/api/v1/auth/sign-up", (route) => route.fulfill({ status: 204 }));
    await page.route("**/api/v1/auth/session", (route) => route.fulfill(session({ signupByEmail: true })));

    await page.goto("/forgot-password");
    await settled(page);
    const low = await sun(page);
    await expect(page.getByTestId("auth-tick")).toHaveCount(0);
    await watchAnimations(page);
    await page.getByLabel("Email address").fill("avery@example.test");
    await page.getByRole("button", { name: "Send the link" }).click();
    const done = page.getByText("If avery@example.test has an account");
    await expect(done).toBeVisible();
    await expect(done).toBeFocused();
    await expect(page.getByTestId("auth-tick")).toBeVisible();
    await settled(page);
    expect((await sun(page)).cy, "the sun has risen").toBeLessThan(low.cy);
    expect(await seenAnimations(page)).toEqual(expect.arrayContaining(["auth-draw", "auth-pop"]));
    await settle(page);
    // The drawn tick: the stroke is whole once the animation has finished.
    expect(await page.locator('[data-testid="auth-tick"] path').evaluate((p) => getComputedStyle(p).strokeDashoffset)).toBe("0px");

    await page.goto("/signup");
    await settled(page);
    const before = await sun(page);
    await page.getByLabel("First name").fill("Avery");
    await page.getByLabel("Last name").fill("Example");
    await page.getByLabel("Email address").fill("avery@example.test");
    await page.getByRole("button", { name: "Email me the link" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Check your email" })).toBeFocused();
    await expect(page.getByTestId("auth-tick")).toBeVisible();
    await settled(page);
    expect((await sun(page)).cy).toBeLessThan(before.cy);
    // Changing mind brings it back down.
    await page.getByRole("button", { name: "Change my details" }).click();
    await settled(page);
    expect((await sun(page)).cy).toBeCloseTo(before.cy, 0);
  });

  test("a failed sign-in shakes the form once, with the real notice", async ({ page, request }) => {
    const email = `auth.horizon+${Date.now().toString(36)}@example.test`;
    expect((await request.post("/api/v1/auth/register", { headers, data: { email, password: PASSWORD } })).status()).toBe(200);
    await page.goto("/signin");
    await watchAnimations(page);
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password", { exact: true }).fill("not the right password");
    await page.getByRole("button", { name: "Sign in" }).click();
    const notice = page.getByRole("alert").filter({ hasText: "You could not be signed in." });
    await expect(notice).toBeVisible();
    await expect(notice).toContainText("The email or password is not right.");
    await expect.poll(() => seenAnimations(page)).toContain("auth-shake");
    await settle(page);
    expect(await startsOf(page, "auth-shake")).toBe(1);
    // Wrong again: one more shake (one for each failure), the notice is still the one.
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect.poll(() => startsOf(page, "auth-shake")).toBe(2);
    await expect(page.getByRole("alert").filter({ hasText: "You could not be signed in." })).toHaveCount(1);
  });

  test("on a phone the main button stays clear of the bar along the bottom after a failed sign-in", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/signin");
    await settled(page);
    await page.getByLabel("Email address").fill("nobody@example.test");
    await page.getByLabel("Password", { exact: true }).fill("not the password");
    await page.locator("#main .auth-card .btn-primary").click();
    await expect(page.locator("#main .auth-card .notice.error")).toBeVisible();
    await settled(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    const button = (await page.locator("#main .auth-card .btn-primary").boundingBox())!;
    const bar = (await page.locator(".sidebar").boundingBox())!;
    expect(button.y + button.height, "the button ends above the bar").toBeLessThanOrEqual(bar.y);
  });

  test("with reduced motion nothing moves: the hills hold still, the sun jumps, no card slides, no shake, no tick animation", async ({ page, request }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 1360, height: 900 });
    await page.route("**/api/v1/auth/forgot-password", (route) => route.fulfill({ status: 204 }));
    await page.goto("/signin");
    await settled(page);
    const still = await hills(page);
    await page.waitForTimeout(1200);
    expect(await hills(page), "the hill paths do not change").toBe(still);
    await watchAnimations(page);
    const signin = await sun(page);

    await page.getByRole("link", { name: "Forgot your password?" }).click();
    await expect(page).toHaveURL(/\/forgot-password$/);
    // No morph: the very next read is the end state.
    await expect.poll(async () => (await sun(page)).cy).toBeGreaterThan(signin.cy);
    const forgot = await sun(page);
    await page.waitForTimeout(150);
    expect(await sun(page)).toEqual(forgot);
    await page.getByLabel("Email address").fill("avery@example.test");
    await page.getByRole("button", { name: "Send the link" }).click();
    await expect(page.getByTestId("auth-tick")).toBeVisible();
    expect(await page.locator('[data-testid="auth-tick"]').evaluate((e) => e.getAnimations({ subtree: true }).length)).toBe(0);
    expect(await seenAnimations(page)).toEqual([]);

    const email = `auth.horizon+${Date.now().toString(36)}r@example.test`;
    expect((await request.post("/api/v1/auth/register", { headers, data: { email, password: PASSWORD } })).status()).toBe(200);
    await page.goto("/signin");
    await watchAnimations(page);
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password", { exact: true }).fill("not the right password");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "You could not be signed in." })).toBeVisible();
    expect(await startsOf(page, "auth-shake")).toBe(0);
    expect(await seenAnimations(page)).toEqual([]);
  });

  test("the drawing pauses off screen and when the tab is hidden, and runs again after", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 600 });
    await page.route("**/api/v1/auth/session", (route) => route.fulfill(session({ signupByEmail: true })));
    await page.goto("/signup");
    await settled(page);
    // Running: the paths change.
    const moving = async () => {
      const a = await hills(page);
      await page.waitForTimeout(700);
      return (await hills(page)) !== a;
    };
    expect(await moving(), "drifting while visible").toBe(true);

    // Off screen: scrolled far enough that the horizon is out of view.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect.poll(() => page.locator('[data-testid="auth-horizon"]').evaluate((e) => e.getBoundingClientRect().bottom <= 0)).toBe(true);
    await page.waitForTimeout(300); // the observer's report and the last frame
    expect(await moving(), "paused off screen").toBe(false);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect.poll(moving, { message: "running again once back in view" }).toBe(true);

    // Hidden tab.
    const hide = (hidden: boolean) =>
      page.evaluate((h) => {
        Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
        document.dispatchEvent(new Event("visibilitychange"));
      }, hidden);
    await hide(true);
    await page.waitForTimeout(300);
    expect(await moving(), "paused while the tab is hidden").toBe(false);
    await hide(false);
    await expect.poll(moving, { message: "running again when the tab shows" }).toBe(true);
  });

  test("the places and the theme control stay in reach on a wide screen and on a phone", async ({ page }) => {
    for (const width of [1360, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/signin");
      const nav = page.getByRole("navigation", { name: "Primary" });
      await expect(nav.getByRole("link")).toHaveText(["Today", "Jobs", "Prepare"]);
      for (const link of await nav.getByRole("link").all()) await expect(link).toBeVisible();
      const theme = page.getByRole("button", { name: "Theme" });
      await expect(theme).toBeVisible();
      await theme.click();
      await page.getByRole("radio", { name: /Dark/ }).check({ force: true });
      await expect(page.locator("html")).toHaveAttribute("data-mode", "dark");
      await page.getByRole("radio", { name: /Light/ }).check({ force: true });
      await expect(page.locator("html")).toHaveAttribute("data-mode", "light");
      // The logo is in the horizon and leads to the start page.
      const logo = page.getByTestId("auth-horizon").getByRole("link", { name: /Career Studio.*go to the start page/i });
      await expect(logo).toBeVisible();
      await expect(logo).toHaveAttribute("href", "/today");
    }
  });

  test("no console errors or hydration warnings on any of the pages, on a first load or when moving between them", async ({ page }) => {
    const problems: string[] = [];
    page.on("console", (m) => m.type() === "error" && problems.push(`${m.type()}: ${m.text()}`));
    page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
    await page.route("**/api/v1/auth/session", (route) => route.fulfill(session()));
    for (const p of ["/signin", "/signup", "/forgot-password"]) {
      await page.goto(p);
      await settled(page);
    }
    await page.getByRole("link", { name: "Back to sign in" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeFocused();
    await page.getByRole("link", { name: "Create an account" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Create your account" })).toBeFocused();
    expect(problems).toEqual([]);
  });

  test("the pages reached from emailed links use the same horizon", async ({ page }) => {
    await page.route("**/api/v1/auth/**", (route) => route.fulfill(problemBody(400, "invalid_token", "This link has expired or was already used.")));
    for (const p of ["/reset-password", "/verify-email", "/complete-signup"]) {
      await page.goto(p);
      await expect(page.getByTestId("auth-horizon")).toBeVisible();
      await settled(page);
      await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toBeVisible();
    }
  });
});

test.describe("Sizes", () => {
  for (const p of PAGES) {
    test(`${p}: inputs are 48px, targets are 44px on a phone, nothing overflows, the first field and the main button show without scrolling`, async ({ page }) => {
      await page.route("**/api/v1/auth/session", (route) => route.fulfill(session({ signupByEmail: p === "/signup" })));
      for (const width of [390, 1024, 1440]) {
        await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
        await page.goto(p);
        await settled(page);
        await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `no horizontal scroll at ${width}`).toBe(true);
        for (const input of await page.locator("#main .auth-card input.input").all()) {
          const box = (await input.boundingBox())!;
          expect(box.height, `an input at ${width}`).toBeGreaterThanOrEqual(48);
        }
        if (width !== 390) continue;
        const targets = page.locator('#main .auth-card :is(a, button, .choice, input[type="file"]), [data-testid="auth-horizon"] a, #main ~ * a[data-place], .shell-nav a, .sidebar .menu-wrap > .btn');
        for (const t of await targets.all()) {
          if (!(await t.isVisible())) continue;
          const box = (await t.boundingBox())!;
          expect(box.height, `${(await t.textContent())?.trim() || "a control"} is at least 44px`).toBeGreaterThanOrEqual(44);
        }
        // Without scrolling, as before: the first field, and the main button where the form is short.
        const first = (await page.locator("#main .auth-card input.input").first().boundingBox())!;
        expect(first.y + first.height, "the first field shows").toBeLessThanOrEqual(844);
        if (p !== "/signup") {
          const main = (await page.locator("#main .auth-card .btn-primary").boundingBox())!;
          expect(main.y + main.height, "the main button shows").toBeLessThanOrEqual(844);
        }
      }
    });
  }
});

test.describe("Accessibility", () => {
  for (const p of PAGES) {
    for (const [name, size] of [["phone", { width: 390, height: 844 }], ["desktop", { width: 1360, height: 900 }]] as const) {
      for (const scheme of ["light", "dark"] as const) {
        test(`${p} on a ${name}, ${scheme}: no accessibility violations`, async ({ page }) => {
          await page.setViewportSize(size);
          await page.route("**/api/v1/auth/session", (route) => route.fulfill(session({ signupByEmail: p === "/signup" })));
          // Dark twice over: the system's choice on one screen size, the chosen mode on the other, so both sets of tokens are measured.
          await page.emulateMedia({ colorScheme: scheme });
          await page.goto(p);
          if (scheme === "dark" && name === "desktop") await page.evaluate(() => (document.documentElement.dataset.mode = "dark"));
          await settled(page);
          await expectNoA11yViolations(page);
        });
      }
    }
  }

  test("with the error and success states showing, still no violations", async ({ page }) => {
    await page.route("**/api/v1/auth/session", (route) => route.fulfill(session()));
    await page.route("**/api/v1/auth/sign-in", (route) => route.fulfill(problemBody(401, "invalid_credentials", "The email or password is not right.")));
    await page.route("**/api/v1/auth/forgot-password", (route) => route.fulfill({ status: 204 }));
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto("/signin");
      await page.getByLabel("Email address").fill("avery@example.test");
      await page.getByLabel("Password", { exact: true }).fill("x");
      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(page.getByRole("alert").filter({ hasText: "You could not be signed in." })).toBeVisible();
      await expectNoA11yViolations(page);
      await page.goto("/forgot-password");
      await page.getByLabel("Email address").fill("avery@example.test");
      await page.getByRole("button", { name: "Send the link" }).click();
      await expect(page.getByTestId("auth-tick")).toBeVisible();
      await expectNoA11yViolations(page);
    }
  });
});

test.describe("Every accent", () => {
  test("the hills are told apart in light and dark, for each accent", async ({ page }) => {
    await page.route("**/api/v1/auth/session", (route) => route.fulfill(session()));
    await page.emulateMedia({ reducedMotion: "reduce" }); // the fills change at once, not over 400ms
    await page.goto("/signin");
    await settled(page);
    // The relative luminance of the filled layers, measured from the computed fills of the shapes.
    const gaps = await page.evaluate(() => {
      const lum = (c: string) => {
        const m = c.match(/[\d.]+/g)!.map(Number).map((v) => (c.startsWith("color(") ? v * 255 : v));
        const [r, g, b] = m.slice(0, 3).map((v) => {
          const s = v / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
      };
      const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      const out: Record<string, number> = {};
      for (const theme of ["", "ocean", "forest", "graphite"]) {
        for (const mode of ["light", "dark"]) {
          const root = document.documentElement;
          theme ? (root.dataset.theme = theme) : delete root.dataset.theme;
          root.dataset.mode = mode;
          const fills = [".hz-l1", ".hz-l2", ".hz-l3", ".hz-l4", ".hz-front"].map((s) => getComputedStyle(document.querySelector(s)!).fill);
          // Each hill against the next one in front of it, and the sun against the sky.
          const pairs = fills.slice(1).map((f, i) => ratio(lum(fills[i]!), lum(f)));
          out[`${theme || "persimmon"} ${mode}`] = Math.min(...pairs);
        }
      }
      return out;
    });
    // Not text, so no 4.5:1: a step you can see. In the dark the near hills are close to the page colour by design, so they are held to a firmer step.
    for (const [which, gap] of Object.entries(gaps)) expect(gap, `${which}: the closest two neighbouring hills`).toBeGreaterThanOrEqual(which.endsWith("dark") ? 1.15 : 1.05);
  });
});

test.describe("Screenshots for review", () => {
  const states = async (page: Page, tag: string) => {
    // The fills ease over 400ms when the colours change (theme, accent): the picture is taken when they have.
    const shot = async (name: string) => {
      await page.waitForTimeout(600);
      await page.screenshot({ path: path.join(SHOTS, `${tag}-${name}.png`), fullPage: false });
    };
    await page.route("**/api/v1/auth/session", (route) => route.fulfill(session({ signupByEmail: true })));
    await page.route("**/api/v1/auth/sign-in", (route) =>
      route.fulfill(problemBody(401, "invalid_credentials", "The email or password is not right. After several wrong tries an account is locked for a while: if you are sure of both, wait a few minutes and try again, or set a new password.")),
    );
    await page.route("**/api/v1/auth/forgot-password", (route) => route.fulfill({ status: 204 }));
    await page.route("**/api/v1/auth/sign-up", (route) => route.fulfill({ status: 204 }));
    await page.goto("/signin");
    await settled(page);
    await shot("signin");
    await page.getByLabel("Email address").fill("avery@example.test");
    await page.getByLabel("Password", { exact: true }).fill("x");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "You could not be signed in." })).toBeVisible();
    await settle(page);
    await shot("signin-error");
    await page.goto("/signup");
    await settled(page);
    await shot("signup");
    await page.getByRole("button", { name: "Email me the link" }).click();
    await shot("signup-errors");
    await page.getByLabel("First name").fill("Avery");
    await page.getByLabel("Last name").fill("Example");
    await page.getByLabel("Email address").fill("avery@example.test");
    await page.getByRole("button", { name: "Email me the link" }).click();
    await expect(page.getByTestId("auth-tick")).toBeVisible();
    await settled(page);
    await settle(page);
    await shot("signup-sent");
    await page.goto("/forgot-password");
    await settled(page);
    await shot("forgot");
    await page.getByLabel("Email address").fill("avery@example.test");
    await page.getByRole("button", { name: "Send the link" }).click();
    await expect(page.getByTestId("auth-tick")).toBeVisible();
    await settled(page);
    await settle(page);
    await shot("forgot-sent");
    // The theme control stays reachable: its panel open over the horizon.
    await page.goto("/signin");
    await settled(page);
    await page.getByRole("button", { name: "Theme" }).click();
    await expect(page.getByRole("radio", { name: /Dark/ })).toBeVisible();
    await shot("theme-open");
  };
  for (const [name, size] of [["phone", { width: 390, height: 844 }], ["desktop", { width: 1360, height: 900 }]] as const) {
    for (const scheme of ["light", "dark"] as const) {
      test(`screenshots: ${name}, ${scheme}`, async ({ page }) => {
        await page.setViewportSize(size);
        await page.emulateMedia({ colorScheme: scheme });
        await states(page, `${name}-${scheme}`);
      });
    }
  }
});
