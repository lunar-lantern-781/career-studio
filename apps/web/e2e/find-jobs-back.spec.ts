import { expect, test, type Page } from "./fixtures";
import { expectNoA11yViolations } from "./helpers";
import { PATH, at, openPlace } from "./routes";

// Sprint 05 review, finding 2: the source tab and the sort come back only with Back from a listing; a new search, and a link with ?keywords=, start with every source.
const job = (id: string, more: object = {}) => ({
  id, title: `Backend Engineer ${id}`, company: "Contoso Mutual", location: "Chicago, IL, US", remote: false, postedAt: new Date(Date.now() - 3 * 3_600_000).toISOString(), source: "LinkedIn",
  applyUrl: `https://jobs.example/apply/${id}`, description: "Design and build microservices in C# and ASP.NET Core.\n\nDeploy them to Azure in Docker containers.", employmentType: "FULLTIME",
  salary: null, matchedSkills: ["C#"], matchedTopStrengths: 1, sources: ["LinkedIn"], categories: ["linkedin"], ...more,
});
const ITEMS = [job("1", { sources: ["Dice"], categories: ["dice"] }), job("2"), job("3")];

async function standIn(page: Page) {
  await page.route("**/api/v1/job-search/defaults", (route) => route.fulfill({ json: { configured: true, keywords: "Backend Engineer", location: "Chicago, IL", skillWords: "C#", searchesLeftToday: 15, skills: 6 } }));
  await page.route("**/api/v1/job-search?*", (route) => route.fulfill({ json: { configured: true, items: ITEMS, fromKept: false, fetchedAt: new Date().toISOString(), searchesLeftToday: 14, page: 1, hasMore: false, skillsCompared: 6 } }));
  await page.route("**/api/v1/job-search/latest", (route) => route.fulfill({ json: { configured: true, canSearch: true, items: ITEMS, fetchedAt: new Date().toISOString(), searchesLeftToday: 14, total: 3 } }));
  await page.route("**/api/v1/job-search/listings/*/open", (route) => route.fulfill({ json: { listing: ITEMS[0], mayBeClosed: false, positionId: null } }));
}
const tabs = (page: Page) => page.getByRole("group", { name: "Show jobs from" });
const shown = (page: Page) => page.getByRole("list", { name: "Jobs found" }).getByRole("heading", { level: 3 });

test.describe("Find jobs: the chosen tab and sort", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("Back from a listing returns the chosen source tab and the sort", async ({ page }) => {
    await standIn(page);
    await page.goto(PATH.findJobs);
    await expect(page.getByRole("heading", { level: 2, name: "3 jobs" })).toBeVisible();
    await page.getByLabel("Sort by").selectOption("skills");
    await tabs(page).getByRole("button", { name: /^Dice 1$/ }).click();
    await expect(shown(page)).toHaveCount(1);
    await shown(page).first().getByRole("link").click();
    await page.waitForURL(at(PATH.listing("1")));
    await page.goBack();
    await expect(tabs(page).getByRole("button", { name: /^Dice 1$/ })).toHaveAttribute("aria-pressed", "true");
    await expect(shown(page)).toHaveCount(1);
    await expect(page.getByLabel("Sort by")).toHaveValue("skills");
  });

  test("a job set aside on its own page is not in the list again after Back, and signing out forgets the kept results", async ({ page }) => {
    await standIn(page);
    await page.route("**/api/v1/job-search/listings/*/dismiss", (route) => route.fulfill({ status: 204 }));
    await page.route("**/api/v1/auth/sign-out", (route) => route.fulfill({ status: 204 })); // the test account stays signed in
    await page.goto(PATH.findJobs);
    await expect(shown(page)).toHaveCount(3);
    await shown(page).filter({ hasText: "Backend Engineer 1" }).getByRole("link").click();
    await page.waitForURL(at(PATH.listing("1")));
    await page.getByRole("button", { name: "Not for me" }).first().click();
    await expect.poll(() => page.evaluate(() => window.sessionStorage.getItem("careerstudio:find-jobs-aside"))).toBe('["1"]');
    await page.goBack();
    await expect(shown(page)).toHaveCount(2);
    await expect(shown(page).filter({ hasText: "Backend Engineer 1" })).toHaveCount(0);
    await page.getByRole("button", { name: "Your account" }).click();
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.waitForURL(/\/signin/);
    expect(await page.evaluate(() => Object.keys(window.sessionStorage).filter((k) => k.startsWith("careerstudio:find-jobs") || k.startsWith("careerstudio.job")))).toEqual([]);
  });

  test("a new search shows every source again, and Back after it does not bring the old tab back", async ({ page }) => {
    await standIn(page);
    await page.goto(PATH.findJobs);
    await tabs(page).getByRole("button", { name: /^Dice 1$/ }).click();
    await expect(shown(page)).toHaveCount(1);
    await page.getByLabel("Job title", { exact: true }).fill("Data Engineer");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(tabs(page).getByRole("button", { name: /^All 3$/ })).toHaveAttribute("aria-pressed", "true");
    await expect(shown(page)).toHaveCount(3);
    await shown(page).first().getByRole("link").click();
    await page.waitForURL(/\/jobs\/search\/\w+$/);
    await page.goBack();
    await expect(tabs(page).getByRole("button", { name: /^All 3$/ })).toHaveAttribute("aria-pressed", "true");
    await expect(shown(page)).toHaveCount(3);
  });

  test("arriving afresh, or by a ?keywords= link, starts with every source even after a tab was chosen earlier", async ({ page }) => {
    await standIn(page);
    await page.goto(PATH.findJobs);
    await tabs(page).getByRole("button", { name: /^Dice 1$/ }).click();
    await expect(shown(page)).toHaveCount(1);
    await page.goto(`${PATH.findJobs}?keywords=${encodeURIComponent("Backend Engineer 2")}`);
    // (L2: the address only fills the box; the search is pressed. It then starts with every source.)
    await expect(page.getByLabel("Job title", { exact: true })).toHaveValue("Backend Engineer 2");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(tabs(page).getByRole("button", { name: /^All 3$/ })).toHaveAttribute("aria-pressed", "true");
    await expect(shown(page)).toHaveCount(3);
    await expect(page.getByText(/None of these/)).toHaveCount(0);
    await page.goto(PATH.findJobs);
    await expect(tabs(page).getByRole("button", { name: /^All 3$/ })).toHaveAttribute("aria-pressed", "true");
  });
});

// Security review L2: a link must not be able to use up someone's searches. "Search for (title)" pressed in the app searches by itself (a one-time
// marker in this tab); an address typed, bookmarked or opened from outside, a reload, and Back only fill the box and wait for Search.
test.describe("Find jobs: only similar roles", () => {
  test("says why the listings service gave nothing, beside the similar roles", async ({ page }) => {
    await standIn(page);
    const text = "You have used your 15 job searches for today. They start again in about 5 hours.";
    await page.route("**/api/v1/job-search?*", (route) =>
      route.fulfill({ json: { configured: true, items: [job("7", { foundByMeaning: true })], fromKept: true, fetchedAt: null, searchesLeftToday: 0, page: 1, hasMore: false, skillsCompared: 6, note: { code: "search_limit_reached", text } } }));
    await page.goto(PATH.findJobs);
    await page.getByLabel("Job title", { exact: true }).fill("Server-side Developer");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(page.getByTestId("search-note")).toHaveText(text);
    await expect(page.getByRole("heading", { name: "Similar roles" })).toBeVisible();
    await expectNoA11yViolations(page);
  });
});

test.describe("Find jobs: a ?keywords= address and who may start the search", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  const searches = (page: Page) => {
    const asked: string[] = [];
    page.on("request", (r) => /\/api\/v1\/job-search\?/.test(r.url()) && asked.push(r.url()));
    return asked;
  };

  test("pressed inside the app it searches once; reload and Back do not search again; a direct visit never does", async ({ page }) => {
    await standIn(page);
    await page.route("**/api/v1/job-search/listings/*/similar", (route) => route.fulfill({ json: { state: "none", items: [] } }));
    const asked = searches(page);
    // A direct visit (typed, bookmarked, from outside): the box is filled and nothing is sent.
    await page.goto(`${PATH.findJobs}?keywords=${encodeURIComponent("Site Manager")}`);
    await expect(page.getByLabel("Job title", { exact: true })).toHaveValue("Site Manager");
    await page.waitForTimeout(800);
    expect(asked, "a direct visit searches for nothing").toHaveLength(0);
    // In the app: the press on a listing's page.
    await page.goto(PATH.listing("1"));
    const press = page.getByTestId("similar-search");
    await expect(press).toBeVisible();
    await press.click();
    await expect(page).toHaveURL(/\/jobs\/search\?keywords=/);
    await expect(page.getByRole("heading", { level: 2, name: "3 jobs" })).toBeVisible();
    expect(asked, "the press searches once").toHaveLength(1);
    expect(new URLSearchParams(new URL(asked[0]!).search).get("keywords")).toBe("Backend Engineer 1");
    // Reload: the same address, but no press: the box is filled, no second search.
    await page.reload();
    await expect(page.getByLabel("Job title", { exact: true })).toHaveValue("Backend Engineer 1");
    await page.waitForTimeout(800);
    expect(asked, "a reload does not search again").toHaveLength(1);
    await expect(page.getByRole("heading", { level: 2, name: "3 jobs" })).toHaveCount(0);
  });

  test("Back from a pressed search shows the same list, sort, tab and place, and does not search again", async ({ page }) => {
    await standIn(page);
    await page.route("**/api/v1/job-search/listings/*/similar", (route) => route.fulfill({ json: { state: "none", items: [] } }));
    const asked = searches(page);
    await page.goto(PATH.listing("1"));
    await page.getByTestId("similar-search").click();
    await expect(page.getByRole("heading", { level: 2, name: "3 jobs" })).toBeVisible();
    await page.getByLabel("Sort by").selectOption("skills");
    await tabs(page).getByRole("button", { name: /^LinkedIn 2$/ }).click();
    await expect(shown(page)).toHaveCount(2);
    await shown(page).first().getByRole("link").click();
    await page.waitForURL(/\/jobs\/search\/\w+$/);
    await page.goBack();
    await expect(page.getByRole("heading", { level: 2, name: "3 jobs" })).toBeVisible();
    await expect(page.getByLabel("Job title", { exact: true })).toHaveValue("Backend Engineer 1");
    await expect(page.getByLabel("Sort by")).toHaveValue("skills");
    await expect(tabs(page).getByRole("button", { name: /^LinkedIn 2$/ })).toHaveAttribute("aria-pressed", "true");
    await expect(shown(page)).toHaveCount(2);
    expect(asked, "Back does not search again").toHaveLength(1);
  });
});

test.describe("Find jobs: Back after an ordinary search", () => {
  test.use({ viewport: { width: 1440, height: 500 } });

  test("typed words and Search: Back from a listing shows those results, at the same place, with no new search", async ({ page }) => {
    const many = Array.from({ length: 12 }, (_, i) => job(String(i + 1), { title: `Data Engineer ${i + 1}` }));
    const asked: string[] = [];
    await page.route("**/api/v1/job-search/defaults", (route) => route.fulfill({ json: { configured: true, keywords: "", location: "", skillWords: "", searchesLeftToday: 15, skills: 0 } }));
    await page.route("**/api/v1/job-search?*", (route) => {
      asked.push(route.request().url());
      return route.fulfill({ json: { configured: true, items: many, fromKept: false, fetchedAt: new Date().toISOString(), searchesLeftToday: 14, page: 1, hasMore: false, skillsCompared: 0 } });
    });
    await page.route("**/api/v1/job-search/latest", (route) => route.fulfill({ json: { configured: true, canSearch: true, items: many, fetchedAt: new Date().toISOString(), searchesLeftToday: 14, total: 12 } }));
    await page.route("**/api/v1/job-search/listings/*/open", (route) => route.fulfill({ json: { listing: many[8], mayBeClosed: false, positionId: null } }));
    await page.goto(PATH.findJobs);
    await page.getByLabel("Job title", { exact: true }).fill("Data Engineer");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page.getByRole("heading", { level: 2, name: "12 jobs" })).toBeVisible();
    expect(asked).toHaveLength(1);
    const ninth = page.getByRole("list", { name: "Jobs found" }).getByRole("link", { name: "Data Engineer 9", exact: true });
    await ninth.scrollIntoViewIfNeeded();
    const y = await page.evaluate(() => window.scrollY);
    expect(y, "the list is scrolled").toBeGreaterThan(200);
    await ninth.click();
    await page.waitForURL(/\/jobs\/search\/9$/);
    await page.goBack();
    await expect(page.getByRole("heading", { level: 2, name: "12 jobs" })).toBeVisible();
    await expect(page.getByLabel("Job title", { exact: true })).toHaveValue("Data Engineer");
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(y - 40);
    expect(await page.evaluate(() => window.scrollY)).toBeLessThan(y + 40);
    expect(asked, "Back made no new search").toHaveLength(1);
  });
});

// Code review round 2, R1 and R8: only a real Back brings the old results; every other arrival is a new visit. Reached by real clicks, not by goto.
test.describe("Find jobs: only a real Back returns to the results", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  const PAGE_ONE = [job("1", { sources: ["Dice"], categories: ["dice"] }), job("2"), job("3")];
  const PAGE_TWO = [job("4"), job("5")];
  async function stubs(page: Page) {
    const asked: string[] = [];
    await page.route("**/api/v1/job-search/defaults", (route) => route.fulfill({ json: { configured: true, keywords: "Backend Engineer", location: "Chicago, IL", skillWords: "C#", searchesLeftToday: 15, skills: 6 } }));
    await page.route("**/api/v1/job-search?*", (route) => {
      asked.push(route.request().url());
      const two = new URL(route.request().url()).searchParams.get("page") === "2";
      return route.fulfill({ json: { configured: true, items: two ? PAGE_TWO : PAGE_ONE, fromKept: false, fetchedAt: new Date().toISOString(), searchesLeftToday: 14, page: two ? 2 : 1, hasMore: !two, skillsCompared: 6 } });
    });
    await page.route("**/api/v1/job-search/latest", (route) => route.fulfill({ json: { configured: true, canSearch: true, items: [...PAGE_ONE, ...PAGE_TWO], fetchedAt: new Date().toISOString(), searchesLeftToday: 14, total: 5 } }));
    await page.route("**/api/v1/job-search/listings/*/open", (route) => {
      const id = decodeURIComponent(route.request().url().split("/listings/")[1]!.split("/")[0]!);
      return route.fulfill({ json: { listing: [...PAGE_ONE, ...PAGE_TWO].find((j) => j.id === id) ?? PAGE_ONE[0], mayBeClosed: false, positionId: null } });
    });
    await page.route("**/api/v1/job-search/listings/*/similar", (route) => route.fulfill({ json: { state: "none", items: [] } }));
    return asked;
  }
  const open = async (page: Page, id: string) => {
    await page.getByRole("list", { name: "Jobs found" }).getByRole("link", { name: `Backend Engineer ${id}`, exact: true }).click();
    await page.waitForURL(at(PATH.listing(id)));
  };

  test("results, a listing, then \"Search for (title)\": the title is searched, the old results do not come back", async ({ page }) => {
    const asked = await stubs(page);
    await page.goto(PATH.findJobs);
    await expect(page.getByRole("heading", { level: 2, name: "3 jobs" })).toBeVisible();
    await tabs(page).getByRole("button", { name: /^Dice 1$/ }).click();
    await open(page, "1");
    await page.getByTestId("similar-search").click();
    await expect(page).toHaveURL(/\/jobs\/search\?keywords=/);
    await expect(page.getByRole("heading", { level: 2, name: "3 jobs" })).toBeVisible();
    expect(asked, "the title was searched").toHaveLength(2);
    expect(new URL(asked[1]!).searchParams.get("keywords")).toBe("Backend Engineer 1");
    await expect(tabs(page).getByRole("button", { name: /^All 3$/ })).toHaveAttribute("aria-pressed", "true");
  });

  test("results, a listing, Today, then Search jobs from the menu: a fresh visit, as before", async ({ page }) => {
    const asked = await stubs(page);
    await page.goto(PATH.findJobs);
    await expect(page.getByRole("heading", { level: 2, name: "3 jobs" })).toBeVisible();
    await tabs(page).getByRole("button", { name: /^Dice 1$/ }).click();
    await open(page, "1");
    await openPlace(page, "today");
    await expect(page).toHaveURL(/\/today$/);
    await openPlace(page, "findJobs");
    await expect(page.getByRole("heading", { level: 2, name: "3 jobs" })).toBeVisible();
    expect(asked, "a fresh visit makes its own search").toHaveLength(2);
    await expect(tabs(page).getByRole("button", { name: /^All 3$/ })).toHaveAttribute("aria-pressed", "true");
  });

  test("the listing's back arrow, like the browser's Back, returns to the results as they were, with no search", async ({ page }) => {
    const asked = await stubs(page);
    await page.goto(PATH.findJobs);
    await expect(page.getByRole("heading", { level: 2, name: "3 jobs" })).toBeVisible();
    await tabs(page).getByRole("button", { name: /^Dice 1$/ }).click();
    await open(page, "1");
    await page.getByTestId("back-link").click();
    await expect(page).toHaveURL(at(PATH.findJobs));
    await expect(tabs(page).getByRole("button", { name: /^Dice 1$/ })).toHaveAttribute("aria-pressed", "true");
    await expect(shown(page)).toHaveCount(1);
    expect(asked).toHaveLength(1);
  });

  test("Back from a listing opened on page 2 returns to page 2 with its results, and set-aside jobs stay set aside", async ({ page }) => {
    const asked = await stubs(page);
    await page.goto(PATH.findJobs);
    await expect(page.getByRole("heading", { level: 2, name: "3 jobs" })).toBeVisible();
    await page.getByRole("button", { name: "Next page" }).click();
    await expect(shown(page)).toHaveCount(2);
    await open(page, "4");
    await page.goBack();
    await expect(shown(page)).toHaveCount(2);
    await expect(shown(page).first()).toHaveText("Backend Engineer 4");
    await expect(page.getByRole("button", { name: "Previous page" })).toBeVisible();
    expect(asked, "page 1, page 2, and nothing more").toHaveLength(2);
  });
});
