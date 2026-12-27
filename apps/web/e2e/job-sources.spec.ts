import { expect, test } from "./fixtures";
import { expectNoA11yViolations } from "./helpers";
import { PATH, AT } from "./routes";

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
    await page.goto(PATH.settings);
    const tabs = page.getByRole("tablist", { name: "Settings" });
    await expect(tabs.getByRole("tab")).toHaveText(["Account", "Job sources", "Acquisition", "AI usage"]); // (Sprint 04 review m9: Email is its own page, /me/email)
    await expect(page.getByRole("region", { name: "Job sources: employers’ own boards" })).toBeHidden();
    await tabs.getByRole("tab", { name: "Job sources" }).click();
    await expect(page).toHaveURL(AT.settingsSources);
    await page.reload();
    await expect(tabs.getByRole("tab", { name: "Job sources" })).toHaveAttribute("aria-selected", "true");
    const section = page.getByRole("region", { name: "Job sources: employers’ own boards" });
    await expect(section.getByText("Not shown in Search jobs yet")).toBeVisible();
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

  test("the owner finds more employers' boards, and switches on only those whose name was confirmed", async ({ page }) => {
    type Board = { id: string; name: string; ats: string; boardId: string; boardAddress: string; enabled: boolean; lastRunAt: null; lastSuccessAt: null; lastError: null; activeJobs: number; industry: string; origin: string; nameConfirmed: boolean; nextRunAt: null };
    const found = (id: string, name: string, ats: string, nameConfirmed: boolean): Board => ({
      id, name, ats, boardId: name.toLowerCase().replace(/ /g, ""), boardAddress: `https://example.test/${id}`, enabled: false, lastRunAt: null, lastSuccessAt: null, lastError: null,
      activeJobs: 0, industry: "Healthcare", origin: "discovery", nameConfirmed, nextRunAt: null,
    });
    let items: Board[] = [];
    let polls = -1;
    let confirmedOnly: boolean | undefined;
    const state = () => {
      const running = polls >= 0 && polls < 2;
      if (polls >= 2 && items.length === 0) items = [found("a", "Example Clinic", "greenhouse", true), found("b", "Example Care", "lever", false)];
      const done = items.length > 0;
      return {
        shown: true, running: false, done: 0, total: 0, activeJobs: 0, addedToday: 0, employers: items.length, enabledEmployers: items.filter((e) => e.enabled).length, items,
        systems: ["greenhouse", "lever", "ashby", "smartrecruiters", "usajobs"], schedule: true, syncHours: 6,
        discovery: { running, done: running ? polls : 0, total: running ? 3 : 0, candidates: 3, pending: done ? 0 : 3, validated: done ? 2 : 0, notFound: done ? 1 : 0, errors: 0, nameMismatches: done ? 1 : 0 },
      };
    };
    await page.route("**/api/v1/job-inventory**", async (route) => {
      const request = route.request();
      if (request.method() === "GET") {
        if (polls >= 0) polls++;
        return route.fulfill({ json: state() });
      }
      if (request.url().endsWith("/discover")) {
        polls = 0;
        return route.fulfill({ status: 202, json: state() });
      }
      if (request.method() === "PUT") {
        confirmedOnly = (request.postDataJSON() as { confirmedOnly?: boolean }).confirmedOnly;
        items = items.map((e) => (confirmedOnly && !e.nameConfirmed ? e : { ...e, enabled: true }));
        return route.fulfill({ json: state() });
      }
      return route.fulfill({ json: state() });
    });
    await page.route("**/api/v1/auth/session", async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, json: { ...(await response.json()), owner: true } });
    });

    await page.goto(PATH.settingsSources);
    const section = page.getByRole("region", { name: "Job sources: employers’ own boards" });
    const discovery = section.getByRole("group", { name: "Find employers’ boards" });
    await expect(discovery).toContainText("0 found · 0 not found · 3 still to check");
    await expect(section.getByText("every 6 hours")).toBeVisible();
    await discovery.getByRole("button", { name: "Find more employers" }).click();
    await expect(discovery.getByRole("button", { name: /Checking… \d of 3/ })).toBeDisabled();
    await expect(discovery).toContainText("2 found · 1 not found · 0 still to check · 1 named another employer and were left out", { timeout: 15_000 });
    // Everything in the directory has been checked: nothing more to find for now.
    await expect(discovery.getByRole("button", { name: "Find more employers" })).toBeDisabled();
    // A board whose system does not say whose it is is marked for the owner to check, and is not switched on with the confirmed ones.
    const rows = section.getByRole("table").getByRole("row");
    await expect(rows.filter({ hasText: "Example Care" })).toContainText("Check the name");
    await expect(rows.filter({ hasText: "Example Clinic" })).not.toContainText("Check the name");
    await expect(rows.filter({ hasText: "Example Clinic" })).toContainText("Healthcare");
    await section.getByRole("button", { name: "Switch on the confirmed ones" }).click();
    expect(confirmedOnly).toBe(true);
    await expect(rows.filter({ hasText: "Example Clinic" }).getByRole("checkbox")).toBeChecked();
    await expect(rows.filter({ hasText: "Example Care" }).getByRole("checkbox")).not.toBeChecked();
    await expectNoA11yViolations(page);
  });

  test("the Acquisition Control Center shows what was counted, and says a price it was not given is not known", async ({ page }) => {
    // Stand-in numbers: the shape the server answers with, made up for this test.
    const metrics = {
      at: new Date().toISOString(), activeJobs: 1000, unverifiedJobs: 12, closedJobs: 40, uniqueActiveJobs: 950, duplicateRate: 0.05, country: "US", relevantActiveJobs: 600, uniqueRelevantJobs: 580,
      new24h: 30, new7d: 210, closed24h: 4, closed7d: 40, postedLast7d: 120, postedLast30d: 400, postedOver90d: 200, withSalary: 300, withWorkplace: 700,
      employers: 120, employersEnabled: 100, employersFailing: 2, employersNeverRead: 0, employersNameUnconfirmed: 5, lastSuccessAt: new Date().toISOString(), dueNow: 3, schedule: true, syncHours: 6,
      sources: [
        { system: "greenhouse", employers: 80, enabled: 70, failing: 1, activeJobs: 800, uniqueActiveJobs: 760, lastSuccessAt: new Date().toISOString(), readings24h: 280, failed24h: 2, requests24h: 280, retries24h: 3, incomplete24h: 0 },
        { system: "smartrecruiters", employers: 10, enabled: 10, failing: 1, activeJobs: 200, uniqueActiveJobs: 190, lastSuccessAt: null, readings24h: 40, failed24h: 0, requests24h: 900, retries24h: 0, incomplete24h: 4 },
      ],
      industries: [{ name: "Technology", count: 700 }, { name: "Healthcare", count: 300 }],
      discovery: { running: false, done: 0, total: 0, candidates: 225, pending: 0, validated: 119, notFound: 105, errors: 0, nameMismatches: 1 },
      discoveryStages: [100, 500, 1000],
      cost: { month: "2026-12", budgetUsd: 10, boardRequests: 5000, paidRequests: 63, paidAllowance: 190, paidFeeUsd: null, paidPerRequestUsd: null, spentUsd: null, perUniqueRelevantJobUsd: null, priceKnown: false },
      recentErrors: [{ employer: "Example Clinic", system: "greenhouse", error: "The board answered 503.", at: new Date().toISOString() }],
    };
    let asked = 0;
    await page.route("**/api/v1/job-inventory/metrics", (route) => {
      asked++;
      return route.fulfill({ json: metrics });
    });
    await page.route("**/api/v1/auth/session", async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, json: { ...(await response.json()), owner: true } });
    });
    await page.goto(PATH.settings);
    expect(asked).toBe(0); // counted only when the tab is opened
    await page.getByRole("tab", { name: "Acquisition" }).click();
    await expect(page).toHaveURL(/#acquisition$/);
    const center = page.getByRole("region", { name: "Acquisition" });
    const figures = center.getByRole("definition");
    await expect(figures.first()).toContainText(/^950/);
    await expect(center).toContainText("of 1,000 listings · 5% duplicates");
    await expect(center.getByRole("table").getByRole("row").filter({ hasText: "SmartRecruiters" })).toContainText("900");
    await expect(center.getByRole("region", { name: "Cost in 2026-12" })).toContainText("$0 · 5,000 requests");
    await expect(center.getByRole("region", { name: "Cost in 2026-12" })).toContainText("63 of 190 requests");
    await expect(center.getByRole("region", { name: "Cost in 2026-12" })).toContainText("Not known: enter the plan’s price in the server’s settings");
    await expect(center.getByRole("region", { name: "Employer discovery" })).toContainText("119 employers with a board found, toward 500.");
    await expect(center.getByRole("region", { name: "Recent errors" })).toContainText("The board answered 503.");
    expect(await figures.count()).toBeGreaterThan(6);
    if (process.env.LOOK_SHOTS) await page.waitForTimeout(1500);
    if (process.env.LOOK_SHOTS) await page.screenshot({ path: `${process.env.LOOK_SHOTS}/acquisition.png`, fullPage: true });
    await expectNoA11yViolations(page);
    await center.getByRole("button", { name: "Count again" }).click();
    await expect.poll(() => asked).toBe(2);
    await page.emulateMedia({ colorScheme: "dark" });
    await expectNoA11yViolations(page);
  });

  test("the Control Center is the owner's: anyone else is not given its numbers", async ({ request }) => {
    expect((await request.get("/api/v1/job-inventory/metrics", { headers })).status()).toBe(404);
    expect((await request.post("/api/v1/job-inventory/discover", { headers })).status()).toBe(404);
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

    await page.goto(PATH.findJobs);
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
