import { expect, test, type Locator } from "./fixtures";
import { expectNoA11yViolations, pageReady } from "./helpers";
import { PATH, AT, at } from "./routes";

/**
 * Clicks a row's own empty space: its top edge, inside its padding, where no button or link of the row is. A locator click
 * waits for the row to be stable and checks that the click would reach it, after the page has its data.
 */
async function clickEmptyEdge(page: import("@playwright/test").Page, row: Locator) {
  await pageReady(page);
  await row.click({ position: { x: 40, y: 3 } });
}

const STAGE_OF = ["saved", "interviewing", "applied"];
const job = (n: number) => ({
  stage: STAGE_OF[n - 1], tailoredCount: n === 1 ? 0 : 1, hasPrep: n === 2, hasReply: false,
  id: `00000000-0000-7000-8000-0000000000${n.toString().padStart(2, "0")}`, title: `Example role ${n}`, clientName: "Contoso Bank",
  createdAt: new Date().toISOString(), analysis: null,
});

test.describe("Whole rows open their one thing", () => {
  test("Home: Needs you and New for you rows", async ({ page }) => {
    await page.route("**/api/v1/profile", async (route) => {
      const real = await route.fetch();
      const body = (await real.json()) as Record<string, unknown>;
      await route.fulfill({ response: real, json: { ...body, fullName: "Avery Example", currentTitle: "Backend engineer", baseResume: { id: "00000000-0000-7000-8000-00000000d001", name: "Avery base", updatedAt: new Date().toISOString() } } });
    });
    await page.route("**/api/v1/positions", (route) => route.fulfill({ json: { items: [1, 2, 3].map(job), aiEnabled: false } }));
    await page.route("**/api/v1/network/reminders**", (route) => route.fulfill({ json: { items: [] } }));
    const listing = { id: "l1", title: "Backend Engineer 1", company: "Fabrikam", location: "Austin, TX", remote: false, postedAt: new Date().toISOString(), source: "LinkedIn", applyUrl: null, description: "Build services in C#. ".repeat(6), employmentType: null, salary: null, matchedSkills: [], matchedTopStrengths: 0, sources: [], categories: [] };
    await page.route("**/api/v1/job-search/latest", (route) => route.fulfill({ json: { configured: true, canSearch: true, items: [listing], fetchedAt: new Date().toISOString(), searchesLeftToday: 14, total: 1 } }));
    await page.goto(PATH.today);

    // Needs you: the empty edge of the row opens the job (the same place as its title link).
    const needs = page.getByRole("list", { name: "Things that need you" }).getByRole("listitem");
    await expect(needs.first()).toContainText("Example role 2");
    await clickEmptyEdge(page, needs.first());
    await expect(page).toHaveURL(/\/jobs\/.+02#prepare$/);

    // New for you: the row opens that listing in Find jobs; its own button still tailors, and goes nowhere else.
    await page.goto(PATH.today);
    const fresh = page.getByRole("list", { name: "New jobs for you" }).getByRole("listitem");
    await expect(fresh.getByRole("link", { name: "Backend Engineer 1" })).toHaveAttribute("href", PATH.listing("l1"));
    // (Changed on purpose, Sprint 03 story 4: the button is one step through the from-listing call, to the job's Tailor tab.)
    await page.route("**/api/v1/positions/from-listing", (route) =>
      route.fulfill({ json: { positionId: "00000000-0000-7000-8000-00000000d0d2", created: true, position: {}, tailoring: { id: "t" }, tailoringError: null } }),
    );
    await fresh.getByRole("button", { name: "Tailor my resume for Backend Engineer 1 at Fabrikam" }).click();
    await expect(page).toHaveURL(/\/jobs\/00000000-0000-7000-8000-00000000d0d2#tailor$/);
    await page.goto(PATH.today);
    await clickEmptyEdge(page, page.getByRole("list", { name: "New jobs for you" }).getByRole("listitem"));
    await expect(page).toHaveURL(at(PATH.listing("l1")));
  });

  test("Resumes: a row opens the resume; its menu button only opens the menu", async ({ page }) => {
    await page.route("**/api/v1/resumes?*", (route) =>
      route.fulfill({ json: { page: 1, pageSize: 20, total: 1, items: [{ id: "00000000-0000-7000-8000-0000000000f1", name: "Senior Developer", targetRole: "Backend", status: "draft", revisionNo: 1, updatedAt: new Date().toISOString(), etag: "x", latestExport: null }] } }),
    );
    await page.goto(PATH.resumes);
    const row = page.locator(".resume-row").first();
    await expect(row).toContainText("Senior Developer");
    // A control inside the row does its own thing and does not open the resume.
    await row.getByRole("button", { name: "More actions for Senior Developer" }).click();
    await expect(page.getByRole("menuitem").first()).toBeVisible();
    await expect(page).toHaveURL(AT.resumes);
    await page.keyboard.press("Escape");
    await expect(row.getByRole("link", { name: /^Download/ })).toHaveAttribute("href", /download\?format=docx$/);
    await clickEmptyEdge(page, row);
    await expect(page).toHaveURL(/\/resumes\/00000000-0000-7000-8000-0000000000f1\/edit$/);
  });

  test("Interview prep: a row opens the job's preparation", async ({ page }) => {
    await page.route("**/api/v1/positions", (route) => route.fulfill({ json: { items: [job(2)], aiEnabled: false } }));
    await page.goto(PATH.prepareMine);
    const row = page.getByRole("list").getByRole("listitem").filter({ hasText: "Example role 2" }).first();
    await expect(row).toBeVisible();
    await clickEmptyEdge(page, row);
    await expect(page).toHaveURL(/\/jobs\/.+02#prepare$/);
  });

  test("Learn: a course card opens the course, its button the lesson", async ({ page }) => {
    await page.goto(PATH.learn);
    const card = page.getByRole("list", { name: /Courses/ }).getByRole("listitem").first();
    const title = (await card.getByRole("heading").first().innerText()).trim();
    await card.getByRole("link", { name: /^(Start|Continue):/ }).click();
    await expect(page).toHaveURL(/\/prepare\/learn\/[^/]+\/[^/]+/);
    await page.goto(PATH.learn);
    await clickEmptyEdge(page, page.getByRole("list", { name: /Courses/ }).getByRole("listitem").first());
    await expect(page).toHaveURL(/\/prepare\/learn\/[^/]+$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(title.split(" ")[0]!);
    await expectNoA11yViolations(page);
  });
});
