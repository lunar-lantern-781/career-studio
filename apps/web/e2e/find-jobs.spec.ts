import { expect, test, type Page } from "@playwright/test";
import { expectNoA11yViolations } from "./helpers";

// The test API has no job listings service, so its answers are stood in for here. Caching and limits are
// tested against the API itself.
const job = (id: string, more: object = {}) => ({
  id,
  title: "Senior Backend Engineer",
  company: "Contoso Mutual",
  location: "Chicago, IL, US",
  remote: true,
  postedAt: new Date(Date.now() - 3 * 3_600_000).toISOString(),
  source: "LinkedIn",
  applyUrl: `https://jobs.example/apply/${id}`,
  description: "Design and build microservices in C# and ASP.NET Core.\n\nDeploy them to Azure in Docker containers and tune SQL Server queries for the policy platform.",
  employmentType: "FULLTIME",
  salary: "$120,000 to 150,000 a year",
  matchedSkills: ["C#", "ASP.NET Core"],
  matchedTopStrengths: 1,
  sources: ["LinkedIn", "Dice"],
  categories: ["linkedin", "dice", "direct"],
  ...more,
});

async function standIn(page: Page, items: object[], asked: string[] = []) {
  await page.route("**/api/v1/job-search/defaults", (route) =>
    route.fulfill({ json: { configured: true, keywords: "Backend Engineer", location: "Chicago, IL", skillWords: "C#, SQL Server", searchesLeftToday: 15, skills: 6 } }),
  );
  await page.route("**/api/v1/job-search?*", async (route) => {
    asked.push(new URL(route.request().url()).search);
    await route.fulfill({ json: { configured: true, items, fromKept: false, fetchedAt: new Date().toISOString(), searchesLeftToday: 14, page: 1, hasMore: false, skillsCompared: 6 } });
  });
}

test.describe("Find jobs", () => {
  test("opens with the latest jobs for the profile's role, and a listing goes straight into tailoring", async ({ page }) => {
    const asked: string[] = [];
    await standIn(
      page,
      [job("1"), job("2", { title: "<img src=x onerror=alert(1)> Platform Engineer", company: null, remote: false, salary: null, applyUrl: null, postedAt: null, source: null, matchedSkills: [], sources: [], categories: ["vendor"] })],
      asked,
    );
    await page.goto("/find-jobs");

    // The search starts from the profile without being asked.
    await expect(page.getByRole("heading", { level: 2, name: "2 jobs" })).toBeVisible();
    await expect(page.getByLabel("Job title", { exact: true })).toHaveValue("Backend Engineer");
    await expect(page.getByLabel(/Skills or keywords/)).toHaveValue("C#, SQL Server");
    await expect(page.getByText("The skills are the strongest ones in your profile.")).toBeVisible();
    await expect(page.getByLabel(/Location/)).toHaveValue("Chicago, IL");
    expect(asked[0]).toBe("?keywords=Backend+Engineer&skills=C%23%2C+SQL+Server&location=Chicago%2C+IL&posted=today");
    await expect(page.getByText("14 new searches left today.")).toBeVisible();

    const first = page.getByRole("listitem").filter({ hasText: "Contoso Mutual" });
    await expect(first).toContainText("Contoso Mutual · Chicago, IL, US · Remote · Full time · $120,000 to 150,000 a year");
    await expect(first).toContainText("Posted 3 hours ago · on LinkedIn, Dice");

    // Tabs sort what came back by where it was found and who posted it; a listing can be in several.
    const tabs = page.getByRole("group", { name: "Show jobs from" });
    await expect(tabs.getByRole("button", { name: /^All 2$/ })).toHaveAttribute("aria-pressed", "true");
    await tabs.getByRole("button", { name: /^Prime vendors 1$/ }).click();
    await expect(page.getByRole("list", { name: "Jobs found" }).getByRole("heading", { level: 3 })).toHaveCount(1);
    await tabs.getByRole("button", { name: /^Monster 0$/ }).click();
    await expect(page.getByText("None of these 2 listings were found on Monster.")).toBeVisible();
    await tabs.getByRole("button", { name: /^Dice 1$/ }).click();
    await expect(page.getByRole("list", { name: "Jobs found" }).getByRole("heading", { level: 3 })).toHaveText(["Senior Backend Engineer"]);
    await tabs.getByRole("button", { name: /^All 2$/ }).click();
    const link = first.getByRole("link", { name: /Open listing/ });
    await expect(link).toHaveAttribute("href", "https://jobs.example/apply/1");
    await expect(link).toHaveAttribute("rel", /noopener/);
    await expect(link).toHaveAttribute("target", "_blank");

    // What a listing says is shown as text, never run or drawn as markup; one without a link offers none.
    await expect(first.getByRole("list", { name: "Names 2 of your skills, 1 of them a top strength" }).getByRole("listitem")).toHaveText(["C#", "ASP.NET Core"]);
    const second = page.getByRole("listitem").filter({ hasText: "Platform Engineer" });
    await expect(second.getByText("Names none of the skills in your profile.")).toBeVisible();
    // Most recent on top to begin with; the other order is the best match for the skills.
    await expect(page.getByLabel("Sort by")).toHaveValue("recent");
    await page.getByLabel("Sort by").selectOption("skills");
    await expect(page.getByRole("list", { name: "Jobs found" }).getByRole("heading", { level: 3 }).first()).toHaveText("Senior Backend Engineer");
    await expect(second.getByRole("heading", { level: 3 })).toHaveText("<img src=x onerror=alert(1)> Platform Engineer");
    await expect(second.locator("img")).toHaveCount(0);
    await expect(second.getByRole("link", { name: /Open listing/ })).toHaveCount(0);
    await expect(second).toContainText("Posting date not given");

    await first.getByText("Job description").click();
    await expect(first.getByText("Deploy them to Azure in Docker containers")).toBeVisible();
    await expectNoA11yViolations(page);

    await first.getByRole("button", { name: /Tailor my resume/ }).click();
    await expect(page).toHaveURL(/\/jobs#tailor$/);
    await expect(page.getByText("The job is filled in from the listing")).toBeVisible();
    await expect(page.getByLabel("Job title")).toHaveValue("Senior Backend Engineer");
    await expect(page.getByLabel(/Client/).first()).toHaveValue("Contoso Mutual");
    await expect(page.getByLabel("Job description")).toHaveValue(/Design and build microservices in C# and ASP\.NET Core\./);

    // It was a one-time hand-off: opening Jobs again starts with an empty form.
    await page.goto("/jobs");
    await expect(page.getByLabel("Job title")).toHaveValue("");
  });

  test("a search of one's own is checked, sent, and says when nothing or a limit comes back", async ({ page }) => {
    const asked: string[] = [];
    await standIn(page, [], asked);
    await page.goto("/find-jobs");
    await expect(page.getByRole("heading", { level: 2, name: "No jobs found" })).toBeVisible();

    await page.getByLabel("Job title", { exact: true }).fill(" ");
    await page.getByLabel(/Skills or keywords/).fill("");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page.getByText("Enter a job title or some skills.")).toBeVisible();
    await expect(page.getByLabel("Job title", { exact: true })).toBeFocused();
    expect(asked).toHaveLength(1);

    await page.getByLabel("Job title", { exact: true }).fill("Data Engineer");
    await page.getByLabel(/Location/).fill("");
    await page.getByLabel("Posted").selectOption("today");
    await page.getByLabel("Remote only").check();
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page.getByRole("heading", { level: 2, name: "No jobs found" })).toBeFocused();
    expect(asked[1]).toBe("?keywords=Data+Engineer&remote=true&posted=today");
    await expectNoA11yViolations(page);

    await page.unroute("**/api/v1/job-search?*");
    await page.route("**/api/v1/job-search?*", (route) =>
      route.fulfill({
        status: 429,
        contentType: "application/problem+json",
        body: JSON.stringify({ status: 429, code: "search_limit_reached", detail: "You have used today's job searches. Searches you already made today still open; new ones start again tomorrow." }),
      }),
    );
    await page.getByLabel("Job title", { exact: true }).fill("Platform Engineer");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "The search did not work." })).toContainText("You have used today's job searches.");
  });

  test("says so on a copy with no listings service", async ({ page }) => {
    await page.goto("/find-jobs");
    await expect(page.getByText("Job search is not set up on this copy")).toBeVisible();
    await expect(page.getByRole("search")).toHaveCount(0);
    await expectNoA11yViolations(page);
  });
});

test.describe("Find jobs without an account", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("a free try is shown a preview there; the full search stays with accounts", async ({ page }) => {
    expect((await page.request.post("/api/v1/auth/guest", { headers: { "X-CareerStudio-Client": "web" } })).status()).toBe(204);
    await page.goto("/find-jobs");
    // Not turned away: the same preview as on the start page, and what an account adds.
    await expect(page.getByRole("heading", { level: 1, name: "Find jobs" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Look at real jobs, no account needed" }).getByRole("button", { name: "Show me jobs" })).toBeVisible();
    await expect(page.getByRole("region", { name: "What an account adds" })).toBeVisible();
    // The full search itself is refused by the server, whatever the page shows.
    expect((await page.request.get("/api/v1/job-search?keywords=Backend%20Engineer")).status()).toBe(403);
  });

});
