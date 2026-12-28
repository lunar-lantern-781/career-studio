import { expect, test, type APIRequestContext, type Page } from "./fixtures";
import { expectNoA11yViolations, expectTargets44, unique } from "./helpers";
import { PATH, at } from "./routes";

// Sprint 05, story 4: "Jobs like this one". A side card beside the job on a computer (a listing shows all six, a kept job three and "Show all 6"),
// a sixth tab called Similar on a phone, asked for only when pressed. The answers of the service are stood in for; the pages and the account are real.
const headers = { "X-CareerStudio-Client": "web" };
const DESCRIPTION = "Senior Backend Engineer for a banking client.\nRequirements: C#, ASP.NET Core and SQL Server.\nNice to have: Kubernetes, Terraform.";
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };
const A_TITLE = "Senior Backend Engineer";

const TITLES = ["Vineyard Data Engineer", "Cellar Systems Developer", "Barrel Tracking Engineer", "Harvest Platform Engineer", "Tasting Room Software Lead", "Bottling Line Automation Engineer"];
const LONG_TITLE = "Principal Staff Distinguished Senior Lead Vineyard Operations Planning and Cellar Systems Integration Engineer (Hybrid, Remote Friendly, Multiple Locations)";
const similarItem = (n: number, title = TITLES[n - 1]!) => ({
  id: `cs-s${n}`, title, company: "Contoso Mutual", location: "Chicago, IL", remote: n % 2 === 0,
  postedAt: new Date(Date.now() - n * 86_400_000).toISOString(), employmentType: "FULLTIME", salary: n === 1 ? "$130k to $150k" : null,
});
const ALL = [1, 2, 3, 4, 5, 6].map((n) => similarItem(n));

const listing = (id: string, title = A_TITLE) => ({
  id, title, company: "Contoso Mutual", location: "Chicago, IL, US", remote: true, postedAt: new Date(Date.now() - 3 * 3_600_000).toISOString(), source: "LinkedIn",
  applyUrl: `https://jobs.example/apply/${id}`, description: "Design and build microservices in C# and ASP.NET Core.\n\nDeploy them to Azure in Docker containers.", employmentType: "FULLTIME",
  salary: "$120,000 to 150,000 a year", matchedSkills: ["C#"], matchedTopStrengths: 1, sources: ["LinkedIn"], categories: ["linkedin"],
});

type Answer = { status?: number; body?: unknown; delay?: number };
type Stage = { asked: string[]; answer: (id: string, nth: number) => Answer };

/** The listing page for `L1`, with the service's answers stood in for. `answer` may change between steps. */
async function stage(page: Page, answer: Stage["answer"] = (id) => ({ body: { state: "found", items: ALL.filter((i) => i.id !== id) } }), titles: Record<string, string> = {}): Promise<Stage> {
  const s: Stage = { asked: [], answer };
  const title = (id: string) => (id === "L1" ? A_TITLE : (titles[id] ?? ALL.find((i) => i.id === id)?.title ?? `Listing ${id}`));
  await page.route("**/api/v1/job-search/latest", (route) => route.fulfill({ json: { configured: true, canSearch: true, items: [listing("L1")], fetchedAt: new Date().toISOString(), searchesLeftToday: 15, total: 1 } }));
  await page.route("**/api/v1/job-search/listings/*/open", (route) => {
    const id = decodeURIComponent(route.request().url().split("/listings/")[1]!.split("/")[0]!);
    return route.fulfill({ json: { listing: listing(id, title(id)), mayBeClosed: false, positionId: null } });
  });
  await page.route("**/api/v1/job-search/listings/*/similar", async (route) => {
    const id = decodeURIComponent(route.request().url().split("/listings/")[1]!.split("/")[0]!);
    s.asked.push(id);
    const a = s.answer(id, s.asked.filter((x) => x === id).length);
    if (a.delay) await new Promise((r) => setTimeout(r, a.delay));
    await route.fulfill({ status: a.status ?? 200, contentType: "application/json", body: JSON.stringify(a.body ?? { state: "found", items: [] }) });
  });
  return s;
}

const shot = async (page: Page, name: string) => {
  // Colours change between themes with a short transition: taken once it has settled, so nothing looks faded.
  if (process.env.SIMILAR_SHOTS) await page.emulateMedia({ reducedMotion: "reduce" });
  if (process.env.SIMILAR_SHOTS) await page.waitForTimeout(600);
  if (process.env.SIMILAR_SHOTS) await page.screenshot({ path: `${process.env.SIMILAR_SHOTS}/${name}.png` });
};
const card = (page: Page) => page.getByTestId("similar-card");
const rows = (page: Page) => page.getByTestId("similar-row");
const tablist = (page: Page) => page.getByRole("tablist", { name: "This job" });
const similarTab = (page: Page) => tablist(page).getByRole("tab", { name: "Similar" });
const arrow = (page: Page) => page.getByTestId("back-link");
const noSideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
/** Where an element is on the page itself (the page may have scrolled a little, which is not the page moving). */
const box = (loc: ReturnType<Page["locator"]>) =>
  loc.evaluate((e) => {
    const r = e.getBoundingClientRect();
    return { x: r.x + window.scrollX, y: r.y + window.scrollY, width: r.width, height: r.height };
  });

const created: string[] = [];
async function makeJob(request: APIRequestContext, title = unique("Similar Host")) {
  const r = await request.post("/api/v1/positions", { headers, data: { title, clientName: "Contoso Bank", description: DESCRIPTION } });
  expect(r.status()).toBe(201);
  const id = ((await r.json()) as { id: string }).id;
  created.push(id);
  return { id, title };
}
test.afterEach(async ({ request }) => {
  for (const id of created.splice(0)) await request.delete(`/api/v1/positions/${id}`, { headers });
});
const similarCalls = (page: Page) => {
  const urls: string[] = [];
  page.on("request", (r) => /\/similar$/.test(new URL(r.url()).pathname) && urls.push(new URL(r.url()).pathname));
  return urls;
};

test.describe("Jobs like this one: a computer", () => {
  test.use({ viewport: DESKTOP });

  test("a listing shows all six in a side card, asked for once, with no scores; one press opens one", async ({ page }) => {
    const calls = similarCalls(page);
    const s = await stage(page);
    await page.goto(PATH.listing("L1"));
    await expect(page.getByRole("heading", { level: 1, name: A_TITLE })).toBeVisible();
    await expect(card(page).getByRole("heading", { level: 2, name: "Jobs like this one" })).toBeVisible();
    await expect(rows(page)).toHaveCount(6);
    await expect(page.getByTestId("similar-all")).toHaveCount(0);
    await expect(similarTab(page)).toHaveCount(0); // five tabs on a computer
    await expect(tablist(page).getByRole("tab")).toHaveText(["Job", "Resume", "Note", "People", "Prep"]);
    expect(await card(page).innerText()).not.toMatch(/%|score|match/i);
    expect(s.asked).toEqual(["L1"]);
    await shot(page, "listing-found-desktop-light");
    // One filled button on the page, and the card adds none.
    await expect(page.getByRole("main").locator(".btn-primary:visible")).toHaveCount(1);
    await rows(page).first().getByRole("link").click();
    await expect(page).toHaveURL(at(PATH.listing("cs-s1")));
    await expect(page.getByRole("heading", { level: 1, name: TITLES[0]! })).toBeVisible();
    expect(calls.length).toBe(2); // L1, then the one opened: one request each
  });

  test("a kept job shows three between Where it stands and People, then all six on request", async ({ page, request }) => {
    const { id, title } = await makeJob(request);
    await page.route(`**/api/v1/positions/${id}/similar`, (route) => route.fulfill({ json: { state: "found", items: ALL } }));
    await page.goto(PATH.job(id));
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(rows(page)).toHaveCount(3);
    const stands = await box(page.getByRole("heading", { name: "Where it stands" }));
    const sim = await box(card(page));
    const people = await box(page.getByTestId("side-people"));
    expect(stands.y).toBeLessThan(sim.y);
    expect(sim.y).toBeLessThan(people.y);
    await shot(page, "job-found-desktop-light");
    await page.getByTestId("similar-all").click();
    await expect(rows(page)).toHaveCount(6);
    await expect(page.getByTestId("similar-all")).toHaveCount(0);
    await expect(similarTab(page)).toHaveCount(0);
    await expect(tablist(page).getByRole("tab")).toHaveText(["Job", "Resume", "Note", "People", "Prep"]);
    await shot(page, "job-all-desktop-light");
  });

  test("none says so and offers a search for the title; unavailable draws nothing", async ({ page }) => {
    await stage(page, () => ({ body: { state: "none", items: [] } }));
    await page.goto(PATH.listing("L1"));
    await expect(card(page).getByText("Nothing close enough right now")).toBeVisible();
    const search = page.getByTestId("similar-search");
    await expect(search).toHaveText(`Search for “${A_TITLE}”`);
    await expect(search).toHaveAttribute("href", `/jobs/search?keywords=${encodeURIComponent(A_TITLE)}`);
    await expect(page.getByRole("main").locator(".btn-primary:visible")).toHaveCount(1);
    await shot(page, "listing-none-desktop-light");
    await expectNoA11yViolations(page);
    await page.emulateMedia({ colorScheme: "dark" });
    await shot(page, "listing-none-desktop-dark");
    await expectNoA11yViolations(page);
  });

  test("unavailable draws no card and no tab; a 403 or a 404 is the same", async ({ page }) => {
    for (const a of [{ body: { state: "unavailable", items: [] } }, { status: 404, body: { title: "Not found" } }, { status: 403, body: { code: "account_required" } }]) {
      const p = await page.context().newPage();
      await stage(p, () => a);
      await p.goto(PATH.listing("L1"));
      await expect(p.getByRole("heading", { level: 1, name: A_TITLE })).toBeVisible();
      await expect.poll(async () => p.evaluate(() => performance.getEntriesByType("resource").some((e) => e.name.endsWith("/similar")))).toBe(true);
      await expect(card(p)).toHaveCount(0);
      await expect(p.getByLabel("Similar jobs")).toHaveCount(0);
      await expect(p.getByTestId("similar-loading")).toHaveCount(0);
      await p.close();
    }
  });

  test("a failed request says what happened and Try again asks once more", async ({ page }) => {
    const s = await stage(page, (_id, nth) => (nth === 1 ? { status: 500, body: { title: "Server error" } } : { body: { state: "found", items: ALL } }));
    await page.goto(PATH.listing("L1"));
    const failed = page.getByTestId("similar-failed");
    await expect(failed).toContainText("The similar jobs did not load. Check your connection, then press Try again.");
    await shot(page, "listing-failed-desktop-light");
    await expectNoA11yViolations(page);
    await page.getByTestId("similar-retry").click();
    await expect(rows(page)).toHaveCount(6);
    expect(s.asked).toEqual(["L1", "L1"]);
  });

  test("a slow answer never moves the main button or the tabs, and the page is whole before it", async ({ page }) => {
    await stage(page, () => ({ delay: 1500, body: { state: "found", items: ALL } }));
    await page.goto(PATH.listing("L1"));
    const button = page.getByTestId("next-step");
    await expect(button).toBeVisible();
    await expect(page.getByTestId("similar-loading")).toBeVisible();
    await expect(card(page).getByRole("heading", { name: "Jobs like this one" })).toBeVisible();
    const before = { button: await box(button), tabs: await box(tablist(page)), title: await box(page.getByRole("heading", { level: 1 })) };
    await shot(page, "listing-loading-desktop-light");
    await expect(rows(page)).toHaveCount(6);
    const after = { button: await box(button), tabs: await box(tablist(page)), title: await box(page.getByRole("heading", { level: 1 })) };
    expect(after).toEqual(before);
    await shot(page, "listing-found-desktop-light-after-slow");
  });

  test("a visitor on a free try sees no card and no request is made", async ({ page }) => {
    const calls = similarCalls(page);
    await page.route("**/api/v1/auth/session", (route) => route.fulfill({ json: { mode: "accounts", signedIn: true, guest: true, email: null, registrationOpen: true } }));
    await stage(page);
    await page.goto(PATH.listing("L1"));
    await expect(page.getByRole("heading", { level: 1, name: A_TITLE })).toBeVisible();
    await page.waitForTimeout(800);
    await expect(card(page)).toHaveCount(0);
    expect(calls).toEqual([]);
  });

  test("the back arrow keeps its label and trail across several similar jobs in a row (A, B, C and back)", async ({ page }) => {
    await stage(page);
    await page.goto(PATH.listing("L1"));
    await expect(rows(page)).toHaveCount(6);
    await expect(arrow(page)).toHaveAttribute("aria-label", "Back to Search jobs");
    await rows(page).first().getByRole("link").click(); // B = cs-s1
    await expect(page.getByRole("heading", { level: 1, name: TITLES[0]! })).toBeVisible();
    await expect(arrow(page)).toHaveAttribute("aria-label", `Back to ${A_TITLE}`);
    await expect(rows(page)).toHaveCount(5);
    await rows(page).first().getByRole("link").click(); // C = cs-s2
    await expect(page.getByRole("heading", { level: 1, name: TITLES[1]! })).toBeVisible();
    await expect(arrow(page)).toHaveAttribute("aria-label", `Back to ${TITLES[0]!}`);
    await arrow(page).click();
    await expect(page).toHaveURL(at(PATH.listing("cs-s1")));
    await expect(page.getByRole("heading", { level: 1, name: TITLES[0]! })).toBeVisible();
    await expect(arrow(page)).toHaveAttribute("aria-label", `Back to ${A_TITLE}`);
    await arrow(page).click();
    await expect(page).toHaveURL(at(PATH.listing("L1")));
    await expect(page.getByRole("heading", { level: 1, name: A_TITLE })).toBeVisible();
    await expect(arrow(page)).toHaveAttribute("aria-label", "Back to Search jobs");
  });

  test("long titles wrap, and nothing scrolls sideways at 1024 and 1440", async ({ page }) => {
    await stage(page, () => ({ body: { state: "found", items: [similarItem(1, LONG_TITLE), ...ALL.slice(1)] } }));
    await page.goto(PATH.listing("L1"));
    await expect(rows(page)).toHaveCount(6);
    for (const width of [1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await noSideways(page), `no sideways scroll at ${width}`).toBeTruthy();
      const side = await box(card(page));
      const title = await box(rows(page).first().getByRole("link"));
      expect(title.x + title.width).toBeLessThanOrEqual(side.x + side.width + 0.5);
      expect(title.height, "a long title wraps onto more lines").toBeGreaterThan(40);
    }
    await shot(page, "listing-long-desktop-light");
  });

  for (const accent of ["persimmon", "ocean", "forest", "graphite"]) {
    test(`axe is clean in light and dark with the card drawn, accent ${accent}`, async ({ page }) => {
      await page.addInitScript((a) => localStorage.setItem("careerstudio:theme", JSON.stringify({ mode: "system", theme: a })), accent);
      await stage(page);
      await page.goto(PATH.listing("L1"));
      await expect(rows(page)).toHaveCount(6);
      await expectNoA11yViolations(page);
      await page.emulateMedia({ colorScheme: "dark" });
      await shot(page, `listing-found-desktop-dark-${accent}`);
      await expectNoA11yViolations(page);
    });
  }
});

test.describe("Jobs like this one: a phone", () => {
  test.use({ viewport: PHONE });

  test("a sixth tab called Similar; nothing is asked until it is pressed; then the list under its heading", async ({ page }) => {
    const calls = similarCalls(page);
    const s = await stage(page);
    await page.goto(PATH.listing("L1"));
    await expect(page.getByRole("heading", { level: 1, name: A_TITLE })).toBeVisible();
    await expect(tablist(page).getByRole("tab")).toHaveText(["Job", "Resume", "Note", "People", "Prep", "Similar"]);
    await page.waitForTimeout(600);
    expect(calls, "nothing asked before the tab is pressed").toEqual([]);
    await expect(card(page)).toHaveCount(0);
    await shot(page, "listing-first-phone-light");
    await similarTab(page).click();
    await expect(page.getByRole("heading", { level: 2, name: "Jobs like this one" })).toBeVisible();
    await expect(rows(page)).toHaveCount(6);
    expect(await page.evaluate(() => window.location.hash)).toBe("#similar");
    expect(s.asked).toEqual(["L1"]);
    await shot(page, "listing-found-phone-light");
    await page.emulateMedia({ colorScheme: "dark" });
    await shot(page, "listing-found-phone-dark");
    await expectNoA11yViolations(page);
    // Resizing or rotating never asks twice.
    await page.setViewportSize(DESKTOP);
    await expect(card(page)).toBeVisible();
    await page.setViewportSize({ width: 844, height: 390 });
    await page.setViewportSize(PHONE);
    await similarTab(page).click();
    await expect(rows(page)).toHaveCount(6);
    expect(s.asked, "one request in all").toEqual(["L1"]);
  });

  test("six tabs fit one row from 320px, every target is 44px, and nothing scrolls sideways at 320 and 390", async ({ page }) => {
    await stage(page);
    await page.goto(PATH.listing("L1"));
    await expect(similarTab(page)).toBeVisible();
    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 800 });
      const tops = await tablist(page).getByRole("tab").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
      expect(new Set(tops).size, `one row of tabs at ${width}: ${tops}`).toBe(1);
      expect(await noSideways(page), `no sideways scroll at ${width}`).toBeTruthy();
      await expectTargets44(tablist(page), `tabs at ${width}`);
    }
    await expectTargets44(page.locator(".job-actions-row"), "the quiet buttons");
    await similarTab(page).click();
    await expect(rows(page)).toHaveCount(6);
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await noSideways(page), `no sideways scroll with the list at ${width}`).toBeTruthy();
    }
  });

  test("loading is drawn, none offers a search, a failure says so with Try again, and unavailable keeps the tab with one honest line", async ({ page }) => {
    const s = await stage(page, (_id, nth) => (nth === 1 ? { delay: 1200, status: 500, body: {} } : { body: { state: "none", items: [] } }));
    await page.goto(PATH.listing("L1"));
    const button = page.getByTestId("next-step");
    await expect(button).toBeVisible();
    const before = { button: await box(button), tabs: await box(tablist(page)) };
    await similarTab(page).click();
    await expect(page.getByTestId("similar-loading")).toBeVisible();
    await shot(page, "listing-loading-phone-light");
    expect({ button: await box(button), tabs: await box(tablist(page)) }, "nothing moves while it loads").toEqual(before);
    await expect(page.getByTestId("similar-failed")).toContainText("The similar jobs did not load.");
    expect({ button: await box(button), tabs: await box(tablist(page)) }, "nothing moves when it fails").toEqual(before);
    await shot(page, "listing-failed-phone-light");
    await expectNoA11yViolations(page);
    await page.getByTestId("similar-retry").click();
    await expect(page.getByTestId("similar-none")).toContainText("Nothing close enough right now");
    expect({ button: await box(button), tabs: await box(tablist(page)) }, "nothing moves when it is empty").toEqual(before);
    await expect(page.getByTestId("similar-search")).toHaveAttribute("href", `/jobs/search?keywords=${encodeURIComponent(A_TITLE)}`);
    await expectTargets44(page.getByTestId("similar-tab"), "the empty answer");
    await shot(page, "listing-none-phone-light");
    await page.emulateMedia({ colorScheme: "dark" });
    await shot(page, "listing-none-phone-dark");
    await expectNoA11yViolations(page);
    expect(s.asked).toEqual(["L1", "L1"]);

    const p = await page.context().newPage();
    await p.setViewportSize(PHONE);
    await stage(p, () => ({ body: { state: "unavailable", items: [] } }));
    await p.goto(PATH.listing("L1"));
    await similarTab(p).click();
    await expect(p.getByTestId("similar-unavailable")).toContainText("Similar jobs are not available right now.");
    await expect(similarTab(p)).toBeVisible();
    await shot(p, "listing-unavailable-phone-light");
    await expectNoA11yViolations(p);
  });

  test("a visitor on a free try has no Similar tab and no request is made", async ({ page }) => {
    const calls = similarCalls(page);
    await page.route("**/api/v1/auth/session", (route) => route.fulfill({ json: { mode: "accounts", signedIn: true, guest: true, email: null, registrationOpen: true } }));
    await stage(page);
    await page.goto(PATH.listing("L1"));
    await expect(page.getByRole("heading", { level: 1, name: A_TITLE })).toBeVisible();
    await expect(tablist(page).getByRole("tab")).toHaveText(["Job", "Resume", "Note", "People", "Prep"]);
    await page.waitForTimeout(600);
    expect(calls).toEqual([]);
  });

  test("a kept job: Similar is the sixth tab, and going back from a similar job reopens it at the same place", async ({ page, request }) => {
    const { id, title } = await makeJob(request);
    const many = Array.from({ length: 6 }, (_, i) => similarItem(i + 1));
    await page.route(`**/api/v1/positions/${id}/similar`, (route) => route.fulfill({ json: { state: "found", items: many } }));
    await stage(page);
    await page.goto(PATH.job(id));
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(tablist(page).getByRole("tab")).toHaveText(["Job", "Resume", "Note", "People", "Prep", "Similar"]);
    await similarTab(page).click();
    await expect(rows(page)).toHaveCount(6);
    await shot(page, "job-found-phone-light");
    await page.emulateMedia({ colorScheme: "dark" });
    await shot(page, "job-found-phone-dark");
    await expectNoA11yViolations(page);
    await page.evaluate(() => window.scrollTo(0, 220));
    const y = await page.evaluate(() => window.scrollY);
    expect(y, "the page can scroll here").toBeGreaterThan(100);
    await rows(page).nth(4).getByRole("link").click();
    await expect(page).toHaveURL(at(PATH.listing("cs-s5")));
    await expect(arrow(page)).toHaveAttribute("aria-label", `Back to ${title}`);
    await arrow(page).click();
    await expect(page).toHaveURL(new RegExp(`${PATH.job(id)}#similar$`));
    await expect(similarTab(page)).toHaveAttribute("aria-selected", "true");
    await expect(rows(page)).toHaveCount(6);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(y - 40);
    expect(await page.evaluate(() => window.scrollY)).toBeLessThan(y + 40);
    // The browser's own Back button returns the same way.
    await rows(page).nth(1).getByRole("link").click();
    await expect(page).toHaveURL(at(PATH.listing("cs-s2")));
    await page.goBack();
    await expect(similarTab(page)).toHaveAttribute("aria-selected", "true");
    await expect(rows(page)).toHaveCount(6);
  });

  test("long titles wrap in the tab", async ({ page }) => {
    await stage(page, () => ({ body: { state: "found", items: [similarItem(1, LONG_TITLE), ...ALL.slice(1)] } }));
    await page.goto(PATH.listing("L1"));
    await similarTab(page).click();
    await expect(rows(page)).toHaveCount(6);
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await noSideways(page), `no sideways scroll at ${width}`).toBeTruthy();
    }
    await shot(page, "listing-long-phone-light");
    await expectNoA11yViolations(page);
  });

  test("a listing: going back from a similar job returns to the same scroll place, also when the listing is still being opened", async ({ page }) => {
    await stage(page);
    // The listing's own "open" call is slow, so the list is still waiting for it when the person comes back.
    await page.route("**/api/v1/job-search/listings/*/open", async (route) => {
      await new Promise((r) => setTimeout(r, 900));
      const id = decodeURIComponent(route.request().url().split("/listings/")[1]!.split("/")[0]!);
      await route.fulfill({ json: { listing: listing(id, id === "L1" ? A_TITLE : (ALL.find((i) => i.id === id)?.title ?? id)), mayBeClosed: false, positionId: null } });
    });
    await page.goto(PATH.listing("L1"));
    await expect(page.getByRole("heading", { level: 1, name: A_TITLE })).toBeVisible();
    await similarTab(page).click();
    await expect(rows(page)).toHaveCount(6);
    // Scrolled so that the row is on screen first: pressing it would otherwise scroll the page itself, and the place measured would be the earlier one.
    await rows(page).nth(4).scrollIntoViewIfNeeded();
    const y = await page.evaluate(() => window.scrollY);
    expect(y, "the page can scroll here").toBeGreaterThan(100);
    await rows(page).nth(4).getByRole("link").click();
    await expect(page).toHaveURL(at(PATH.listing("cs-s5")));
    await arrow(page).click();
    await expect(page).toHaveURL(new RegExp(`${PATH.listing("L1")}#similar$`));
    await expect(similarTab(page)).toHaveAttribute("aria-selected", "true");
    await expect(rows(page)).toHaveCount(6);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(y - 40);
    expect(await page.evaluate(() => window.scrollY)).toBeLessThan(y + 40);
  });
});
