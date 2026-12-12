import { expect, test } from "@playwright/test";
import { expectNoA11yViolations } from "./helpers";

const headers = { "X-CareerStudio-Client": "web" };

// Jobs read from employers' own boards (ADR 0048). The boards themselves are never asked in these tests: the
// registry's answers are stood in for, and the reading of real boards is tested against the API with fakes.
test.describe("Job sources", () => {
  test("the owner adds boards, switches them on and reads them, and follows the reading to its end", async ({ page }) => {
    interface Board { id: string; name: string; ats: string; boardId: string; boardAddress: string; enabled: boolean; lastRunAt: string | null; lastSuccessAt: string | null; lastError: string | null; activeJobs: number }
    const board = (id: string, name: string, more: Partial<Board> = {}): Board => ({
      id, name, ats: "greenhouse", boardId: name.toLowerCase(), boardAddress: `https://boards.greenhouse.io/${name.toLowerCase()}`, enabled: false,
      lastRunAt: null, lastSuccessAt: null, lastError: null, activeJobs: 0, ...more,
    });
    let items: Board[] = [];
    let polls = 0;
    let reading = false;
    const answer = () => {
      const running = reading && polls < 2;
      if (reading && !running) {
        reading = false;
        items = items.map((e) => (e.enabled ? { ...e, activeJobs: e.name === "Fabrikam" ? 0 : 120, lastSuccessAt: e.name === "Fabrikam" ? null : new Date().toISOString(), lastError: e.name === "Fabrikam" ? "There is no board with that name." : null } : e));
      }
      return {
        shown: false, running, done: running ? polls : 0, total: running ? 2 : 0, activeJobs: items.reduce((n, e) => n + e.activeJobs, 0), addedToday: items.reduce((n, e) => n + e.activeJobs, 0),
        employers: items.length, enabledEmployers: items.filter((e) => e.enabled).length, items, systems: ["greenhouse", "lever", "ashby"],
      };
    };
    await page.route("**/api/v1/job-inventory**", async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      if (request.method() === "GET") {
        if (reading) polls++;
        return route.fulfill({ json: answer() });
      }
      if (path.endsWith("/seed")) items = [board("1", "Contoso"), board("2", "Fabrikam")];
      else if (path.endsWith("/run")) {
        reading = true;
        polls = 0;
        return route.fulfill({ status: 202, json: answer() });
      } else if (path.endsWith("/employers") && request.method() === "POST") {
        const body = request.postDataJSON() as { name: string; ats: string; boardId: string };
        if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(body.boardId))
          return route.fulfill({ status: 422, contentType: "application/problem+json", json: { status: 422, code: "validation_failed", title: "Invalid", errors: { boardId: ["Give the board's name as it appears in its address: letters, digits, dots and hyphens."] } } });
        items = [...items, board("3", body.name, { ats: body.ats, boardId: body.boardId, boardAddress: `https://jobs.lever.co/${body.boardId}` })];
      } else if (request.method() === "PUT") {
        const { enabled } = request.postDataJSON() as { enabled: boolean };
        const id = path.endsWith("/employers") ? null : path.split("/").pop();
        items = items.map((e) => (id === null || e.id === id ? { ...e, enabled } : e));
      }
      return route.fulfill({ json: answer() });
    });

    // The test account is not the owner: stand in for the owner's session.
    await page.route("**/api/v1/auth/session", async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, json: { ...(await response.json()), owner: true } });
    });
    await page.route("**/api/v1/ai-usage", (route) => route.fulfill({ json: { calls: [], totals: [] } }));

    // Settings is in tabs, so that nothing is at the bottom of a long page: this part has its own, by address too.
    await page.goto("/settings");
    const tabs = page.getByRole("tablist", { name: "Settings" });
    await expect(tabs.getByRole("tab")).toHaveText(["Account", "Job sources", "AI usage"]);
    await expect(page.getByRole("region", { name: "Job sources: employers’ own boards" })).toBeHidden();
    await tabs.getByRole("tab", { name: "Job sources" }).click();
    await expect(page).toHaveURL(/\/settings#sources$/);
    await page.reload();
    await expect(tabs.getByRole("tab", { name: "Job sources" })).toHaveAttribute("aria-selected", "true");
    const section = page.getByRole("region", { name: "Job sources: employers’ own boards" });
    await expect(section.getByText("Not shown in Find jobs yet")).toBeVisible();
    await expect(section.getByRole("button", { name: "Read the boards now" })).toBeDisabled();

    // The proposed boards arrive switched off: nothing is read until the owner says which.
    await section.getByRole("button", { name: "Add the proposed boards" }).click();
    const rows = section.getByRole("table").getByRole("row");
    await expect(rows).toHaveCount(3);
    await expect(section.getByRole("checkbox", { name: "On (read Contoso)" })).not.toBeChecked();
    await expect(section.getByRole("link", { name: /Greenhouse: contoso/ })).toHaveAttribute("href", "https://boards.greenhouse.io/contoso");
    await expectNoA11yViolations(page);

    // A board is added by name; one that is not a plain name is refused, and the page says what the server said.
    await section.getByLabel("Employer", { exact: true }).fill("Tailspin");
    await section.getByLabel("Hiring system").selectOption("lever");
    await section.getByLabel("Board name").fill("../admin");
    await section.getByRole("button", { name: "Add", exact: true }).click();
    await expect(section.getByRole("alert")).toContainText("letters, digits, dots and hyphens");
    await section.getByLabel("Board name").fill("tailspin");
    await section.getByRole("button", { name: "Add", exact: true }).click();
    await expect(rows).toHaveCount(4);
    await expect(section.getByRole("link", { name: /Lever: tailspin/ })).toBeVisible();

    // Switched on, the boards are read behind the page, which follows the reading and says when it has finished.
    // The tick follows the server's answer, not the click: it shows only once the board really is switched on.
    await section.getByRole("checkbox", { name: "On (read Contoso)" }).click();
    await expect(section.getByRole("checkbox", { name: "On (read Contoso)" })).toBeChecked();
    await section.getByRole("checkbox", { name: "On (read Fabrikam)" }).click();
    await expect(section.getByRole("checkbox", { name: "On (read Fabrikam)" })).toBeChecked();
    await expect(section.getByText("2 of 3")).toBeVisible();
    await section.getByRole("button", { name: "Read the boards now" }).click();
    await expect(section.getByRole("button", { name: /Reading… \d of 2/ })).toBeDisabled();
    await expect(section.getByRole("button", { name: "Read the boards now" })).toBeEnabled({ timeout: 15_000 });
    await expect(section.getByText("Finished reading. 120 open jobs are kept.").first()).toBeAttached();
    // What each board brought, and what went wrong with the one that could not be read.
    await expect(rows.filter({ hasText: "Contoso" })).toContainText("120");
    await expect(rows.filter({ hasText: "Fabrikam" })).toContainText("There is no board with that name.");
    await expectNoA11yViolations(page);
  });

  test("a job from an employer's own board is marked, has its own tab, and applying keeps it as applied for", async ({ page, request, context }) => {
    const title = `Direct job ${Date.now().toString(36)}`;
    const listing = (id: string, more: object) => ({
      id, title, company: "Contoso Mutual", location: "Chicago, IL", remote: false, postedAt: new Date().toISOString(), source: "Contoso Mutual careers",
      applyUrl: `https://boards.example/contoso/${id}/apply`, description: "Design and build services in C# and ASP.NET Core for the policy platform, and run them in Azure.",
      employmentType: "Full-time", salary: null, matchedSkills: [], matchedTopStrengths: 0, sources: ["Contoso Mutual careers"], categories: ["employer"], fromEmployer: true, ...more,
    });
    await page.route("**/api/v1/job-search/defaults", (route) => route.fulfill({ json: { configured: true, keywords: "Backend Engineer", location: "", skillWords: "", searchesLeftToday: 15, skills: 0 } }));
    const asked: string[] = [];
    await page.route("**/api/v1/job-search?*", (route) => {
      asked.push(new URL(route.request().url()).searchParams.get("posted") ?? "");
      return route.fulfill({
        json: {
          configured: true, fromKept: false, fetchedAt: new Date().toISOString(), searchesLeftToday: 14, page: 1, hasMore: false, skillsCompared: 0, employerJobsOpen: 37,
          items: [listing("d1", {}), listing("s1", { title: "From a job site", source: "LinkedIn", sources: ["LinkedIn"], categories: ["linkedin"], fromEmployer: false, applyUrl: "https://boards.example/site/s1" })],
        },
      });
    });
    // The employer's page is never really opened by the test.
    await context.route("https://boards.example/**", (route) => route.fulfill({ contentType: "text/html", body: "<title>Apply</title>" }));

    await page.goto("/find-jobs");
    const list = page.getByRole("list", { name: "Jobs found" });
    const direct = list.getByRole("listitem").filter({ hasText: title });
    await expect(direct.getByText("Direct from the employer")).toBeVisible();
    await expect(list.getByRole("listitem").filter({ hasText: "From a job site" }).getByText("Direct from the employer")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Employers' own sites 1" })).toBeVisible();
    // The page opens on the past day, when few of an employer's jobs were posted: it says how many are open in
    // all, and one press shows them.
    const more = page.getByRole("note").filter({ hasText: "37 open jobs like this on employers’ own sites" });
    await expect(more).toContainText("Only 1 was posted in the past 24 hours.");
    await more.getByRole("button", { name: "Show all 37" }).click();
    await expect(page.getByLabel("Posted")).toHaveValue("all");
    await expect(more).toHaveCount(0);
    // "Any time" is the search with no period given.
    await expect.poll(() => asked).toEqual(["today", ""]);
    const apply = direct.getByRole("link", { name: /^Apply on the employer’s site/ });
    await expect(apply).toHaveAttribute("href", "https://boards.example/contoso/d1/apply");
    await expect(apply).toHaveAttribute("rel", /noopener noreferrer nofollow/);
    await expect(list.getByRole("listitem").filter({ hasText: "From a job site" }).getByRole("link", { name: /^Apply for/ })).toBeVisible();
    await expectNoA11yViolations(page);

    // Applying opens the employer's page in another tab; back here the person is asked whether they applied.
    const [other] = await Promise.all([context.waitForEvent("page"), apply.click()]);
    await other.close();
    await expect(direct.getByText(`Did you apply for ${title}?`)).toBeVisible();
    await direct.getByRole("button", { name: "Not yet" }).click();
    await expect(direct.getByText(`Did you apply for ${title}?`)).toHaveCount(0);

    const [again] = await Promise.all([context.waitForEvent("page"), apply.click()]);
    await again.close();
    await direct.getByRole("button", { name: "Yes, I applied" }).click();
    await expect(direct.getByText("Kept as applied for")).toBeVisible();
    const href = await direct.getByRole("link", { name: "My jobs" }).getAttribute("href");
    const id = href!.split("/").pop()!;
    try {
      const kept = (await (await request.get(`/api/v1/positions/${id}`, { headers })).json()) as { title: string; stage: string; clientName: string };
      expect([kept.title, kept.stage, kept.clientName]).toEqual([title, "applied", "Contoso Mutual"]);
      await expectNoA11yViolations(page);
    } finally {
      await request.delete(`/api/v1/positions/${id}`, { headers });
    }
  });
});
