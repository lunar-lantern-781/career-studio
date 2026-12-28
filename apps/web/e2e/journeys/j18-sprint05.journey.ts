import { expect, type Page } from "@playwright/test";
import { SHOTS, headers, listing, rec, standInJobSearch, test } from "./ux";
import { PATH, barLink } from "../routes";
import { toMe, toSearch } from "./nav";

// Sprint 05 journeys (new): 18 Find jobs with "Similar roles" (found by meaning), 19 "Jobs like this one" on a job's page,
// 20 signing in (the animated pages), 21 Profile > Education with suggestions, 22 Today with at most six new jobs.
// Answers of the listings service and of the similar-jobs service are stood in for (AI and job search are blanked on the test host).

const similarItem = (n: number) => ({
  id: `ux5-s${n}`, title: ["Vineyard Data Engineer", "Cellar Systems Developer", "Barrel Tracking Engineer", "Harvest Platform Engineer", "Tasting Room Software Lead", "Bottling Automation Engineer"][n - 1]!,
  company: "Contoso Mutual", location: "Chicago, IL", remote: n % 2 === 0, postedAt: new Date(Date.now() - n * 86_400_000).toISOString(), employmentType: "FULLTIME", salary: null,
});
const ALL = [1, 2, 3, 4, 5, 6].map(similarItem);

async function standInSimilar(page: Page) {
  await page.route("**/api/v1/job-search/listings/*/similar", (r) => r.fulfill({ json: { state: "found", items: ALL } }));
  await page.route("**/api/v1/positions/*/similar", (r) => r.fulfill({ json: { state: "found", items: ALL } }));
}

test("search-similar-roles", async ({ page }) => {
  const r = rec(page, "search-similar-roles");
  await standInJobSearch(page, [listing("m1"), listing("m2", { title: "Platform Engineer", company: "Fabrikam" }), listing("m3", { title: "Cellar Systems Developer", company: "Contoso Mutual", foundByMeaning: true }), listing("m4", { title: "Vineyard Data Engineer", company: "Fabrikam", foundByMeaning: true })]);
  await standInSimilar(page);
  await r.run(async () => {
    await page.goto(PATH.today);
    await r.screen("Home (signed in)", barLink(page, "jobs"));
    await toSearch(r, page);
    const list = page.getByRole("list", { name: "Jobs found" });
    await expect(list.getByRole("listitem").first()).toBeVisible();
    await expect(page.getByRole("heading", { name: "Similar roles" })).toBeVisible();
    await page.waitForTimeout(1200);
    await r.screen("Find jobs results with Similar roles", list.getByRole("listitem").first().getByRole("button", { name: /Tailor my resume/ }));
    r.firstValue();
    const sim = list.getByRole("listitem").filter({ has: page.locator(".find-direct", { hasText: "Similar role" }) }).first();
    await sim.scrollIntoViewIfNeeded();
    // Scrolled down, so it is a picture only (the fold and the words are measured on the screen as it opens, above).
    await page.screenshot({ path: `${SHOTS}/search-similar-roles-${page.viewportSize()!.width >= 1000 ? "desktop" : "mobile"}-similar-group.png` });
  });
});

test("jobs-like-this-one", async ({ page }) => {
  const r = rec(page, "jobs-like-this-one");
  await standInJobSearch(page, [listing("l1"), listing("l2", { title: "Platform Engineer", company: "Fabrikam" })]);
  await standInSimilar(page);
  await r.run(async () => {
    await page.goto(PATH.today);
    await toSearch(r, page);
    const first = page.getByRole("list", { name: "Jobs found" }).getByRole("listitem").first();
    await expect(first).toBeVisible();
    await page.waitForTimeout(1000);
    await r.click(first.getByRole("link").first(), "open the listing");
    const phone = (page.viewportSize()?.width ?? 1440) < 800;
    if (phone) {
      await r.screen("Listing page", page.getByRole("tablist", { name: "This job" }).getByRole("tab", { name: "Similar" }));
      await r.click(page.getByRole("tablist", { name: "This job" }).getByRole("tab", { name: "Similar" }), "tab Similar");
    }
    await expect(page.getByTestId("similar-row").first()).toBeVisible();
    r.firstValue();
    await r.screen("Jobs like this one", page.getByTestId("similar-row").first());
    await r.click(page.getByTestId("similar-row").first().getByRole("link").first(), "open a similar job");
    await expect(page).toHaveURL(/\/jobs\/search\/ux5-s1/);
    await r.screen("A similar job opened", page.getByRole("main").locator(".btn-primary:visible, .btn-ink:visible, button:visible").first());
  });
});

test.describe("sign-in", () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  test("sign-in", async ({ page, request }) => {
    const account = { email: `avery.in.${Date.now().toString(36)}@example.test`, password: "Correct-horse-9" };
    expect((await request.post("/api/v1/auth/register", { headers, data: account })).status()).toBe(200);
    await request.post("/api/v1/auth/sign-out", { headers }).catch(() => undefined);
    await page.context().clearCookies();
    const r = rec(page, "sign-in");
    await r.run(async () => {
      await page.goto("/signin");
      await r.screen("Sign-in page", page.getByLabel("Email address"));
      await r.type(page.getByLabel("Email address"), account.email, "email");
      await r.type(page.getByLabel("Password", { exact: true }), account.password, "password");
      await r.screen("Sign-in filled", page.getByRole("button", { name: "Sign in" }));
      await r.click(page.getByRole("button", { name: "Sign in" }), "Sign in");
      await expect(page).toHaveURL(/\/today|\/me|\/jobs/, { timeout: 20_000 });
      await expect(page.getByRole("navigation").first()).toBeVisible();
      r.firstValue();
      await r.screen("Today after signing in", barLink(page, "jobs"));
    });
    await request.post("/api/v1/auth/delete-account", { headers, data: { password: account.password } }).catch(() => undefined);
  });
});

test("profile-add-education", async ({ browser, baseURL }, info) => {
  const viewport = info.project.use.viewport as { width: number; height: number };
  const context = await browser.newContext({ viewport, baseURL, hasTouch: viewport.width < 800 });
  const account = { email: `avery.edu.${Date.now().toString(36)}@example.test`, password: "Correct-horse-9" };
  expect((await context.request.post("/api/v1/auth/register", { headers, data: account })).status()).toBe(200);
  const prof = await context.request.get("/api/v1/profile", { headers });
  const put = await context.request.put("/api/v1/profile", { headers: { ...headers, "If-Match": prof.headers()["etag"] ?? "" }, data: { fullName: "Avery Example", currentTitle: "Lead Engineer", targetRole: "Senior Backend Engineer", skills: [{ name: "C#", level: "advanced" }], links: { linkedin: "", github: "", portfolio: "", website: "" } } });
  expect(put.ok(), await put.text()).toBeTruthy();
  const page = await context.newPage();
  const r = rec(page, "profile-add-education");
  const tab = (name: string) => page.getByRole("tablist", { name: "Parts of your profile" }).getByRole("tab", { name });
  try {
    await r.run(async () => {
      await page.goto(PATH.today);
      await toMe(r, page, PATH.profile, "Profile");
      await r.screen("Profile (view)", tab("Education & certifications"));
      await r.click(tab("Education & certifications"), "tab Education");
      await r.click(page.getByTestId("add-education"), "Add education");
      const f = page.getByTestId("education-form");
      await expect(f).toBeVisible();
      await r.screen("Add education form", f.getByLabel("Institution"), page.getByTestId("education-save"));
      await r.type(f.getByLabel("Institution"), "MIT", "institution (3 letters)");
      const opt = page.getByRole("listbox", { name: "Matching universities" }).getByRole("option").first();
      await expect(opt).toContainText("Massachusetts Institute of Technology");
      await r.screen("University suggestions", opt);
      await r.click(opt, "pick the university");
      await r.type(f.getByLabel("Degree"), "btech", "degree (5 letters)");
      await r.click(page.getByRole("listbox", { name: "Matching qualifications" }).getByRole("option").first(), "pick the degree");
      await r.type(f.getByLabel("Field of study"), "comp sci", "field (8 letters)");
      await r.click(page.getByRole("listbox", { name: "Matching fields of study" }).getByRole("option").first(), "pick the field");
      await r.screen("Add education form, filled", page.getByTestId("education-save"));
      await r.click(page.getByTestId("education-save"), "Save");
      await expect(page.getByTestId("education-row").first()).toContainText("Massachusetts");
      r.firstValue();
      await r.screen("Education list with the new entry", page.getByTestId("add-education"));
    });
  } finally {
    await context.request.post("/api/v1/auth/delete-account", { headers, data: { password: account.password } }).catch(() => undefined);
    await context.close();
  }
});

test("today-new-jobs", async ({ page }) => {
  const r = rec(page, "today-new-jobs");
  const now = new Date().toISOString();
  const items = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => listing(`ux5-n${n}`, { title: `Backend Engineer ${n}`, postedAt: now }));
  await page.route("**/api/v1/job-search/latest", (route) => route.fulfill({ json: { configured: true, canSearch: true, items, fetchedAt: now, searchesLeftToday: 5, total: items.length } }));
  await page.route("**/api/v1/job-search/listings/*/open", (route) => {
    const id = decodeURIComponent(new URL(route.request().url()).pathname.split("/")[5] ?? "");
    return route.fulfill({ json: { listing: items.find((i) => i.id === id) ?? items[0], capturedAt: now, mayBeClosed: false, positionId: null, dismissedAt: null } });
  });
  await r.run(async () => {
    await page.goto(PATH.today);
    const phone = (page.viewportSize()?.width ?? 1440) < 800;
    const newTab = page.getByRole("tab", { name: /^New for you/ });
    if (phone) await newTab.waitFor({ state: "visible", timeout: 15_000 });
    if (phone && (await newTab.count())) await r.click(newTab, "tab New for you");
    const tiles = page.locator("#home-col-new .is-row");
    await expect(tiles.first()).toBeVisible();
    await page.waitForTimeout(800);
    const shown = await tiles.count();
    r.steps.push(`observed: ${shown} new-job tiles shown (8 offered)`);
    expect(shown, "Today shows at most six new jobs").toBeLessThanOrEqual(6);
    await r.screen("Today with new jobs", tiles.first());
    await r.click(tiles.first().locator(".row-main").first(), "open the first new job (its link)");
    await expect(page).toHaveURL(/\/jobs\/search\/ux5-n1/);
    r.firstValue();
    await r.screen("New job opened from Today", page.getByRole("main").locator("button:visible, a.btn:visible").first());
  });
});
