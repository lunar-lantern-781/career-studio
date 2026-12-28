import { expect, test, type Page } from "@playwright/test";
import { expectNoA11yViolations, seedBaseResume, unique } from "./helpers";
import { PATH, AT, at, jobTab } from "./routes";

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
    await seedBaseResume(page.request); // the one-step tailor proposes changes from a saved base resume
    const asked: string[] = [];
    await standIn(
      page,
      [job("1"), job("2", { title: "<img src=x onerror=alert(1)> Platform Engineer", company: null, remote: false, salary: null, applyUrl: null, postedAt: null, source: null, matchedSkills: [], sources: [], categories: ["vendor"] })],
      asked,
    );
    await page.goto(PATH.findJobs);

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
    const link = first.getByRole("link", { name: /^Apply for/ });
    await expect(link).toHaveAttribute("href", "https://jobs.example/apply/1");
    await expect(link).toHaveAttribute("rel", /noopener/);
    await expect(link).toHaveAttribute("target", "_blank");

    // What a listing says is shown as text, never run or drawn as markup; one without a link offers none.
    await expect(first.getByRole("list", { name: "Names 2 of your skills, 1 top strength" }).getByRole("listitem")).toHaveText(["C#", "ASP.NET Core"]);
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

    // Changed on purpose (Sprint 03, story 3): one step. The job and its proposal are made together and the person lands on the
    // job's Tailor tab, not on a second form on My jobs.
    const sent: { title?: string; clientName?: string; description?: string; applyUrl?: string }[] = [];
    page.on("request", (r) => {
      if (r.method() === "POST" && r.url().endsWith("/api/v1/positions/from-listing")) sent.push(r.postDataJSON());
    });
    await first.getByRole("button", { name: /Tailor my resume/ }).click();
    await expect(page).toHaveURL(AT.anyJob("#tailor$"));
    // What the listing said reached the job: its title, company, description and posting.
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ title: "Senior Backend Engineer", clientName: "Contoso Mutual", applyUrl: "https://jobs.example/apply/1" });
    expect(sent[0]!.description).toContain("Design and build microservices in C# and ASP.NET Core.");
    const made = new URL(page.url()).pathname.split("/").pop()!;
    try {
      await expect(page.getByRole("heading", { level: 1, name: "Senior Backend Engineer" })).toBeVisible();
      await expect(jobTab(page, "resume")).toHaveAttribute("aria-selected", "true");
      await expect(page.getByRole("heading", { name: "Tailored resume" })).toBeVisible();
    } finally {
      await page.request.delete(`/api/v1/positions/${made}`, { headers: { "X-CareerStudio-Client": "web" } });
    }
  });

  test("a listing leads to interview preparation: made once on arrival, and only shown when it already exists", async ({ page, request }) => {
    const headers = { "X-CareerStudio-Client": "web" };
    const title = `Prep from a listing ${Date.now().toString(36)}`;
    await standIn(page, [job("p1", { title }), job("p2", { title: "Says too little", description: "Build things." })]);
    const made: string[] = [];
    page.on("request", (r) => {
      if (r.method() === "POST" && /\/api\/v1\/positions\/[0-9a-f-]{36}\/prep$/.test(new URL(r.url()).pathname)) made.push(r.url());
    });
    await page.goto(PATH.findJobs);
    const listing = page.getByRole("list", { name: "Jobs found" }).getByRole("listitem").filter({ hasText: title });
    await expect(listing.getByRole("button", { name: /^Prepare for the interview/ })).toBeVisible();
    await expectNoA11yViolations(page);

    // A listing with hardly a description cannot be prepared from: it says so, and keeps nothing.
    const thin = page.getByRole("list", { name: "Jobs found" }).getByRole("listitem").filter({ hasText: "Says too little" });
    await thin.getByRole("button", { name: /^Prepare for the interview/ }).click();
    await expect(thin.getByRole("alert")).toContainText("says too little to prepare from");
    await expect(page).toHaveURL(AT.findJobs);

    // The job is kept, its page opens on Interview prep, and the preparation is made without another press: once.
    await listing.getByRole("button", { name: /^Prepare for the interview/ }).click();
    await expect(page).toHaveURL(AT.anyJob("\\?prepare=1#prepare$"));
    const id = new URL(page.url()).pathname.split("/").pop()!;
    try {
      await expect(jobTab(page, "prep")).toHaveAttribute("aria-selected", "true");
      const panel = page.getByRole("region", { name: "Prepare for the interview" });
      await expect(panel.getByRole("heading", { name: "Your preparation" }).or(panel.getByRole("alert"))).toBeVisible();
      expect(made).toHaveLength(1);
      const done = await panel.getByRole("heading", { name: "Your preparation" }).isVisible();

      // Back on Find jobs the same listing is that kept job. With a preparation it says so and only shows it:
      // nothing is made again, on arrival or on a reload.
      await page.goto(PATH.findJobs);
      const again = page.getByRole("list", { name: "Jobs found" }).getByRole("listitem").filter({ hasText: title });
      if (done) {
        await again.getByRole("button", { name: /^See my interview preparation/ }).click();
        await expect(page).toHaveURL(new RegExp(`/jobs/${id}#prepare$`));
        await expect(page.getByRole("region", { name: "Prepare for the interview" }).getByRole("heading", { name: "Your preparation" })).toBeVisible();
        await page.goto(PATH.job(id, "prepare", "prepare=1"));
        await expect(page.getByRole("region", { name: "Prepare for the interview" }).getByRole("heading", { name: "Your preparation" })).toBeVisible();
        expect(made).toHaveLength(1);
      } else {
        // The test account's profile could not be prepared from: the kept job is still the one used, not a second.
        await again.getByRole("button", { name: /^Prepare for the interview/ }).click();
        await expect(page).toHaveURL(new RegExp(`/jobs/${id}\\?prepare=1#prepare$`));
      }
      const kept = ((await (await request.get("/api/v1/positions", { headers })).json()) as { items: { title: string }[] }).items.filter((p) => p.title === title);
      expect(kept).toHaveLength(1);
    } finally {
      await request.delete(`/api/v1/positions/${id}`, { headers });
    }
  });

  test("a job kept from a listing offers its next steps: apply at the posting, update where it stands, or reply to the recruiter", async ({ page, request, context }) => {
    const headers = { "X-CareerStudio-Client": "web" };
    const title = `Next steps ${Date.now().toString(36)}`;
    // The second is plainly older: the list is newest first, and two made in the same moment could come in either order.
    await standIn(page, [job("n1", { title }), job("n2", { title: `${title} direct`, postedAt: new Date(Date.now() - 5 * 3_600_000).toISOString(), fromEmployer: true, applyUrl: "https://careers.example/apply/n2" })]);
    // The postings are other sites: they are not opened in tests.
    await context.route("https://jobs.example/**", (route) => route.fulfill({ body: "posting" }));
    await context.route("https://careers.example/**", (route) => route.fulfill({ body: "posting" }));
    await page.goto(PATH.findJobs);
    const listing = page.getByRole("list", { name: "Jobs found" }).getByRole("listitem").filter({ hasText: title }).first();
    await listing.getByRole("button", { name: /^Prepare for the interview/ }).click();
    await expect(page).toHaveURL(AT.anyJob("\\?prepare=1#prepare$"));
    const id = new URL(page.url()).pathname.split("/").pop()!;
    try {
      // (Changed on purpose, Sprint 04: the next step is a card with one button, the stage is the track, and the reply is the Note tab. Apply on the
      // posting is the next step once the resume is tailored, so the resume is stood in as made.)
      await page.route(`**/api/v1/positions/${id}/tailoring`, (route) =>
        route.request().method() === "GET"
          ? route.fulfill({ json: { aiEnabled: false, tailoring: { id: "00000000-0000-7000-8000-00000000f100", status: "applied", method: "basic", model: null, createdAt: new Date().toISOString(), changes: [], droppedCount: 0, tailoredResume: { id: "00000000-0000-7000-8000-00000000f001", name: "Tailored for the role" }, warnings: [] } } })
          : route.continue(),
      );
      await page.reload();
      const apply = page.getByTestId("next-step");
      await expect(apply).toHaveText(/^Apply on LinkedIn/);
      await expect(apply).toHaveAttribute("href", "https://jobs.example/apply/n1");
      await expect(apply).toHaveAttribute("target", "_blank");
      await expect(apply).toHaveAttribute("rel", /noopener/);
      await expect(page.getByTestId("stage-tailored")).toHaveAttribute("aria-current", "step");
      await expectNoA11yViolations(page);

      // Applying happens on the posting's own site; the app records it only when the person says so.
      const popup = page.waitForEvent("popup");
      await apply.click();
      await (await popup).close();
      await expect(page.getByTestId("stage-tailored")).toHaveAttribute("aria-current", "step");
      await page.getByTestId("next-applied-elsewhere").click();
      await expect(page.getByTestId("stage-applied")).toHaveAttribute("aria-current", "step");
      // Where it stands can be moved on from the track too, and is kept.
      await page.getByTestId("stage-interviewing").click();
      await page.getByTestId("stage-interview-set").click();
      await expect(page.getByTestId("stage-interviewing")).toHaveAttribute("aria-current", "step");
      await expect.poll(async () => ((await (await request.get(`/api/v1/positions/${id}`, { headers })).json()) as { stage: string }).stage).toBe("interviewing");
      await page.reload();
      await expect(page.getByTestId("stage-interviewing")).toHaveAttribute("aria-current", "step");

      // The reply is a tab of the job's page (a Note, for a job that did not come from an email).
      await jobTab(page, "reply").click();
      await expect(page.getByRole("region", { name: "Reply to the recruiter" })).toBeVisible();
    } finally {
      await request.delete(`/api/v1/positions/${id}`, { headers });
    }

    // A listing from an employer's own board says so; a job typed in by hand has no posting to offer.
    await page.goto(PATH.findJobs);
    await page.getByRole("list", { name: "Jobs found" }).getByRole("listitem").filter({ hasText: `${title} direct` }).getByRole("button", { name: /^Prepare for the interview/ }).click();
    await expect(page).toHaveURL(AT.anyJob("\\?prepare=1#prepare$"));
    const direct = new URL(page.url()).pathname.split("/").pop()!;
    const typed = ((await (await request.post("/api/v1/positions", { headers, data: { title: `${title} typed`, description: "Design and build microservices in C# and ASP.NET Core for a policy platform." } })).json()) as { id: string }).id;
    try {
      // The posting's address and where it was found are kept with the job (the Apply step shows them once the resume is tailored).
      const kept = (await (await request.get(`/api/v1/positions/${direct}`, { headers })).json()) as { applyUrl: string | null };
      expect(kept.applyUrl).toBe("https://careers.example/apply/n2");
      await page.goto(PATH.job(typed));
      await jobTab(page, "reply").click();
      await expect(page.getByRole("region", { name: "Reply to the recruiter" })).toBeVisible();
      const noPosting = (await (await request.get(`/api/v1/positions/${typed}`, { headers })).json()) as { applyUrl: string | null };
      expect(noPosting.applyUrl).toBeNull(); // a job typed in by hand has no posting to offer
    } finally {
      await request.delete(`/api/v1/positions/${direct}`, { headers });
      await request.delete(`/api/v1/positions/${typed}`, { headers });
    }
  });

  test("a card opens the listing's own page from anywhere on it; its buttons keep their own action", async ({ page }) => {
    // A title of its own: a job with the same title and company kept by an earlier test in this account would make Prepare open it.
    const title = unique("Card role");
    await standIn(page, [job("1", { title }), job("2", { title: "Platform Engineer" })]);
    await page.goto(PATH.findJobs);
    await expect(page.getByRole("heading", { level: 2, name: "2 jobs" })).toBeVisible();
    const card = page.getByRole("listitem").filter({ hasText: title }).first();
    await expect(card.getByRole("link", { name: title, exact: true })).toHaveAttribute("href", PATH.listing("1"));
    // A button inside does only its own action: Prepare does not open the page.
    await page.route("**/api/v1/positions", (route) => route.abort());
    await card.getByRole("button", { name: /^Prepare for the interview/ }).click();
    await expect(page).toHaveURL(AT.findJobs);
    // The empty top-left corner of the card (not the title) opens it.
    await card.click({ position: { x: 4, y: 4 } });
    await expect(page).toHaveURL(at(PATH.listing("1")));
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  });

  test("+N more shows the skills a card had no room for, in place, and toggles back", async ({ page }) => {
    const many = Array.from({ length: 11 }, (_, i) => `Skill${i + 1}`);
    await standIn(page, [job("1", { matchedSkills: many })]);
    await page.goto(PATH.findJobs);
    await expect(page.getByRole("heading", { level: 2, name: "1 job" })).toBeVisible();
    const card = page.getByRole("listitem").filter({ hasText: "Contoso Mutual" }).first();
    const more = card.getByRole("button", { name: /^\+3 more/ });
    await expect(more).toHaveAttribute("aria-expanded", "false");
    await expect(more).toHaveAttribute("title", "Skill9, Skill10, Skill11");
    await expect(card.getByText("Skill9", { exact: true })).toHaveCount(0);
    await more.click();
    // Nothing navigated: the card is still on Find jobs and shows the rest as chips.
    await expect(page).toHaveURL(AT.findJobs);
    await expect(card.getByText("Skill11", { exact: true })).toBeVisible();
    const fewer = card.getByRole("button", { name: "Show fewer" });
    await expect(fewer).toHaveAttribute("aria-expanded", "true");
    await expectNoA11yViolations(page);
    await page.emulateMedia({ colorScheme: "dark" });
    await expectNoA11yViolations(page);
    await page.emulateMedia({ colorScheme: "light" });
    await fewer.click();
    await expect(card.getByText("Skill11", { exact: true })).toHaveCount(0);
    await expect(card.getByRole("button", { name: /^\+3 more/ })).toBeVisible();
  });

  test("the Job description toggle stays where it is when it opens", async ({ page }) => {
    // Without motion a button does not lift under the pointer, so the box is exactly the same before and after.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await standIn(page, [job("1")]);
    await page.goto(PATH.findJobs);
    const card = page.getByRole("listitem").filter({ hasText: "Contoso Mutual" }).first();
    const toggle = card.getByRole("button", { name: /^Job description/ });
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.hover();
    const before = await toggle.boundingBox();
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(card.getByText("Deploy them to Azure in Docker containers")).toBeVisible();
    expect(await toggle.boundingBox()).toEqual(before);
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(card.getByText("Deploy them to Azure in Docker containers")).toBeHidden();
  });

  test("a listing's own page: opened from a card, resolved from the latest result on reload, its actions, and a not-found state", async ({ page }) => {
    await seedBaseResume(page.request);
    await standIn(page, [job("1"), job("2", { title: "Platform Engineer", company: "Lakeshore Credit", applyUrl: "https://jobs.example/apply/2", fromEmployer: true })]);
    await page.route("**/api/v1/job-search/latest", (route) =>
      route.fulfill({ json: { configured: true, canSearch: true, items: [job("1"), job("2", { title: "Platform Engineer", company: "Lakeshore Credit", applyUrl: "https://jobs.example/apply/2", fromEmployer: true })], fetchedAt: new Date().toISOString(), searchesLeftToday: 15, total: 2 } }),
    );
    await page.goto(PATH.findJobs);
    await page.getByRole("list", { name: "Jobs found" }).getByRole("link", { name: "Platform Engineer", exact: true }).click();
    await expect(page).toHaveURL(at(PATH.listing("2")));
    const showAll = async () => {
      await expect(page.getByRole("heading", { level: 1, name: "Platform Engineer" })).toBeVisible();
      await expect(page.getByText("Lakeshore Credit").first()).toBeVisible();
      await expect(page.getByText("Direct from the employer")).toBeVisible();
      await expect(page.getByText("$120,000 to 150,000 a year").first()).toBeVisible(); // (Sprint 04: also a tag under the title)
      await expect(page.getByRole("list", { name: "Your skills it names" })).toContainText("ASP.NET Core");
      await expect(page.getByRole("region", { name: "Job description" })).toContainText("Deploy them to Azure in Docker containers");
      const apply = page.getByRole("link", { name: /^Apply on the employer/ });
      await expect(apply).toHaveAttribute("href", "https://jobs.example/apply/2");
      await expect(apply).toHaveAttribute("rel", /noopener/);
      await expectNoA11yViolations(page);
    };
    await showAll();
    await page.emulateMedia({ colorScheme: "dark" });
    await expectNoA11yViolations(page);
    await page.emulateMedia({ colorScheme: "light" });
    // Reloaded in a fresh tab (nothing kept there): found in the latest result, with no search made.
    const fresh = await page.context().newPage();
    const searched: string[] = [];
    await fresh.route("**/api/v1/job-search?*", (route) => { searched.push(route.request().url()); return route.abort(); });
    await fresh.route("**/api/v1/job-search/latest", (route) =>
      route.fulfill({ json: { configured: true, canSearch: true, items: [job("2", { title: "Platform Engineer", company: "Lakeshore Credit", applyUrl: "https://jobs.example/apply/2", fromEmployer: true })], fetchedAt: new Date().toISOString(), searchesLeftToday: 15, total: 1 } }),
    );
    await fresh.goto(PATH.listing("2"));
    await expect(fresh.getByRole("heading", { level: 1, name: "Platform Engineer" })).toBeVisible();
    expect(searched).toEqual([]);
    // Tailor my resume is one step here too (Sprint 03, story 3): the job is made and its page opens on Tailor.
    await fresh.getByRole("button", { name: "Tailor my resume" }).click();
    await expect(fresh).toHaveURL(AT.anyJob("#tailor$"));
    await expect(fresh.getByRole("heading", { level: 1, name: "Platform Engineer" })).toBeVisible();
    await fresh.request.delete(`/api/v1/positions/${new URL(fresh.url()).pathname.split("/").pop()}`, { headers: { "X-CareerStudio-Client": "web" } });
    await fresh.close();
    // An id that is not there: the not-found state with the way back.
    await page.goto(PATH.listing("nope"));
    await expect(page.getByRole("heading", { name: "This listing is not here any more" })).toBeVisible();
    await page.getByRole("link", { name: "Back to Search jobs" }).first().click();
    await expect(page).toHaveURL(AT.findJobs);
  });

  test("an old ?job= link goes to that listing's page", async ({ page }) => {
    await page.route("**/api/v1/job-search/defaults", (route) =>
      route.fulfill({ json: { configured: true, keywords: "Backend Engineer", location: "Chicago, IL", skillWords: "C#", searchesLeftToday: 15, skills: 6 } }),
    );
    await page.route("**/api/v1/job-search/latest", (route) =>
      route.fulfill({ json: { configured: true, canSearch: true, items: [job("a1"), job("b2", { title: "Platform Engineer", company: "Lakeshore Credit" })], fetchedAt: new Date().toISOString(), searchesLeftToday: 15, total: 2 } }),
    );
    await page.goto("/find-jobs?job=b2");
    await expect(page).toHaveURL(at(PATH.listing("b2")));
    await expect(page.getByRole("heading", { level: 1, name: "Platform Engineer" })).toBeVisible();
  });

  test("a search of one's own is checked, sent, and says when nothing or a limit comes back", async ({ page }) => {
    const asked: string[] = [];
    await standIn(page, [], asked);
    await page.goto(PATH.findJobs);
    await expect(page.getByRole("heading", { level: 2, name: "No jobs found" })).toBeVisible();

    await page.getByLabel("Job title", { exact: true }).fill(" ");
    await page.getByLabel(/Skills or keywords/).fill("");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page.getByText('Enter a job title or some skills, for example "data analyst" or "SQL".')).toBeVisible();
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
    await page.goto(PATH.findJobs);
    await expect(page.getByText("Job search is not set up on this copy")).toBeVisible();
    await expect(page.getByRole("search")).toHaveCount(0);
    await expectNoA11yViolations(page);
  });
  test("a link with ?keywords= searches for that title alone, as text only, cut to the box's limit, and Back from a listing returns to it", async ({ page }) => {
    const asked: string[] = [];
    await standIn(page, [job("1")], asked);
    await page.goto(`${PATH.findJobs}?keywords=${encodeURIComponent("  Site   Manager  ")}`);
    await expect(page.getByLabel("Job title", { exact: true })).toHaveValue("Site Manager");
    await expect(page.getByLabel(/Skills or keywords/)).toHaveValue("");
    // (Sprint 05 security review, L2: an address alone only fills the box. It searches by itself only after "Search for (title)" was pressed in the app.)
    expect(asked).toHaveLength(0);
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page.getByRole("heading", { level: 2, name: "1 job" })).toBeVisible();
    expect(asked).toHaveLength(1);
    expect(new URLSearchParams(asked[0]).get("keywords")).toBe("Site Manager");
    expect(new URLSearchParams(asked[0]).get("skills")).toBeNull();
    // Into a listing and back: the same words are searched again.
    await page.getByRole("link", { name: /Senior Backend Engineer/ }).first().click();
    await page.waitForURL(/\/jobs\/search\/1$/);
    await page.goBack();
    await page.waitForURL(/keywords=/);
    await expect(page.getByLabel("Job title", { exact: true })).toHaveValue("Site Manager");
  });

  test("a ?keywords= link that is too long is cut to the box's limit, and markup is shown as plain text and never run", async ({ page }) => {
    const asked: string[] = [];
    await standIn(page, [], asked);
    await page.goto(`${PATH.findJobs}?keywords=${encodeURIComponent("x".repeat(300))}`);
    await expect(page.getByLabel("Job title", { exact: true })).toHaveValue("x".repeat(120));
    expect(asked).toHaveLength(0); // an address alone does not search (L2)
    await page.getByRole("button", { name: "Search" }).click();
    await expect.poll(() => asked.length).toBe(1);
    expect(new URLSearchParams(asked[0]).get("keywords")).toBe("x".repeat(120));

    const dialogs: string[] = [];
    page.on("dialog", (d) => {
      dialogs.push(d.message());
      void d.dismiss();
    });
    await page.goto(`${PATH.findJobs}?keywords=${encodeURIComponent("<img src=x onerror=alert(1)> Planner")}`);
    await expect(page.getByLabel("Job title", { exact: true })).toHaveValue("<img src=x onerror=alert(1)> Planner");
    await expect(page.locator("main img[src='x']")).toHaveCount(0);
    expect(dialogs).toEqual([]);
  });

  test("a ?keywords= link does not use a search when none is left: the box is filled and nothing is sent until Search is pressed", async ({ page }) => {
    const asked: string[] = [];
    await standIn(page, [job("1")], asked);
    await page.route("**/api/v1/job-search/defaults", (route) =>
      route.fulfill({ json: { configured: true, keywords: "Backend Engineer", location: "", skillWords: "", searchesLeftToday: 0, skills: 0, jobType: "all" } }),
    );
    await page.goto(`${PATH.findJobs}?keywords=Site%20Manager`);
    await expect(page.getByLabel("Job title", { exact: true })).toHaveValue("Site Manager");
    await expect(page.getByRole("button", { name: /^Search$/ })).toBeVisible();
    expect(asked).toEqual([]);
  });
});

test.describe("Find jobs without an account", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("a free try is shown a preview there; the full search stays with accounts", async ({ page }) => {
    expect((await page.request.post("/api/v1/auth/guest", { headers: { "X-CareerStudio-Client": "web" } })).status()).toBe(204);
    await page.goto(PATH.findJobs);
    // Not turned away: the same preview as on the start page, and what an account adds.
    await expect(page.getByRole("heading", { level: 1, name: "Search jobs" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Look at real jobs, no account needed" }).getByRole("button", { name: "Show me jobs" })).toBeVisible();
    await expect(page.getByRole("region", { name: "What an account adds" })).toBeVisible();
    // The full search itself is refused by the server, whatever the page shows.
    expect((await page.request.get("/api/v1/job-search?keywords=Backend%20Engineer")).status()).toBe(403);
  });


});
