import { expect, test, type Page } from "./fixtures";
import { expectNoA11yViolations } from "./helpers";
import { PATH, at } from "./routes";

// Sprint 03, story 7: the kind of job. Find jobs has a switch (All, Full time, Contract, Part time, Internship) with counts, the profile's
// "Looking for" is its starting choice, and Home's "New for you" says it. The listings service is stood in for; the profile is the real API.
const headers = { "X-CareerStudio-Client": "web" };
const listing = (id: string, title: string, employmentType: string | null) => ({
  id, title, company: "Contoso Mutual", location: "Chicago, IL, US", remote: false, postedAt: new Date().toISOString(), source: "LinkedIn", applyUrl: `https://jobs.example/apply/${id}`,
  description: "Design and build microservices in C# and ASP.NET Core. ".repeat(4), employmentType, salary: null, matchedSkills: ["C#"], matchedTopStrengths: 0, sources: ["LinkedIn"], categories: ["linkedin"],
});
const ALL = [listing("t1", "Full time role", "FULLTIME"), listing("t2", "Contract role", "CONTRACTOR"), listing("t3", "Another contract", "CONTRACTOR"), listing("t4", "No type given", null)];
const COUNTS = { all: 4, fulltime: 1, contract: 2, parttime: 0, internship: 0 };

async function standIn(page: Page, defaults: { jobType?: string } = {}) {
  const asked: string[] = [];
  await page.route("**/api/v1/job-search/defaults", (route) =>
    route.fulfill({ json: { configured: true, keywords: "Backend Engineer", location: "Chicago, IL", skillWords: "C#", searchesLeftToday: 15, skills: 6, ...defaults } }),
  );
  await page.route("**/api/v1/job-search?*", (route) => {
    const q = new URL(route.request().url()).searchParams;
    asked.push(q.get("type") ?? "(none)");
    const type = q.get("type") ?? defaults.jobType ?? "all";
    const items = type === "all" ? ALL : ALL.filter((l) => (type === "fulltime" ? l.employmentType === "FULLTIME" : type === "contract" ? l.employmentType === "CONTRACTOR" : false));
    return route.fulfill({ json: { configured: true, items, fromKept: false, fetchedAt: new Date().toISOString(), searchesLeftToday: 14, page: 1, hasMore: false, skillsCompared: 6, type, typeCounts: COUNTS } });
  });
  return asked;
}
const jobs = (page: Page) => page.getByRole("list", { name: "Jobs found" }).locator("> li");
const kinds = (page: Page) => page.getByRole("group", { name: "Kind of job" });

test.describe("Kind of job", () => {
  test.beforeEach(() => test.slow());

  test("Find jobs: five choices with counts; switching asks the server for that kind and is remembered for the visit", async ({ page }) => {
    const asked = await standIn(page);
    await page.goto(PATH.findJobs);
    await expect(kinds(page).getByRole("button")).toHaveText(["All 4", "Full time 1", "Contract 2", "Part time 0", "Internship 0"]);
    await expect(kinds(page).getByRole("button", { name: /^All/ })).toHaveAttribute("aria-pressed", "true");
    await expect(jobs(page)).toHaveCount(4); // the one with no stated kind is under All
    expect(asked).toEqual(["(none)"]);

    await kinds(page).getByRole("button", { name: /^Contract/ }).click();
    await expect(jobs(page)).toHaveCount(2);
    await expect(kinds(page).getByRole("button", { name: /^Contract/ })).toHaveAttribute("aria-pressed", "true");
    expect(asked.at(-1)).toBe("contract");
    // Keyboard: the buttons are in the tab order and a key press chooses.
    await kinds(page).getByRole("button", { name: /^Full time/ }).focus();
    await page.keyboard.press("Enter");
    await expect(jobs(page)).toHaveCount(1);
    expect(asked.at(-1)).toBe("fulltime");
    // Nothing found for a kind: still said, and the other choices stay.
    await kinds(page).getByRole("button", { name: /^Part time/ }).click();
    await expect(page.getByText("Try a longer period", { exact: false })).toBeVisible();
    await expect(kinds(page)).toBeVisible();

    // Remembered for the visit: opened again, the page starts with the chosen kind.
    await page.reload();
    await expect(kinds(page).getByRole("button", { name: /^Part time/ })).toHaveAttribute("aria-pressed", "true");
    expect(asked.at(-1)).toBe("parttime");
  });

  test("the profile's choice is the starting point and is not sent; a different one is", async ({ page }) => {
    const asked = await standIn(page, { jobType: "fulltime" });
    await page.goto(PATH.findJobs);
    await expect(kinds(page).getByRole("button", { name: /^Full time/ })).toHaveAttribute("aria-pressed", "true");
    expect(asked).toEqual(["(none)"]); // the server uses the profile's own choice
    await kinds(page).getByRole("button", { name: /^All/ }).click();
    await expect(jobs(page)).toHaveCount(4);
    expect(asked.at(-1)).toBe("all");
    await kinds(page).getByRole("button", { name: /^Full time/ }).click();
    expect(asked.at(-1)).toBe("(none)");
  });

  test("Profile > Target role: Looking for is saved with the profile and read back", async ({ page }) => {
    const got = await page.request.get("/api/v1/profile");
    const put = await page.request.put("/api/v1/profile", {
      headers: { ...headers, "If-Match": got.headers()["etag"]! },
      data: { skills: [], links: { linkedin: "", github: "", portfolio: "", website: "" }, fullName: "Avery Example", currentTitle: "Backend engineer", currentClient: null, targetRole: "Backend Engineer", jobType: "all" },
    });
    expect(put.ok(), `PUT /profile ${put.status()}`).toBeTruthy();
    await page.goto(PATH.profile);
    await page.getByRole("tablist", { name: "Parts of your profile" }).getByRole("tab", { name: "Target role", exact: true }).click();
    await expect(page.getByText("Looking for")).toBeVisible();
    await expect(page.getByRole("button", { name: "Edit profile" })).toBeVisible();
    await expect(async () => {
      await page.getByRole("button", { name: "Edit profile" }).click();
      await expect(page.getByLabel("Looking for")).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 20_000 });
    await expect(page.getByLabel("Looking for").locator("option")).toHaveText(["All", "Full time", "Contract", "Part time", "Internship"]);
    await expect(page.getByLabel("Looking for")).toHaveValue("all");
    await page.getByLabel("Looking for").selectOption("contract");
    await page.getByRole("button", { name: "Save profile" }).click();
    await expect(page.getByText("Profile saved.", { exact: true }).first()).toBeVisible();
    expect(((await (await page.request.get("/api/v1/profile")).json()) as { jobType: string }).jobType).toBe("contract");
    // The labels view says it too.
    await page.getByRole("tablist", { name: "Parts of your profile" }).getByRole("tab", { name: "Target role", exact: true }).click();
    await expect(page.getByRole("definition").filter({ hasText: "Contract" })).toBeVisible();
    // And Find jobs starts there (no preference is sent: the server uses it).
    await page.unroute("**/api/v1/job-search/defaults").catch(() => undefined);
    const asked = await standIn(page, { jobType: "contract" });
    await page.goto(PATH.findJobs);
    await expect(kinds(page).getByRole("button", { name: /^Contract/ })).toHaveAttribute("aria-pressed", "true");
    expect(asked[0]).toBe("(none)");
    // Put it back so other specs on this account start as they expect.
    const again = await page.request.get("/api/v1/profile");
    await page.request.put("/api/v1/profile", { headers: { ...headers, "If-Match": again.headers()["etag"]! }, data: { skills: [], links: { linkedin: "", github: "", portfolio: "", website: "" }, fullName: "Avery Example", currentTitle: "Backend engineer", currentClient: null, targetRole: "Backend Engineer", jobType: "all" } });
  });

  test("Home: New for you says the kind, and says nothing for All", async ({ page }) => {
    for (const [jobType, expected] of [["fulltime", "Full time · Backend engineer"], ["all", null]] as const) {
      await page.route("**/api/v1/profile", async (route) => {
        const real = await route.fetch();
        const body = (await real.json()) as Record<string, unknown>;
        await route.fulfill({ response: real, json: { ...body, fullName: "Avery Example", currentTitle: "Backend engineer", targetRole: null, jobType, baseResume: { id: "00000000-0000-7000-8000-00000000d001", name: "Avery base", updatedAt: new Date().toISOString() } } });
      });
      await page.route("**/api/v1/job-search/latest", (route) =>
        route.fulfill({ json: { configured: true, canSearch: true, items: [ALL[1]], fetchedAt: new Date().toISOString(), searchesLeftToday: 14, total: 1 } }),
      );
      await page.goto(PATH.today);
      const section = page.locator("#home-col-new, .hm-preview").first();
      await expect(section.getByRole("heading", { name: /New (jobs )?for you/ })).toBeVisible();
      if (expected) await expect(section).toContainText(expected);
      else await expect(section).not.toContainText("Full time");
      await page.unroute("**/api/v1/profile");
      await page.unroute("**/api/v1/job-search/latest");
    }
  });

  for (const mode of ["light", "dark"] as const) {
    for (const [label, size] of [["desktop", { width: 1360, height: 900 }], ["phone", { width: 390, height: 844 }]] as const) {
      test(`axe: Find jobs with the kind switch, ${mode}, ${label}`, async ({ page }) => {
        await page.setViewportSize(size);
        await page.addInitScript((m) => localStorage.setItem("careerstudio:theme", JSON.stringify({ mode: m })), mode);
        await standIn(page);
        await page.goto(PATH.findJobs);
        // (Changed on purpose, Sprint 04 story 4: on a phone the kind of job is one select, not five buttons.)
        const phone = size.width < 761;
        // (Changed on purpose, Sprint 04b last UX round: on a phone the kind select sits inside "Sort and filter", one tap away.)
        if (phone) await page.getByTestId("find-refine").getByText("Sort and filter").click();
        await expect(phone ? page.getByRole("combobox", { name: "Kind of job" }) : kinds(page)).toBeVisible();
        await expect(page.getByRole("main").locator(".btn-primary:visible").first()).toBeVisible();
        await expectNoA11yViolations(page);
        if (phone) await page.getByRole("combobox", { name: "Kind of job" }).selectOption("contract");
        else await kinds(page).getByRole("button", { name: /^Contract/ }).click();
        await expect(jobs(page)).toHaveCount(2);
        await expectNoA11yViolations(page);
      });
    }
  }
});
