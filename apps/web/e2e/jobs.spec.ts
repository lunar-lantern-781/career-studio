import { expect, test, type APIRequestContext, type Page } from "./fixtures";
import { docx, expectNoA11yViolations, unique } from "./helpers";
import { PATH, AT, placeLink, openPlace, BACK, jobTab, jobPanel, openSetup } from "./routes";

const headers = { "X-CareerStudio-Client": "web" };
const DESCRIPTION = "Senior Backend Engineer for a banking client.\nRequirements: C#, ASP.NET Core and SQL Server.\nNice to have: Kubernetes, Terraform.";

const created: string[] = [];

async function createPosition(request: APIRequestContext, title: string, clientName: string | null = "Contoso Bank") {
  const response = await request.post("/api/v1/positions", { headers, data: { title, clientName, description: DESCRIPTION } });
  expect(response.status()).toBe(201);
  const id = ((await response.json()) as { id: string }).id;
  created.push(id);
  return id;
}

// Positions are kept per user and the app has one user, so tidy up what each test made.
test.afterEach(async ({ request }) => {
  for (const id of created.splice(0)) await request.delete(`/api/v1/positions/${id}`, { headers });
});

const ANALYSIS = {
  id: "00000000-0000-7000-8000-00000000a001",
  matchScore: 63,
  summary: "Strong on C# and SQL Server; ASP.NET Core is the main gap.",
  requirements: [
    { skill: "C#", importance: "must", status: "have", profileSkill: "C#", evidence: "Requirements: C#" },
    { skill: "ASP.NET Core", importance: "must", status: "missing", profileSkill: null, evidence: "ASP.NET Core" },
    { skill: "Relational databases", importance: "must", status: "have", profileSkill: "Microsoft SQL Server", evidence: "" },
    { skill: "Kubernetes", importance: "nice", status: "have", profileSkill: "Kubernetes", evidence: "" },
    { skill: "Terraform", importance: "nice", status: "missing", profileSkill: null, evidence: "Nice to have: Kubernetes, Terraform." },
  ],
  strengthsToLead: ["C#", "Microsoft SQL Server"],
  keywords: ["banking", "backend"],
  method: "ai",
  model: "example-model",
  createdAt: new Date().toISOString(),
  warnings: [],
};

const mockAnalysis = (page: Page, status: number, body: unknown) =>
  page.route("**/api/v1/positions/*/analysis", (route) =>
    route.fulfill({ status, contentType: status === 200 ? "application/json" : "application/problem+json", body: JSON.stringify(body) }),
  );

test.describe("Jobs", () => {
  test("Interview prep is a place of its own: a pasted job is kept, its preparation starts, and it is listed afterwards", async ({ page }) => {
    const title = unique("Prepare from My jobs");
    const made: string[] = [];
    page.on("request", (r) => {
      if (r.method() === "POST" && /\/api\/v1\/positions\/[0-9a-f-]{36}\/prep$/.test(new URL(r.url()).pathname)) made.push(r.url());
    });
    // My jobs points to it, and it is in the bar.
    await page.goto(PATH.jobsTailor);
    await page.getByRole("main").getByRole("link", { name: "Prepare for an interview" }).click();
    await expect(page).toHaveURL(AT.prepare);
    await expect(placeLink(page, "prepare")).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { name: "Interview prep", level: 1 })).toBeVisible();
    await expect(page.getByRole("tab", { name: "New preparation" })).toHaveAttribute("aria-selected", "true");
    const panel = page.getByRole("region", { name: "Prepare for an interview" });
    await expectNoA11yViolations(page);

    // Nothing typed: the errors are shown in place and nothing is kept.
    await panel.getByRole("button", { name: "Prepare me" }).click();
    await expect(panel.getByText("Enter the job title.")).toBeVisible();
    await expect(panel.getByLabel("Job title")).toBeFocused();
    expect(made).toHaveLength(0);

    // What was typed survives a look at another tab.
    await panel.getByLabel("Job title").fill(title);
    await panel.getByLabel(/^Job description/).fill(DESCRIPTION);
    await page.getByRole("tab", { name: /My preparations/ }).click();
    await expect(page).toHaveURL(AT.prepareMine);
    await expectNoA11yViolations(page);
    await page.getByRole("tab", { name: "New preparation" }).click();
    await expect(panel.getByLabel("Job title")).toHaveValue(title);

    await panel.getByRole("button", { name: "Prepare me" }).click();
    await expect(page).toHaveURL(AT.anyJob("\\?prepare=1#prepare$"));
    created.push(new URL(page.url()).pathname.split("/").pop()!);
    await expect(jobTab(page, "prep")).toHaveAttribute("aria-selected", "true");
    const prep = page.getByRole("region", { name: "Prepare for the interview" });
    await expect(prep.getByRole("heading", { name: "Your preparation" }).or(prep.getByRole("alert"))).toBeVisible();
    expect(made).toHaveLength(1);
    const done = await prep.getByRole("heading", { name: "Your preparation" }).isVisible();

    // The job is under History on My jobs, and, once prepared, under My preparations, which opens it on its preparation.
    await page.goto(PATH.jobsHistory);
    await expect(page.getByRole("list", { name: "Your positions" }).getByRole("listitem").filter({ hasText: title })).toBeVisible();
    if (done) {
      await page.goto(PATH.prepareMine);
      const mine = page.getByRole("list", { name: "Your preparations" }).getByRole("listitem").filter({ hasText: title });
      await mine.getByRole("link", { name: title, exact: true }).click();
      await expect(page).toHaveURL(AT.anyJob("#prepare$"));
      expect(made).toHaveLength(1); // shown, not made again
    }
  });

  test("a position is validated, saved, listed and can be deleted", async ({ page }) => {
    const title = unique("Backend Engineer");
    let posts = 0;
    page.on("request", (r) => {
      if (r.method() === "POST" && r.url().endsWith("/api/v1/positions")) posts++;
    });

    await page.goto(PATH.resumes);
    await openPlace(page, "myJobs");
    await expect(page.getByRole("heading", { name: "My jobs", level: 1 })).toBeVisible();
    // The history is the page; the form opens beside it and closes in one step.
    await expect(page.getByRole("heading", { name: "Jobs you have added" })).toBeVisible();
    await expect(page.getByText(/Nothing is sent anywhere\./)).toBeVisible(); // no AI key in tests
    const open = page.getByRole("button", { name: "Tailor a resume" });
    if (await page.getByLabel("Job title").isHidden()) {
      await open.click();
      await expect(page).toHaveURL(AT.jobsTailor);
      await expect(page.getByRole("heading", { name: "Tailor a resume to a job" })).toBeFocused();
      // ✕ takes it away again, and back to the button; Esc does the same.
      await page.getByRole("button", { name: "Back to history" }).first().click();
      await expect(page.getByLabel("Job title")).toBeHidden();
      await expect(page).toHaveURL(AT.jobs);
      await expect(open).toBeFocused();
      await open.click();
      await page.keyboard.press("Escape");
      await expect(page.getByLabel("Job title")).toBeHidden();
      await open.click();
    }
    await expect(page.getByRole("heading", { name: "Jobs you have added" })).toBeVisible(); // still beside it
    await expectNoA11yViolations(page);

    // Empty form: errors in place and listed in the notice, which takes focus (Sprint 05, story 7: it used to focus the first box;
    // the first line of the notice now leads there in one more step), nothing sent.
    await page.getByRole("button", { name: "Save only" }).click();
    await expect(page.locator("#position-title-error")).toContainText("Enter the job title.");
    await expect(page.locator("#position-description-error")).toContainText(
      "Paste the job description: at least 50 characters, about three sentences. It has 0 now.",
    );
    await expect(page.getByTestId("job-form-errors")).toBeFocused();
    await page.getByTestId("job-form-errors").getByRole("link", { name: "Job title" }).click();
    await expect(page.getByLabel("Job title")).toBeFocused();
    expect(posts).toBe(0);
    await expectNoA11yViolations(page);

    await page.getByLabel("Job title").fill(title);
    await page.getByLabel(/^Company/).fill("Contoso Bank");
    await page.getByLabel("Job description").fill(DESCRIPTION);
    await expect(page.getByText(`${DESCRIPTION.length} of 20,000 characters.`, { exact: false })).toBeVisible();
    await page.getByRole("button", { name: "Save only" }).click();

    await expect(page).toHaveURL(AT.anyJob());
    created.push(page.url().split("/").pop()!);
    await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
    await expect(page.getByText("Contoso Bank · Added today")).toBeVisible();
    // The page is in parts. (Changed on purpose, Sprint 04: five tabs, Job first; the Overview and its blocks, Match, Tailor, Interview prep and
    // Job description are now Job, Resume, Note, People and Prep.)
    const tabs = page.getByRole("tablist", { name: "This job" }).getByRole("tab");
    await expect(tabs).toHaveText(["Job", "Resume", "Note", "People", "Prep"]);
    await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "true");
    // The posting is on the Job tab, with "Not analyzed yet" until Analyze has run.
    await expect(page.getByText("Nice to have: Kubernetes, Terraform.")).toBeVisible();
    await expect(page.getByText("Not analyzed yet")).toBeVisible();
    await tabs.nth(0).focus();
    await page.keyboard.press("End");
    await expect(tabs.nth(4)).toBeFocused();
    await expect(tabs.nth(4)).toHaveAttribute("aria-selected", "true");
    await expect(jobPanel(page, "prep").getByRole("heading", { name: "Prepare for the interview" })).toBeVisible();
    await page.keyboard.press("ArrowLeft");
    // Who to talk to about the job: none is named on a job typed in by hand, and LinkedIn searches are offered once Find recruiters is opened.
    await jobPanel(page, "people").getByTestId("people-find").click();
    await expect(page.getByRole("heading", { name: "Named on this job" })).toBeVisible();
    await expect(page.getByRole("link", { name: /^Recruiters for this role on LinkedIn/ })).toHaveAttribute("href", /^https:\/\/www\.linkedin\.com\/search\/results\/people\/\?keywords=/);
    await jobTab(page, "people").focus();
    await page.keyboard.press("ArrowLeft");
    await expect(jobPanel(page, "reply").getByRole("heading", { name: "Reply to the recruiter" })).toBeVisible();
    await page.keyboard.press("ArrowLeft");
    await expect(jobPanel(page, "resume").getByRole("heading", { name: "Tailored resume" })).toBeVisible();
    await page.keyboard.press("ArrowLeft");
    await expect(jobTab(page, "job")).toHaveAttribute("aria-selected", "true");
    await expectNoA11yViolations(page);
    expect(posts).toBe(1);

    // Where the application stands is the person's own record: set on the job's stage track (the only place on the page), kept, and shown in the list.
    // (Changed on purpose, Sprint 04: a track of stages replaces the Status select.)
    await expect(page.getByTestId("stage-saved")).toHaveAttribute("aria-current", "step");
    const saved = page.waitForResponse((r) => r.url().endsWith("/stage") && r.request().method() === "PUT");
    await page.getByTestId("stage-applied").click();
    expect((await saved).status()).toBe(200);
    await expect(page.getByTestId("stage-applied")).toHaveAttribute("aria-current", "step");
    await page.reload();
    await expect(page.getByTestId("stage-applied")).toHaveAttribute("aria-current", "step");
    // A stage the server will not keep is not shown as kept, and the page says so.
    await page.route("**/api/v1/positions/*/stage", (route) => route.fulfill({ status: 503, contentType: "application/problem+json", body: JSON.stringify({ status: 503, code: "unavailable", title: "Unavailable", detail: "Try again in a moment." }) }));
    await page.getByTestId("stage-offer").click();
    await expect(page.getByRole("alert").filter({ hasText: "The stage was not changed." })).toBeVisible();
    await expect(page.getByTestId("stage-applied")).toHaveAttribute("aria-current", "step");
    await page.unroute("**/api/v1/positions/*/stage");

    await page.getByRole("link", { name: `Back to ${BACK.jobs}` }).click();
    const row = page.getByRole("list", { name: "Your positions" }).getByRole("listitem").filter({ hasText: title });
    await expect(row).toContainText("Contoso Bank");
    await expect(row.getByLabel(`Status of ${title}`)).toHaveValue("applied");
    await row.getByLabel(`Status of ${title}`).selectOption("interviewing");
    await expect(row.getByLabel(`Status of ${title}`)).toHaveValue("interviewing");
    await expectNoA11yViolations(page);
    await expect(row).toContainText("Not analyzed");

    // Delete asks first.
    await row.getByRole("link", { name: title }).click();
    await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
    // (Changed on purpose, Sprint 04: Delete is in the ... menu of the job page.)
    const more = page.getByRole("button", { name: "More: not going ahead, delete" });
    await more.click();
    await page.getByRole("menuitem", { name: "Delete this job" }).click();
    const dialog = page.getByRole("dialog", { name: "Delete this position?" });
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
    await more.click();
    await page.getByRole("menuitem", { name: "Delete this job" }).click();
    await dialog.getByRole("button", { name: "Delete position" }).click();
    await expect(page).toHaveURL(AT.jobs);
    await expect(page.getByRole("list", { name: "Your positions" }).getByRole("listitem").filter({ hasText: title })).toHaveCount(0);
  });

  test("an account that has given no resume is asked to upload one before tailoring, and can still save the job without", async ({ page }) => {
    await page.route("**/api/v1/resume-links", (route) => route.fulfill({ json: { baseResumeId: null, links: [] } }));
    await page.goto(PATH.jobsTailor);
    // There is no base resume to choose, so the choice is not offered: the resume is asked for, and why is said.
    await expect(page.getByText("Upload your resume to tailor it")).toBeVisible();
    await expect(page.getByText("My base resume")).toBeHidden();
    await expect(page.getByLabel("Your resume")).toBeVisible();
    const title = unique("No resume yet");
    await page.getByLabel("Job title").fill(title);
    await page.getByLabel("Job description").fill(DESCRIPTION);

    // Tailoring without one is stopped here, before anything is saved, and the file box is where the reader is put.
    let saved = 0;
    page.on("request", (r) => {
      if (r.method() === "POST" && r.url().endsWith("/api/v1/positions")) saved++;
    });
    await page.getByRole("button", { name: "Tailor my resume" }).click();
    await expect(page.locator("#position-resume-error")).toContainText("Upload your resume: one is needed to tailor it to this job.");
    // (Sprint 05, story 7: the notice takes focus and its line leads to the file box.)
    await expect(page.getByTestId("job-form-errors")).toBeFocused();
    await page.getByTestId("job-form-errors").getByRole("link", { name: "Your resume" }).click();
    await expect(page.getByLabel("Your resume")).toBeFocused();
    await expect(page.getByLabel("Your resume")).toHaveAttribute("aria-invalid", "true");
    expect(saved).toBe(0);
    await expectNoA11yViolations(page);

    // Keeping the job for later needs no resume.
    await page.getByRole("button", { name: "Save only" }).click();
    await expect(page).toHaveURL(/\/jobs\/[0-9a-f-]{36}/);
    created.push(new URL(page.url()).pathname.split("/").pop()!);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  });

  test("the history shows when each job was added and its versions, and a job can be deleted (with Undo)", async ({ page }) => {
    const job = (n: number, extra: Record<string, unknown>) => ({ id: `00000000-0000-7000-8000-0000000000a${n}`, title: `History role ${n}`, clientName: n === 1 ? "Contoso Bank" : null, createdAt: "2026-11-28T09:15:00", analysis: n === 1 ? { matchScore: 84 } : null, ...extra });
    let items = [job(1, { tailoredCount: 2, lastTailoredAt: "2026-11-29T16:40:00", resumeCount: 3 }), job(2, { tailoredCount: 0, lastTailoredAt: null, resumeCount: 0 })];
    await page.route("**/api/v1/positions", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ items, aiEnabled: false }) }));
    // Changed on purpose (Sprint 04b story 3): the page lists from GET /jobs (one list), so it is stood in for beside the positions read that carries the versions and match.
    const row = (p: (typeof items)[number]) => ({ key: `position:${p.id}`, kind: "position", positionId: p.id, leadId: null, listingId: null, title: p.title, company: p.clientName, location: null, source: "pasted", sourceLabel: null, stage: "saved", pipeline: "saved", isNew: false, dismissed: false, kindOfJob: null, at: p.createdAt + "Z", hasTailored: ((p as { tailoredCount?: number }).tailoredCount ?? 0) > 0, hasReply: false });
    await page.route(/\/api\/v1\/jobs(\?.*)?$/, (route) =>
      route.fulfill({ json: { items: items.map(row), total: items.length, page: 1, pageSize: 50, hasMore: false, counts: { all: items.length, search: 0, email: 0, saved: items.length, closed: 0 } } }),
    );
    const deletes: string[] = [];
    await page.route("**/api/v1/positions/*", (route) => {
      if (route.request().method() !== "DELETE") return route.continue();
      const url = new URL(route.request().url());
      deletes.push(url.pathname.split("/").pop() + url.search);
      items = items.filter((p) => !url.pathname.endsWith(p.id));
      return route.fulfill({ status: 204 });
    });

    await page.goto(PATH.jobsHistory);
    const rows = page.getByRole("list", { name: "Your positions" }).getByRole("listitem");
    await expect(rows).toHaveText([/Contoso Bank.*Added Nov 28, 9:15 AM.*2 versions, last Nov 29, 4:40 PM.*84% match/, /Added Nov 28, 9:15 AM.*Not tailored yet.*Not analyzed/]);

    // Changed on purpose (Sprint 04b story 3): Delete no longer asks in a dialog; it says what it did and offers Undo, and the server delete is sent
    // after the Undo window. Undo sends nothing, and the row comes back where it was.
    await rows.nth(0).getByRole("button", { name: /^Delete/ }).click();
    await expect(page.getByText("“History role 1” was deleted.")).toBeVisible();
    await expect(rows).toHaveCount(1);
    await expectNoA11yViolations(page);
    await page.getByTestId("job-undo").click();
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText("History role 1");
    expect(deletes).toEqual([]);

    // Without Undo the delete is sent once the window is over (a job with no resumes has no second choice).
    await rows.nth(1).getByRole("button", { name: /^Delete/ }).click();
    await expect(page.getByText("“History role 2” was deleted.")).toBeVisible();
    await expect.poll(() => deletes, { timeout: 12_000 }).toEqual(["00000000-0000-7000-8000-0000000000a2"]);
    await expect(rows).toHaveCount(1);
    await rows.nth(0).getByRole("button", { name: /^Delete/ }).click();
    // The resumes are kept unless asked: the first job has 3, so the line says so, and "Delete the resumes too" makes the delete carry them (as the old tick did).
    await expect(page.getByText("“History role 1” was deleted. Its 3 resumes are kept.")).toBeVisible();
    await page.getByTestId("job-delete-resumes").click();
    await expect(page.getByText("“History role 1” was deleted with its 3 resumes.")).toBeVisible();
    await expect.poll(() => deletes, { timeout: 12_000 }).toEqual(["00000000-0000-7000-8000-0000000000a2", "00000000-0000-7000-8000-0000000000a1?resumes=true"]);
    await expect(page.getByText("No jobs yet")).toBeVisible();
  });

  test("a reply to the recruiter is written from the pasted email, shows what to fill in, and opens in Gmail", async ({ page, request }) => {
    const id = await createPosition(request, unique("Reply role"));
    const recruiter = "From: Priya Shah <priya@agency.example>\nSubject: Backend role at Contoso\n\nAre you authorized to work in the US?";

    await page.goto(PATH.job(id, "reply"));
    const panel = page.getByRole("region", { name: "Reply to the recruiter" });
    await expect(panel.getByText("nothing is sent from here", { exact: false })).toBeVisible();
    await expectNoA11yViolations(page);

    // The standing answers are saved with the first reply. Without the AI agent the reply is a general note.
    await panel.getByLabel(/^The recruiter's email/).fill(recruiter);
    // Changed on purpose (Sprint 03, story 3): the standing answers are in a disclosure, closed until wanted.
    await panel.getByText("Your details for replies").click();
    await panel.getByLabel(/^Work authorization/).fill("US citizen");
    await panel.getByRole("button", { name: "Write reply" }).click();
    await expect(panel.getByRole("heading", { name: "Your reply" })).toBeFocused();
    await expect(panel.getByLabel("To", { exact: true })).toHaveValue("priya@agency.example");
    await expect(panel.getByLabel("Subject")).toHaveValue("Re: Backend role at Contoso");
    const message = panel.getByLabel("Message");
    await expect(message).toHaveValue(/Thank you for getting in touch about the Reply role .* position with Contoso Bank/);
    await expect(message).toHaveValue(/Work authorization: US citizen/);

    // The text can be changed. A gap in square brackets is pointed out until it is filled in.
    const text = (await message.inputValue()).replace(/Best regards,[\s\S]*$/, "Best regards,\nAvery Example");
    await message.fill(`${text}\n[your expected rate]`);
    await expect(panel.getByRole("list", { name: "To fill in" }).getByRole("listitem")).toHaveText(["[your expected rate]"]);
    await message.fill(text);
    await expect(panel.getByRole("list", { name: "To fill in" })).toHaveCount(0);
    const gmail = new URL((await panel.getByRole("link", { name: /^Open in Gmail/ }).getAttribute("href"))!);
    expect(gmail.origin + gmail.pathname).toBe("https://mail.google.com/mail/");
    expect(gmail.searchParams.get("to")).toBe("priya@agency.example");
    expect(gmail.searchParams.get("su")).toBe("Re: Backend role at Contoso");
    expect(gmail.searchParams.get("body")).toContain("Best regards,\nAvery Example");
    await expect(panel.getByRole("link", { name: "Open in mail app" })).toHaveAttribute("href", /^mailto:priya%40agency\.example\?subject=/);
    await expectNoA11yViolations(page);

    // Kept with the job: the email, the reply and the answers are there after a reload.
    await page.reload();
    await expect(panel.getByLabel(/^The recruiter's email/)).toHaveValue(recruiter);
    await panel.getByText("Your details for replies").click();
    await expect(panel.getByLabel(/^Work authorization/)).toHaveValue("US citizen");
    await expect(panel.getByLabel("Subject")).toHaveValue("Re: Backend role at Contoso");
    await expect(panel.getByRole("button", { name: "Write it again" })).toBeVisible();

    // Too long an email is refused before anything is asked for.
    await panel.getByLabel(/^The recruiter's email/).fill("x".repeat(8001));
    await panel.getByRole("button", { name: "Write it again" }).click();
    await expect(panel.getByText(/The email is too long/)).toBeVisible();

    await page.setViewportSize({ width: 390, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  });

  test("an analysis shows the score, what is covered, the gaps and what to lead with", async ({ page, request }) => {
    const id = await createPosition(request, unique("Analysed role"));
    await mockAnalysis(page, 200, ANALYSIS);
    await page.goto(PATH.job(id));

    await page.getByRole("button", { name: "Analyze against my profile" }).click();

    await expect(page.getByRole("heading", { name: "How you match" })).toBeFocused();
    await expect(page.getByLabel("63 percent match")).toContainText("Partial match");
    await expect(page.getByText("Strong on C# and SQL Server; ASP.NET Core is the main gap.")).toBeVisible();
    await expect(page.getByText(/Analyzed by the AI agent \(example-model\)/)).toBeVisible();

    const have = page.getByRole("list", { name: "Requirements you have" }).getByRole("listitem");
    await expect(have).toHaveText([/^C#Required/, /^Relational databasesRequiredWhere Relational databases comes fromCovered by your skill: Microsoft SQL Server$/, /^KubernetesNice to have$/]);
    const gaps = page.getByRole("list", { name: "Requirements you are missing" }).getByRole("listitem");
    await expect(gaps).toHaveText([/^ASP\.NET CoreRequired/, /^TerraformNice to haveWhere Terraform comes fromFrom the description: “Nice to have: Kubernetes, Terraform\.”$/]);
    await expect(page.getByRole("heading", { name: "You have (3)" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Gaps (2)" })).toBeVisible();
    await expect(page.getByRole("list", { name: "Skills to lead with" }).getByRole("listitem")).toHaveText(["C#", "Microsoft SQL Server"]);
    await expect(page.getByRole("list", { name: "Keywords" }).getByRole("listitem")).toHaveText(["banking", "backend"]);
    await expect(page.getByRole("button", { name: "Analyze again" })).toBeVisible();
    await expectNoA11yViolations(page);

    await page.setViewportSize({ width: 390, height: 800 });
    await expectNoA11yViolations(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  });

  test("analysis in dark mode passes accessibility checks, including warnings", async ({ page, request }) => {
    await page.addInitScript(() => localStorage.setItem("careerstudio:theme", JSON.stringify({ mode: "dark", theme: "forest" })));
    const id = await createPosition(request, unique("Dark role"), null);
    await mockAnalysis(page, 200, {
      ...ANALYSIS,
      method: "basic",
      model: null,
      warnings: ["The AI agent was not available, so basic analysis was used. It only recognises named skills."],
    });
    await page.goto(PATH.job(id));
    await page.getByRole("button", { name: "Analyze against my profile" }).click();
    await expect(page.getByText("The AI agent was not available", { exact: false })).toBeVisible();
    await expect(page.getByText(/Basic analysis \(named skills only\)/)).toBeVisible();
    await expectNoA11yViolations(page);
  });

  test("interview preparation says what the role expects, what to prepare against the profile, and what may be asked", async ({ page, request }) => {
    const id = await createPosition(request, unique("Prep role"));
    let made = false;
    const prep = {
      roleFocus: "You will build and run the bank's payment services in C#, and be trusted to design them.",
      expectations: [
        { area: "Backend services", why: "You would own the payment APIs end to end.", evidence: "C#, ASP.NET Core and SQL Server" },
        { area: "Running in production", why: "You would be on call for what you build.", evidence: "" },
      ],
      topics: [
        { topic: "C#", priority: "high", status: "strong", profileSkill: "C#", whatToKnow: ["async and await", "LINQ and deferred execution"], evidence: "Requirements: C#" },
        { topic: "Kubernetes", priority: "medium", status: "learn", profileSkill: null, whatToKnow: ["Pods, deployments and services"], evidence: "Nice to have: Kubernetes, Terraform." },
        { topic: "Data structures", priority: "high", status: "learn", profileSkill: null, whatToKnow: ["Hash maps", "Trees"], evidence: "" },
        { topic: "Relational databases", priority: "high", status: "refresh", profileSkill: "Microsoft SQL Server", whatToKnow: ["When an index seek becomes a scan"], evidence: "" },
      ] as Record<string, unknown>[],
      questions: [
        { question: "How does async and await free a thread?", kind: "technical", topic: "C#", goodAnswer: ["No thread waits while the work is away", "The method resumes when the result arrives"] },
        { question: "Tell me about a time you were on call for an outage.", kind: "behavioral", topic: "", goodAnswer: [] },
      ] as Record<string, unknown>[],
      stories: [{ about: "Backend services", fromWork: "Lead Engineer, Northwind (2021 to now)", prompt: "Tell how you rebuilt the payments ledger and what it saved." }],
      method: "ai", model: "test-model", createdAt: "2026-12-08T10:00:00Z", warnings: [],
    };
    await page.route(`**/api/v1/positions/${id}/prep`, (route) => {
      if (route.request().method() === "POST") made = true;
      return route.fulfill({ json: route.request().method() === "POST" ? prep : { prep: made ? prep : null } });
    });

    await page.goto(PATH.job(id, "prepare"));
    await expect(jobTab(page, "prep")).toHaveAttribute("aria-selected", "true");
    const panel = page.getByRole("region", { name: "Prepare for the interview" });
    await expect(panel.getByText("It uses your profile's skills", { exact: false })).toBeVisible();
    // Until a preparation exists the panel says what it is for; afterwards that explainer is gone.
    const explainer = panel.getByText("What this role is really asking for, what to study before the interview", { exact: false });
    await expect(explainer).toBeVisible();
    await expectNoA11yViolations(page);

    await panel.getByRole("button", { name: "Prepare me for this interview" }).click();
    await expect(panel.getByRole("heading", { name: "Your preparation" })).toBeFocused();
    await expect(explainer).toHaveCount(0);
    await expect(panel.getByText("2 to learn, 1 to refresh, 1 strength.", { exact: false })).toBeVisible();

    // What the role is really about, with the description's own words as proof where there are any.
    const role = panel.getByRole("region", { name: "What this role is really about" });
    await expect(role).toContainText("You will build and run the bank's payment services in C#");
    await expect(role.getByRole("listitem")).toHaveCount(2);
    await expect(role.getByRole("listitem").first()).toContainText("C#, ASP.NET Core and SQL Server");

    // What to prepare: to learn first (most important first), then to refresh, then strengths.
    const topics = panel.getByRole("region", { name: "What to prepare" });
    await expect(topics.getByRole("heading", { level: 4 })).toHaveText(["Learn 2", "Refresh 1", "Your strengths 1"]);
    const learn = topics.getByRole("list", { name: "Learn", exact: true }).locator("> li");
    await expect(learn).toHaveCount(2);
    await expect(learn.first()).toContainText("Data structures");
    await expect(learn.first()).toContainText("Sure to come up");
    // A lesson in the Learning Studio is offered where there is one.
    await expect(learn.first().getByRole("link", { name: "Course: Data structures and algorithms" })).toHaveAttribute("href", PATH.learnAt("dsa"));
    await expect(learn.nth(1).getByRole("link")).toHaveCount(0);
    await expect(topics.getByRole("list", { name: "Refresh" }).locator("> li")).toContainText("covered by your “Microsoft SQL Server”");
    await expect(topics.getByRole("list", { name: "Your strengths" }).getByRole("link", { name: "Course: C# and .NET" })).toBeVisible();

    // Questions open to what a good answer covers.
    const questions = panel.getByRole("region", { name: "Questions you are likely to be asked" });
    await expect(questions.getByText("No thread waits while the work is away")).toBeHidden();
    await questions.getByText("How does async and await free a thread?").click();
    await expect(questions.getByText("No thread waits while the work is away")).toBeVisible();
    await expect(panel.getByRole("region", { name: "From your own work, have ready" })).toContainText("Tell how you rebuilt the payments ledger");
    if (process.env.LEARN_SHOTS) await page.screenshot({ path: `${process.env.LEARN_SHOTS}/prep.png`, fullPage: true });
    await expectNoA11yViolations(page);

    // A topic's points are a checklist; asking for more gives a full explanation of each, with an example.
    const detail = { overview: "They want to see that you measure before you change anything.", points: [{ point: "When an index seek becomes a scan", explanation: "A seek walks the index straight to the rows.\nA scan reads every row.", example: "SET STATISTICS IO ON;\nSELECT * FROM Orders WHERE Id = 42;", sayIt: "I start from the actual execution plan." }], mistakes: ["Adding indexes before measuring"], model: "test-model", createdAt: "2026-12-08T10:05:00Z" };
    let asked = "";
    await page.route(`**/api/v1/positions/${id}/prep/explain`, async (route) => {
      asked = (route.request().postDataJSON() as { topic: string }).topic;
      prep.topics = prep.topics.map((t) => (t.topic === asked ? { ...t, detail } : t));
      await route.fulfill({ json: prep });
    });
    const databases = topics.getByRole("list", { name: "Refresh" }).locator("> li");
    await expect(databases.getByText("Detailed explanation")).toHaveCount(0);
    await databases.getByRole("button", { name: "Explain in detail: Relational databases" }).click();
    await expect(databases.getByText("They want to see that you measure before you change anything.")).toBeVisible();
    expect(asked).toBe("Relational databases");
    await expect(databases.getByRole("heading", { level: 5, name: "When an index seek becomes a scan" })).toBeVisible();
    await expect(databases.getByText("A scan reads every row.")).toBeVisible();
    await expect(databases.getByLabel("Example for: When an index seek becomes a scan")).toContainText("SET STATISTICS IO ON;");
    await expect(databases.getByText("How to open your answer: I start from the actual execution plan.")).toBeVisible();
    await expect(databases.getByText("Adding indexes before measuring")).toBeVisible();
    // Once explained, the button is gone: it is not paid for twice.
    await expect(databases.getByRole("button", { name: /Explain in detail/ })).toHaveCount(0);
    await expect(learn.first().getByRole("button", { name: "Explain in detail: Data structures" })).toBeEnabled();
    if (process.env.LEARN_SHOTS) await page.screenshot({ path: `${process.env.LEARN_SHOTS}/prep-detail.png`, fullPage: true });
    await expectNoA11yViolations(page);

    // A failure is said beside the topic, and the rest stays as it was.
    await page.unroute(`**/api/v1/positions/${id}/prep/explain`);
    await page.route(`**/api/v1/positions/${id}/prep/explain`, (route) =>
      route.fulfill({ status: 429, contentType: "application/problem+json", json: { status: 429, code: "ai_limit_reached", title: "Too many", detail: "Today's AI allowance is used up, so this cannot be explained just now. It starts again at midnight UTC." } }),
    );
    await learn.first().getByRole("button", { name: "Explain in detail: Data structures" }).click();
    await expect(learn.first().getByRole("alert")).toContainText("Today's AI allowance is used up");

    // A question opens to short points; a full answer is written when asked for.
    const answers: Record<string, unknown> = {
      "How does async and await free a thread?": { answer: "An await gives the thread back while the work is away.\nWhen the result arrives, the method carries on.", example: "var order = await db.Orders.FindAsync(id);", followUps: ["What does ConfigureAwait(false) do?"], fromResume: false, toFill: [], model: "test-model", createdAt: "2026-12-08T10:06:00Z" },
      "Tell me about a time you were on call for an outage.": { answer: "At Northwind the ledger stopped [what time of day]. I led the fix.", example: "", followUps: [], fromResume: true, toFill: ["[what time of day]"], model: "test-model", createdAt: "2026-12-08T10:07:00Z" },
    };
    await page.route(`**/api/v1/positions/${id}/prep/answer`, async (route) => {
      const { question } = route.request().postDataJSON() as { question: string };
      prep.questions = prep.questions.map((q) => (q.question === question ? { ...q, answer: answers[question] } : q));
      await route.fulfill({ json: prep });
    });
    const first = questions.getByRole("listitem").filter({ hasText: "How does async and await free a thread?" }).first();
    await first.getByRole("button", { name: "Show a full answer: How does async and await free a thread?" }).click();
    await expect(first.getByRole("heading", { level: 4, name: "A full answer" })).toBeVisible();
    await expect(first.getByText("An await gives the thread back while the work is away.")).toBeVisible();
    await expect(first.getByLabel("Example for: How does async and await free a thread?")).toContainText("await db.Orders.FindAsync(id);");
    await expect(first.getByText("What does ConfigureAwait(false) do?")).toBeVisible();
    await expect(first.getByRole("button", { name: /Show a full answer/ })).toHaveCount(0);
    // A question about the person's own past is drafted from their resume, and says so with its gaps.
    const second = questions.getByRole("listitem").filter({ hasText: "Tell me about a time you were on call for an outage." }).first();
    await second.getByText("Tell me about a time you were on call for an outage.").click();
    await second.getByRole("button", { name: /Show a full answer/ }).click();
    await expect(second.getByRole("heading", { level: 4, name: "A draft answer from your resume" })).toBeVisible();
    await expect(second.getByText("Change it to what really happened, and fill in the gap in square brackets.", { exact: false })).toBeVisible();
    if (process.env.LEARN_SHOTS) await questions.screenshot({ path: `${process.env.LEARN_SHOTS}/prep-answer.png` });
    await expectNoA11yViolations(page);

    // More, when asked for: further questions of a chosen kind, further topics, and more depth on an explained topic.
    const sent: unknown[] = [];
    await page.route(`**/api/v1/positions/${id}/prep/more`, async (route) => {
      const body = route.request().postDataJSON() as { what: string; kind: string | null };
      sent.push(body);
      if (body.what === "questions") prep.questions = [...prep.questions, { question: "Design a payment API that is safe to retry.", kind: "system_design", topic: "", goodAnswer: ["Idempotency keys"] }];
      else prep.topics = [...prep.topics, { topic: "Banking payments", priority: "medium", status: "learn", profileSkill: null, whatToKnow: ["Idempotency"], evidence: "" }];
      await route.fulfill({ json: prep });
    });
    // Coding and system design are only offered once this job's questions include them: here only coding-free kinds are.
    await expect(questions.getByLabel("Kind").getByRole("option")).toHaveText(["Any kind", "Technical", "Behavioral", "About the role"]);
    await questions.getByLabel("Kind").selectOption("Behavioral");
    await questions.getByRole("button", { name: "More questions" }).click();
    await expect(questions.getByRole("status")).toHaveText("1 more question added at the end of the list.");
    await expect(questions.getByText("Design a payment API that is safe to retry.")).toBeVisible();
    await topics.getByRole("button", { name: "More topics" }).click();
    await expect(topics.getByRole("status")).toHaveText("1 more topic added, sorted into the groups above.");
    await expect(topics.getByRole("list", { name: "Learn", exact: true }).locator("> li")).toHaveCount(3);
    expect(sent).toEqual([{ what: "questions", kind: "behavioral" }, { what: "topics", kind: null }]);
    // The question that came back was a system design one, so that kind can now be asked for.
    await expect(questions.getByLabel("Kind").getByRole("option", { name: "System design" })).toBeAttached();

    await page.unroute(`**/api/v1/positions/${id}/prep/explain`);
    let deeper: unknown = null;
    await page.route(`**/api/v1/positions/${id}/prep/explain`, async (route) => {
      deeper = route.request().postDataJSON();
      prep.topics = prep.topics.map((t) => (t.topic === "Relational databases" ? { ...t, detail: { ...detail, points: [...detail.points, { point: "Fragmentation and fill factor", explanation: "Pages split as rows are inserted.", example: "", sayIt: "" }] } } : t));
      await route.fulfill({ json: prep });
    });
    await databases.getByRole("button", { name: "Go deeper on this topic: Relational databases" }).click();
    await expect(databases.getByRole("heading", { level: 5 })).toHaveText(["When an index seek becomes a scan", "Fragmentation and fill factor"]);
    expect(deeper).toEqual({ topic: "Relational databases", more: true });
    await expectNoA11yViolations(page);

    // Kept with the job.
    await page.reload();
    await expect(panel.getByRole("button", { name: "Prepare again" })).toBeVisible();
    await expect(panel.getByRole("region", { name: "What to prepare" }).getByText("Detailed explanation")).toBeVisible();
    await expect(panel.getByRole("region", { name: "What to prepare" })).toBeVisible();
  });

  test("without the AI agent, interview preparation is the basic list, and an empty profile is explained", async ({ page, request }) => {
    const id = await createPosition(request, unique("Basic prep role"));
    await page.goto(PATH.job(id, "prepare"));
    const panel = page.getByRole("region", { name: "Prepare for the interview" });

    // The real server, which has no AI key in tests: the named skills against the test account's profile.
    await panel.getByRole("button", { name: "Prepare me for this interview" }).click();
    const result = panel.getByRole("heading", { name: "Your preparation" });
    const refused = panel.getByRole("alert");
    await expect(result.or(refused)).toBeVisible();
    if (await result.isVisible()) {
      await expect(panel.getByText("This is the basic list", { exact: false })).toBeVisible();
      await expect(panel.getByRole("region", { name: "What to prepare" })).toBeVisible();
      await expect(panel.getByRole("region", { name: "Questions you are likely to be asked" })).toHaveCount(0);
    }

    // With no skills in the profile, the server refuses and the page says what to do.
    await page.route(`**/api/v1/positions/${id}/prep`, (route) =>
      route.request().method() === "POST"
        ? route.fulfill({ status: 409, contentType: "application/problem+json", json: { status: 409, code: "profile_empty", title: "Conflict", detail: "Add your skills to your profile first, so the preparation can say what you already know and what you still need." } })
        : route.continue(),
    );
    await panel.getByRole("button", { name: /Prepare/ }).first().click();
    await expect(panel.getByRole("alert")).toContainText("Add your skills to your profile first");
    await expect(panel.getByRole("alert").getByRole("link", { name: "Open your profile" })).toHaveAttribute("href", PATH.profile);
  });

  test("an empty profile or a failure is explained, and the position stays usable", async ({ page, request }) => {
    const id = await createPosition(request, unique("Unanalysed role"));
    await page.goto(PATH.job(id));

    await mockAnalysis(page, 409, {
      status: 409,
      code: "profile_empty",
      detail: "Add your skills to your profile first, so there is something to compare this position with.",
    });
    await page.getByRole("button", { name: "Analyze against my profile" }).click();
    const alert = page.getByRole("alert").filter({ hasText: "The analysis could not be done." });
    await expect(alert).toContainText("Add your skills to your profile first");
    await expect(alert.getByRole("link", { name: "Go to your profile" })).toHaveAttribute("href", PATH.profile);

    await page.unroute("**/api/v1/positions/*/analysis");
    await page.route("**/api/v1/positions/*/analysis", (route) => route.abort());
    await page.getByRole("button", { name: "Analyze against my profile" }).click();
    await expect(alert).toContainText("Could not reach the server.");
    await expect(alert.getByRole("link", { name: "Go to your profile" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Analyze against my profile" })).toBeEnabled();
  });

  test("a job can be tailored from a resume uploaded for it instead of the base resume", async ({ page, request }) => {
    const id = await createPosition(request, unique("Own resume role"));
    await page.goto(PATH.job(id));
    await jobTab(page, "resume").click();
    await openSetup(page); // (Changed on purpose, Sprint 04: the set-up is folded in the Resume tab.)
    const card = page.getByRole("region", { name: "Resume for this job" });
    const group = card.getByRole("group", { name: "Tailor from" });
    await expect(group.getByRole("radio", { name: "My base resume" })).toBeChecked();
    await expect(card.getByLabel("Resume file")).toHaveCount(0);

    // How long the tailored resume should be: the resume's own length unless another is chosen, and the choice is kept.
    const pages = card.getByLabel("Length of the tailored resume");
    await expect(pages).toHaveValue("");
    await expect(pages.getByRole("option").first()).toHaveText(/^Same as the resume/);
    await pages.selectOption("2");
    await expect(card.getByText(/kept to 2 pages/)).toBeVisible();
    await page.reload();
    await openSetup(page); // folded again after a reload
    await expect(card.getByLabel("Length of the tailored resume")).toHaveValue("2");

    await group.getByRole("radio", { name: "A resume I upload for this job" }).check();
    await expect(card.getByText(/its text is sent to OpenAI/)).toBeVisible();
    await expectNoA11yViolations(page);
    const file = { name: "For this job.docx", mimeType: "application/octet-stream", buffer: docx(["Avery Example", "Lead Engineer, Northwind"]) };

    // The wrong kind of file is refused before anything is sent.
    await card.getByLabel("Resume file").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
    await expect(card.getByRole("alert")).toContainText("Word document (.docx) or a PDF");

    // No AI key in tests, so the real upload is refused with the reason.
    await card.getByLabel("Resume file").setInputFiles(file);
    await expect(card.getByRole("alert")).toContainText("needs the AI reader");

    // With a reader: the uploaded resume is shown as the one in use, and going back restores the base resume.
    const position = await (await request.get(`/api/v1/positions/${id}`)).json();
    const uploaded = { ...position, baseResume: { id: "00000000-0000-7000-8000-00000000b001", name: "Own resume role – uploaded resume", forThisJob: true } };
    let cleared = 0;
    await page.route(`**/api/v1/positions/${id}/base-resume`, (route) => {
      if (route.request().method() === "DELETE") cleared++;
      return route.fulfill({ json: route.request().method() === "DELETE" ? position : uploaded });
    });
    await card.getByLabel("Resume file").setInputFiles(file);
    await expect(card.getByText("Tailoring for this job starts from the resume you uploaded for it.", { exact: false })).toBeVisible();
    await expect(card.getByRole("link", { name: "Own resume role – uploaded resume" })).toHaveAttribute("href", PATH.resumeEdit("00000000-0000-7000-8000-00000000b001")); // Sprint 02 fix: /resumes/{id} has no page (flow audit)
    await expect(card.getByLabel("Upload a different resume")).toBeVisible();
    await expect(card.getByRole("alert")).toHaveCount(0);

    await group.getByRole("radio", { name: "My base resume" }).check();
    await expect(card.getByText("Tailoring for this job starts from the resume you uploaded for it.", { exact: false })).toHaveCount(0);
    expect(cleared).toBe(1);
  });

  test("an experience can be added for one job and removed again", async ({ page, request }) => {
    const id = await createPosition(request, unique("Extra experience role"));
    await page.goto(PATH.job(id));
    await jobTab(page, "resume").click();
    await openSetup(page); // (Changed on purpose, Sprint 04: the set-up is folded in the Resume tab.)
    const card = page.getByRole("region", { name: "Resume for this job" });
    await expect(card.getByText("None. If you have a position that is not in your resume", { exact: false })).toBeVisible();

    await card.getByRole("button", { name: "Add an experience" }).click();
    const form = card.getByRole("group", { name: "New experience" });
    await expect(form.getByText(/your own resume is not changed/)).toBeVisible();
    await expectNoA11yViolations(page);

    // What is missing is said before anything is sent.
    await form.getByRole("button", { name: "Add to this job" }).click();
    await expect(card.getByRole("alert")).toContainText("Enter the job title.");
    await form.getByLabel("Job title").fill("Consultant");
    await form.getByLabel("Employer").fill("Tailspin");
    await form.getByLabel("Started (year and month)").fill("2022-01");
    await form.getByRole("button", { name: "Add to this job" }).click();
    await expect(card.getByRole("alert")).toContainText("Enter the month you left");
    await form.getByRole("checkbox", { name: "I work here now" }).check();
    await form.getByLabel(/What you did there/).fill("Advised on the ledger design.");
    await form.getByLabel("Points to write for it").selectOption("5");
    await form.getByRole("button", { name: "Add to this job" }).click();

    const list = card.getByRole("list", { name: "Experience added for this job" });
    await expect(list.getByRole("listitem")).toHaveText([/Consultant, Tailspin \(2022-01 to now\), 5 points/]);
    await expect(card.getByRole("alert")).toHaveCount(0);

    // It is kept with the job.
    await page.reload();
    await openSetup(page); // folded again after a reload
    await expect(card.getByRole("list", { name: "Experience added for this job" }).getByRole("listitem")).toHaveCount(1);
    await card.getByRole("button", { name: "Remove Consultant, Tailspin" }).click();
    await expect(card.getByText("None. If you have a position that is not in your resume", { exact: false })).toBeVisible();
  });

  test("an experience entered while adding a job is saved with it", async ({ page }) => {
    await page.goto(PATH.jobsTailor);
    const title = unique("Job with experience");
    await page.getByLabel("Job title", { exact: true }).first().fill(title);
    await page.getByLabel("Job description").fill(DESCRIPTION);
    // The experience form is one of the options, closed until asked for.
    await expect(page.getByRole("heading", { name: "Experience to add for this job" })).toBeHidden();
    await page.locator("summary", { hasText: "Options" }).click();
    await expect(page.getByRole("heading", { name: "Experience to add for this job" })).toBeVisible();

    await page.getByRole("button", { name: "Add an experience" }).click();
    const form = page.getByRole("group", { name: "New experience" });
    await form.getByLabel("Job title").fill("Consultant");
    await form.getByLabel("Employer").fill("Tailspin");
    await form.getByLabel("Started (year and month)").fill("2021-01");
    await form.getByLabel("Left (year and month)").fill("2021-12");
    await form.getByRole("button", { name: "Add to this job" }).click();
    await expect(page.getByRole("list", { name: "Experience to add for this job" }).getByRole("listitem")).toHaveText([/Consultant, Tailspin \(2021-01 to 2021-12\), 4 points/]);

    await page.getByRole("button", { name: "Save only" }).click();
    await expect(page).toHaveURL(/\/jobs\/[0-9a-f-]+$/);
    created.push(page.url().match(/jobs\/([0-9a-f-]+)/)![1]!);
    await jobTab(page, "resume").click();
    await openSetup(page); // (Changed on purpose, Sprint 04: the set-up is folded in the Resume tab.)
    const card = page.getByRole("region", { name: "Resume for this job" });
    await expect(card.getByRole("list", { name: "Experience added for this job" }).getByRole("listitem")).toHaveText([/Consultant, Tailspin/]);
  });

  test("the new job form asks for the file when a resume is to be uploaded, and a failed upload is explained on the job", async ({ page }) => {
    await page.goto(PATH.jobsTailor);
    const title = unique("Upload on create");
    await page.getByLabel("Job title").fill(title);
    await page.getByLabel(/Job description/).fill(DESCRIPTION);
    await page.getByRole("radio", { name: "A resume I upload for this job" }).check();
    await page.getByRole("button", { name: "Save only" }).click();
    await expect(page.locator("#position-resume-error")).toContainText("Choose the resume file to use for this job, or use your base resume.");
    await expect(page.getByTestId("job-form-errors")).toBeFocused();
    await page.getByTestId("job-form-errors").getByRole("link", { name: "Resume file" }).click();
    await expect(page.getByLabel("Resume file")).toBeFocused();

    // No AI key in tests: the job is saved, and its page says the resume could not be used.
    await page.getByLabel("Resume file").setInputFiles({ name: "Mine.docx", mimeType: "application/octet-stream", buffer: docx(["Avery Example"]) });
    await page.getByRole("button", { name: "Save only" }).click();
    await expect(page).toHaveURL(/\/jobs\/[0-9a-f-]+\?resume=failed$/);
    created.push(page.url().match(/jobs\/([0-9a-f-]+)/)![1]!);
    const card = page.getByRole("region", { name: "Resume for this job" });
    await expect(card.getByRole("alert")).toContainText("The resume you chose when adding this job could not be used.");
    await expect(card.getByRole("radio", { name: "A resume I upload for this job" })).toBeChecked();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
  });

  test("an unknown position says so", async ({ page }) => {
    await page.goto(PATH.job("00000000-0000-7000-8000-0000000000ff"));
    await expect(page.getByRole("heading", { name: "Position not found" })).toBeVisible();
    await page.getByRole("link", { name: `Back to ${BACK.jobs}` }).click();
    await expect(page).toHaveURL(AT.jobs);
  });

  test("client research shows what the client does with its sources, and failures are explained", async ({ page, request }) => {
    const id = await createPosition(request, unique("Researched role"));
    await page.goto(PATH.job(id));
    await jobTab(page, "job").click();
    const about = page.getByRole("region", { name: "About Contoso Bank" });
    await expect(about.getByText(/Only the company name and job title are sent to OpenAI/)).toBeVisible();

    // No AI key in tests, so the real call is refused with an explanation.
    await about.getByRole("button", { name: "Research Contoso Bank" }).click();
    await expect(about.getByRole("alert")).toContainText("Company research needs the AI provider, which is not configured.");

    let sent: string | null = "unset";
    await page.route("**/api/v1/positions/*/client-research", (route) => {
      sent = route.request().postData();
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          summary: "Contoso Bank is a retail bank with about 2 million customers.\nIt is moving its payments platform to event-driven services.",
          sources: [
            { title: "About Contoso", url: "https://contoso.example/about" },
            { title: "Not a web link", url: "javascript:alert(1)" },
          ],
          model: "example-model",
          createdAt: new Date().toISOString(),
        }),
      });
    });
    await about.getByRole("button", { name: "Research Contoso Bank" }).click();

    await expect(about.getByRole("heading", { name: "About Contoso Bank" })).toBeFocused();
    await expect(about.getByText("Contoso Bank is a retail bank with about 2 million customers.", { exact: false })).toBeVisible();
    await expect(about.getByRole("alert")).toHaveCount(0);
    const link = about.getByRole("link", { name: /About Contoso/ });
    await expect(link).toHaveAttribute("href", "https://contoso.example/about");
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");
    await expect(link).toHaveAttribute("target", "_blank");
    // Anything that is not an ordinary web address is shown as text, never as a link.
    await expect(about.getByRole("listitem").filter({ hasText: "Not a web link" })).toBeVisible();
    await expect(about.getByRole("link", { name: /Not a web link/ })).toHaveCount(0);
    await expect(about.getByText(/It can be wrong or about a different organization/)).toBeVisible();
    await expect(about.getByRole("button", { name: "Research again" })).toBeVisible();
    expect(sent).toBeNull(); // the browser sends no body: the server reads the client name from the position
    await expectNoA11yViolations(page);
  });

  test("a position without a client has nothing to research", async ({ page, request }) => {
    const id = await createPosition(request, unique("No client role"), null);
    await page.goto(PATH.job(id));
    await jobTab(page, "job").click();
    await expect(page.getByRole("heading", { name: "Job description" })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Research / })).toHaveCount(0);
  });

  test.describe("tailoring", () => {
    const proposal = (overrides: Record<string, unknown> = {}) => ({
      id: "00000000-0000-7000-8000-00000000b001",
      status: "proposed",
      method: "ai",
      model: "example-model",
      createdAt: new Date().toISOString(),
      droppedCount: 1,
      tailoredResume: null,
      warnings: [],
      changes: [
        {
          id: "chg_1",
          type: "rewrite_bullet",
          where: "Lead Engineer · Northwind",
          before: "Mentored 5 engineers.",
          after: "Coached and mentored 5 engineers on backend design.",
          reason: "The job asks for coaching.",
          decision: null,
        },
        {
          id: "chg_2",
          type: "reorder_skills",
          where: "Skills · Technologies",
          before: "Docker, C#, SQL Server",
          after: "C#, SQL Server, Docker",
          reason: "Puts the required skills first.",
          decision: null,
        },
      ],
      ...overrides,
    });

    test("changes are proposed, chosen one by one and turned into a new resume", async ({ page, request }) => {
      const id = await createPosition(request, unique("Tailored role"));
      await page.route(`**/api/v1/positions/${id}/tailoring`, (route) =>
        route.request().method() === "GET"
          ? route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ tailoring: null, aiEnabled: true }) })
          : route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(proposal()) }),
      );
      let acceptedSent: unknown = null;
      await page.route(`**/api/v1/positions/${id}/tailoring/*/apply`, (route) => {
        acceptedSent = route.request().postDataJSON();
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(
            proposal({
              status: "applied",
              tailoredResume: { id: "00000000-0000-7000-8000-00000000c001", name: "Tailored role – Contoso Bank" },
              changes: proposal().changes.map((c) => ({ ...c, decision: c.id === "chg_1" ? "accepted" : "rejected" })),
            }),
          ),
        });
      });
      let downloadUrl = "";
      await page.route("**/api/v1/resumes/*/download*", (route) => {
        downloadUrl = route.request().url();
        return route.fulfill({
          status: 200,
          contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          headers: { "Content-Disposition": "attachment; filename=\"Tailored role - Contoso Bank.docx\"" },
          body: "PK-not-a-real-file",
        });
      });
      await page.goto(PATH.job(id));
      await jobTab(page, "resume").click();
      const panel = page.getByRole("region", { name: "Tailored resume" });

      // Before anything is proposed: what will happen and what is sent.
      await expect(panel.getByText(/your base resume is never changed/)).toBeVisible();
      await expect(panel.getByText(/without your name or contact details/)).toBeVisible();
      await panel.getByRole("button", { name: "Propose changes" }).click();

      await expect(panel.getByRole("heading", { name: "Tailored resume" })).toBeFocused();
      // Wording changes are grouped by where they apply; each is one line that opens to the before and after.
      const changes = panel.getByRole("group", { name: "Proposed changes" }).getByRole("listitem");
      await expect(changes).toHaveCount(2);
      await expect(panel.getByRole("heading", { name: "Wording changes" })).toBeVisible();
      const job = panel.getByRole("list", { name: "Wording changes for Lead Engineer · Northwind" }).getByRole("listitem");
      await expect(job).toContainText("Reworded bullet point");
      await expect(job.getByText("Now", { exact: true })).toBeHidden();
      await job.locator("summary").click();
      await expect(job).toContainText("NowMentored 5 engineers.");
      await expect(job).toContainText("ProposedCoached and mentored 5 engineers on backend design.");
      await expect(job.getByText("Why: The job asks for coaching.")).toBeVisible();
      await expect(panel.getByText(/1 proposal was left out because it added a figure or skill that is not in your resume/)).toBeVisible();
      await expect(panel.locator(".apply-bar").getByText("2 of 2 selected")).toBeVisible();
      await expectNoA11yViolations(page);

      // Untick everything: nothing to create. Then keep only the first.
      const first = panel.getByRole("checkbox", { name: /Reworded bullet point/ });
      const second = panel.getByRole("checkbox", { name: /Reordered skills/ });
      await first.uncheck();
      await second.uncheck();
      await expect(panel.getByRole("button", { name: "Create and preview" })).toBeDisabled();
      await first.check();
      await expect(panel.locator(".apply-bar").getByText("1 of 2 selected")).toBeVisible();

      // Creating it downloads nothing. The format is asked for beside the preview, and Word is the answer unless changed.
      let downloaded = false;
      page.on("download", () => (downloaded = true));
      const shown = /\/api\/v1\/resumes\/[0-9a-f-]{36}$/;
      await page.route(shown, (route) => (route.request().method() === "GET" ? route.fulfill({ status: 500, contentType: "application/problem+json", body: JSON.stringify({ title: "Server error", status: 500 }) }) : route.fallback()));
      await panel.getByRole("button", { name: "Create and preview" }).click();
      const formats = panel.getByRole("group", { name: "Download as" });
      await expect(formats.getByRole("radio", { name: /Word/ })).toBeChecked();
      await expect(formats.getByRole("radio", { name: /PDF/ })).not.toBeChecked();
      // The server cannot show it just now: the page says so and still offers the file.
      const noPreview = panel.getByRole("status").filter({ hasText: "The preview could not be shown." });
      await expect(noPreview).toContainText("You can still download the resume above.");
      // This resume exists only in this test's answers, so the server then says it is not there: a download is not promised for it.
      await page.unroute(shown);
      await noPreview.getByRole("button", { name: "Try again" }).click();
      await expect(noPreview).toContainText("That resume was not found.");
      await expect(noPreview).not.toContainText("You can still download");
      expect(downloaded).toBe(false);
      const download = page.waitForEvent("download");
      await panel.getByRole("button", { name: "Download Word" }).click();
      expect((await download).suggestedFilename()).toBe("Tailored role - Contoso Bank.docx");
      expect(downloadUrl).toContain("/resumes/00000000-0000-7000-8000-00000000c001/download?format=docx");

      await expect(panel.getByRole("link", { name: "Tailored role – Contoso Bank" })).toHaveAttribute("href", PATH.resumeEdit("00000000-0000-7000-8000-00000000c001"));
      await expect(panel.getByText("Your base resume was not changed.", { exact: false })).toBeVisible();
      expect(acceptedSent).toEqual({ accepted: ["chg_1"] });
      await expect(changes.nth(0)).toContainText("Used");
      await expect(changes.nth(1)).toContainText("Not used");
      await expect(panel.getByRole("checkbox")).toHaveCount(0);
      await expect(panel.getByRole("button", { name: "Propose again" })).toBeVisible();
      // Back to the top first: the test tool's own scroll for the click above ignores the bar's scroll padding and leaves the
      // length dropdown under the fixed top bar, which axe then reads as two overlapping targets (Sprint 01, layout shift).
      await page.evaluate(() => window.scrollTo(0, 0));
      await expectNoA11yViolations(page);

      // The created resume can be downloaded again in the other format.
      const again = panel.getByRole("group", { name: "Download as" });
      await again.getByRole("radio", { name: /PDF/ }).check();
      const pdfDownload = page.waitForEvent("download");
      await panel.getByRole("button", { name: "Download PDF" }).click();
      await pdfDownload;
      expect(downloadUrl).toContain("format=pdf");
    });

    test("generate runs every step from one form, shows the keyword match and downloads the chosen format", async ({ page }) => {
      const title = unique("Generated role");
      const match = {
        before: 40,
        after: 60,
        terms: [
          { term: "C#", status: "covered", inProfile: true },
          { term: "payments", status: "covered", inProfile: false },
          { term: "Terraform", status: "added", inProfile: true },
          { term: "Azure", status: "missing", inProfile: true },
          { term: "Kafka", status: "missing", inProfile: false },
        ],
      };
      const withSkill = proposal({
        droppedCount: 0,
        keywordMatch: match,
        changes: [
          ...proposal().changes,
          { id: "chg_3", type: "add_skill", where: "Skills · Technologies", before: "", after: "Terraform", reason: "The job asks for this and your profile lists it, but your resume does not mention it.", decision: null },
          { id: "chg_4", type: "suggest_skill", where: "Skills · Technologies", before: "", after: "Jasmine", reason: "The job asks for this. It is not in your resume or your profile, so tick it only if you have this skill.", decision: null },
        ],
      });
      let proposals = 0;
      await page.route("**/api/v1/positions/*/tailoring", (route) => {
        // Nothing is proposed until the form asks; after that the job's page finds the proposal waiting.
        if (route.request().method() === "GET")
          return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ tailoring: proposals > 0 ? withSkill : null, aiEnabled: false }) });
        proposals++;
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(withSkill) });
      });
      await page.route("**/api/v1/positions/*/tailoring/*/apply", (route) =>
        route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ...withSkill,
            status: "applied",
            tailoredResume: { id: "00000000-0000-7000-8000-00000000c002", name: "Generated role" },
            changes: withSkill.changes.map((c) => ({ ...c, decision: "accepted" })),
            keywordMatch: { ...match, before: 40, after: 60 },
          }),
        }),
      );
      let format = "";
      await page.route("**/api/v1/resumes/*/download*", (route) => {
        format = new URL(route.request().url()).searchParams.get("format") ?? "";
        return route.fulfill({ status: 200, contentType: "application/pdf", headers: { "Content-Disposition": "attachment; filename=\"Generated role.pdf\"" }, body: "%PDF-not-real" });
      });
      let sent: Record<string, unknown> = {};
      page.on("request", (r) => {
        if (r.method() === "POST" && r.url().endsWith("/api/v1/positions")) sent = r.postDataJSON() as Record<string, unknown>;
      });

      await page.goto(PATH.jobsTailor);
      await expect(page.getByRole("heading", { name: "Tailor a resume to a job" })).toBeVisible();
      await page.getByLabel("Job title").fill(title);
      await page.getByLabel(/^Company/).fill("Contoso Bank");
      await page.getByLabel("Job description").fill(DESCRIPTION);
      // Only the essentials are open; the rest is under Options.
      await expect(page.getByLabel(/^Keywords the resume must cover/)).toBeHidden();
      await page.locator("summary", { hasText: "Options" }).click();
      await page.getByLabel(/^Keywords the resume must cover/).fill("payments, Kafka,  payments");
      await page.getByLabel(/^Anything else to focus on/).fill("Lead with the ledger work.");
      await expectNoA11yViolations(page);
      // There is one way to tailor, and it ends at the review: no button makes the file without it.
      await expect(page.getByRole("button", { name: /Tailor and download|Review changes first/ })).toHaveCount(0);
      await page.getByRole("button", { name: "Tailor my resume" }).click();

      // Saved, analysed (basic, on this computer) and proposed without another click; the address is clean afterwards.
      await expect(page).toHaveURL(AT.anyJob());
      created.push(page.url().split("/").pop()!);
      expect(sent).toMatchObject({ title, clientName: "Contoso Bank", keywords: ["payments", "Kafka"], notes: "Lead with the ledger work." });
      // Changes are waiting, so the page opens on Tailor; the job's own text is on its tab.
      await expect(jobTab(page, "resume")).toHaveAttribute("aria-selected", "true");
      await jobTab(page, "job").click();
      await expect(page.getByText("Keywords to cover: payments, Kafka")).toBeVisible();
      await expect(page.getByText("Lead with the ledger work.")).toBeVisible();
      await jobTab(page, "resume").click();
      const panel = page.getByRole("region", { name: "Tailored resume" });
      const changes = panel.getByRole("group", { name: "Proposed changes" }).getByRole("listitem");
      await expect(changes).toHaveCount(4);
      expect(proposals).toBe(1);

      // The keyword match, and plainly what cannot be added.
      const keywords = panel.getByRole("group", { name: "Keyword match" });
      await expect(keywords).toContainText("Keyword match: 40% now, 60% with all of these changes (3 of 5).");
      await expect(keywords).toContainText("Already in your resumeC#, payments");
      await expect(keywords).toContainText("Covered by these changesTerraform");
      await expect(keywords).toContainText("In your profile but left outAzure");
      await expect(keywords).toContainText("Not in your resume or profileKafka");
      await expect(keywords.getByText(/not skills that can be added to a skills list/)).toBeHidden(); // the detail is one click away
      await keywords.getByText("Which keywords").click();
      await expect(keywords.getByText(/not skills that can be added to a skills list/)).toBeVisible();
      await expect(keywords.getByRole("link", { name: "your profile" })).toHaveAttribute("href", PATH.profile);
      // A skill from the profile is a ticked chip.
      const own = panel.getByRole("list", { name: "Skills from your profile" });
      await expect(own.getByRole("checkbox", { name: "Terraform" })).toBeChecked();

      // What would add a claim about the person comes first, set apart; a skill outside the profile starts unticked.
      const confirm = panel.getByRole("region", { name: "Needs your confirmation" });
      await expect(confirm.getByText(/Each new point needs your answer, yes or no/)).toBeVisible();
      const suggested = confirm.getByRole("list", { name: "Suggested skills" });
      await expect(suggested.getByRole("checkbox", { name: "Jasmine" })).not.toBeChecked();
      await expect(panel.locator(".apply-bar").getByText("3 of 4 selected")).toBeVisible();
      await suggested.getByText("Jasmine").click();
      await expect(suggested.getByRole("checkbox", { name: "Jasmine" })).toBeChecked();
      await expect(panel.locator(".apply-bar").getByText("4 of 4 selected")).toBeVisible();
      await suggested.getByRole("checkbox", { name: "Jasmine" }).uncheck();
      await expectNoA11yViolations(page);

      // Choose PDF instead of the default.
      await panel.getByRole("button", { name: "Create and preview" }).click();
      await panel.getByRole("group", { name: "Download as" }).getByRole("radio", { name: /PDF/ }).check();
      const download = page.waitForEvent("download");
      await panel.getByRole("button", { name: "Download PDF" }).click();
      expect((await download).suggestedFilename()).toBe("Generated role.pdf");
      expect(format).toBe("pdf");
      await expect(panel.getByRole("group", { name: "Keyword match" })).toContainText("60% in the tailored resume");

      await page.setViewportSize({ width: 390, height: 800 });
      // (Changed on purpose, Sprint 03 story 3: the page is measured from its top. The status select in the next-steps row now sits where
      // the earlier steps left the scroll, half under the phone's sticky brand strip, which the target-size rule counts as obscured.)
      await page.evaluate(() => window.scrollTo(0, 0));
      await expectNoA11yViolations(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    });

    test("tailoring always ends at the review, and the file is not made until each new point has an answer", async ({ page }) => {
      const title = unique("Quick role");
      const quick = proposal({
        droppedCount: 0,
        changes: [
          ...proposal().changes,
          { id: "chg_3", type: "add_bullet", where: "Lead Engineer · Northwind", before: "", after: "Reviewed designs with the payments team.", reason: "The job asks for design reviews.", decision: null },
          { id: "chg_4", type: "suggest_skill", where: "Skills · Technologies", before: "", after: "Jasmine", reason: "The job asks for this.", decision: null },
        ],
      });
      let proposals = 0;
      let release: () => void = () => undefined;
      const held = new Promise<void>((resolve) => (release = resolve));
      await page.route("**/api/v1/positions/*/tailoring", async (route) => {
        if (route.request().method() === "GET")
          // Once proposed, the changes are waiting to be reviewed: nothing has been applied.
          return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ tailoring: proposals > 0 ? quick : null, aiEnabled: true }) });
        proposals++;
        await held; // held back so the progress can be looked at
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(quick) });
      });
      let accepted: string[] = [];
      await page.route("**/api/v1/positions/*/tailoring/*/apply", (route) => {
        accepted = (route.request().postDataJSON() as { accepted: string[] }).accepted;
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ...quick, status: "applied", tailoredResume: { id: "00000000-0000-7000-8000-00000000c003", name: "Quick role" } }),
        });
      });
      let format = "";
      await page.route("**/api/v1/resumes/*/download*", (route) => {
        format = new URL(route.request().url()).searchParams.get("format") ?? "";
        return route.fulfill({ status: 200, contentType: "application/octet-stream", headers: { "Content-Disposition": "attachment; filename=\"Quick role.docx\"" }, body: "not-real" });
      });

      await page.goto(PATH.jobsTailor);
      await page.getByLabel("Job title").fill(title);
      await page.getByLabel("Job description").fill(DESCRIPTION);
      await page.getByRole("button", { name: "Tailor my resume" }).click();

      // The form gives way to the steps of this run. Making the file is not one of them: that is the person's to do.
      const steps = page.getByRole("list", { name: "Steps" }).getByRole("listitem");
      await expect(steps).toHaveText([/Save the job/, /Compare the job with your profile/, /Work out the changes to your resume/]);
      await expect(steps.nth(2)).toHaveAttribute("aria-current", "step");
      await expect(steps.nth(0)).toContainText("(done)");
      await expect(page.getByRole("heading", { name: `Working on ${title}` })).toBeFocused();
      await expect(page.getByRole("progressbar", { name: "Progress" })).toBeVisible();
      await expect(page.getByLabel("Job title")).toBeHidden();
      await expectNoA11yViolations(page);
      release();

      await expect(page).toHaveURL(AT.anyJob());
      created.push(page.url().split("/").pop()!);
      expect(accepted).toEqual([]);
      expect(format).toBe("");
      const panel = page.getByRole("region", { name: "Tailored resume" });
      const confirm = panel.getByRole("region", { name: "Needs your confirmation" });

      // The new point waits for an answer, and until it has one the resume cannot be made.
      const point = confirm.getByRole("list", { name: "New points for Lead Engineer · Northwind" }).getByRole("listitem");
      await expect(point).toContainText("Reviewed designs with the payments team.");
      await expect(confirm.getByText("1 still to answer")).toBeVisible();
      const create = panel.getByRole("button", { name: "Create and preview" });
      await expect(create).toBeDisabled();
      await expect(panel.getByRole("link", { name: "1 new point needs your answer before the resume can be made" })).toBeVisible();
      await expect(point.getByRole("button", { name: "Yes, add it" })).toHaveAttribute("aria-pressed", "false");
      await expect(point.getByRole("button", { name: "No, leave it out" })).toHaveAttribute("aria-pressed", "false");
      await expectNoA11yViolations(page);
      if (process.env.LOOK_SHOTS) await panel.screenshot({ path: `${process.env.LOOK_SHOTS}/review-waiting.png` });

      // No is an answer too: the resume can now be made, without that point.
      await point.getByRole("button", { name: "No, leave it out" }).click();
      await expect(confirm.getByText("All answered")).toBeVisible();
      await expect(create).toBeEnabled();
      await expect(panel.locator(".apply-bar").getByText("2 of 4 selected")).toBeVisible();
      // Changing the answer to yes adds it.
      await point.getByRole("button", { name: "Yes, add it" }).click();
      await expect(point.getByRole("button", { name: "Yes, add it" })).toHaveAttribute("aria-pressed", "true");
      await expect(panel.locator(".apply-bar").getByText("3 of 4 selected")).toBeVisible();

      // Creating it shows it; the file comes when it is asked for.
      await create.click();
      const download = page.waitForEvent("download");
      await panel.getByRole("button", { name: "Download Word" }).click();
      expect((await download).suggestedFilename()).toBe("Quick role.docx");
      expect(format).toBe("docx");
      // What the person agreed to: the rewording, and the point they said yes to. The skill outside the profile was never ticked.
      expect(accepted).toEqual(["chg_1", "chg_2", "chg_3"]);
    });

    test("a failed download after creating says the resume exists and offers the download again", async ({ page, request }) => {
      const id = await createPosition(request, unique("Download fails"));
      await page.route(`**/api/v1/positions/${id}/tailoring`, (route) =>
        route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(route.request().method() === "GET" ? { tailoring: proposal(), aiEnabled: true } : proposal()) }),
      );
      await page.route(`**/api/v1/positions/${id}/tailoring/*/apply`, (route) =>
        route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(proposal({ status: "applied", tailoredResume: { id: "00000000-0000-7000-8000-00000000c003", name: "Download fails" } })) }),
      );
      await page.route("**/api/v1/resumes/*/download*", (route) =>
        route.fulfill({ status: 404, contentType: "application/problem+json", body: JSON.stringify({ status: 404, code: "not_found", detail: "Resume was not found." }) }),
      );
      await page.goto(PATH.job(id));
      const panel = page.getByRole("region", { name: "Tailored resume" });

      await panel.getByRole("button", { name: "Create and preview" }).click();

      await expect(panel.getByRole("link", { name: "Download fails" })).toBeVisible();
      await panel.getByRole("button", { name: "Download Word" }).click();
      await expect(panel.getByText("Error: The file could not be downloaded. Resume was not found.")).toBeVisible();
    });

    test("a missing base resume and a stale proposal are explained", async ({ page, request }) => {
      await page.addInitScript(() => localStorage.setItem("careerstudio:theme", JSON.stringify({ mode: "dark", theme: "aurora" })));
      const id = await createPosition(request, unique("Untailored role"));
      const problem = (code: string, detail: string) => ({ status: 409, contentType: "application/problem+json", body: JSON.stringify({ status: 409, code, detail }) });
      let post = problem("base_resume_missing", "Save a base resume first: upload your resume on the Profile page and choose to save it as your base resume.");
      await page.route(`**/api/v1/positions/${id}/tailoring`, (route) =>
        route.request().method() === "GET"
          ? route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ tailoring: null, aiEnabled: false }) })
          : route.fulfill(post),
      );
      await page.goto(PATH.job(id));
      await jobTab(page, "resume").click();
      const panel = page.getByRole("region", { name: "Tailored resume" });
      await expect(panel.getByText(/only the order of your skills is changed/)).toBeVisible(); // no AI: says what it can and cannot do

      await panel.getByRole("button", { name: "Propose changes" }).click();
      await expect(panel.getByRole("alert")).toContainText("Save a base resume first");
      await expect(panel.getByRole("alert").getByRole("link", { name: "Go to your profile" })).toHaveAttribute("href", PATH.profile);

      post = { status: 200, contentType: "application/json", body: JSON.stringify(proposal({ method: "basic", model: null, droppedCount: 0 })) };
      await panel.getByRole("button", { name: "Propose changes" }).click();
      await expect(panel.getByRole("alert")).toHaveCount(0);
      await expect(panel.getByText(/Basic tailoring \(skill order only\)/)).toBeVisible();

      await page.route(`**/api/v1/positions/${id}/tailoring/*/apply`, (route) =>
        route.fulfill(problem("proposal_stale", "Your base resume has changed since these changes were proposed. Propose changes again.")),
      );
      await panel.getByRole("button", { name: "Create and preview" }).click();
      await expect(panel.getByRole("alert")).toContainText("Your base resume has changed since these changes were proposed.");
      await expect(panel.getByRole("alert").getByRole("link")).toHaveCount(0);
      await expect(panel.getByRole("checkbox")).toHaveCount(2); // the choices are still there
      await expectNoA11yViolations(page);

      await page.setViewportSize({ width: 390, height: 800 });
      await expectNoA11yViolations(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    });

    test("a proposal with nothing to change says so", async ({ page, request }) => {
      const id = await createPosition(request, unique("Already fits"));
      await page.route(`**/api/v1/positions/${id}/tailoring`, (route) =>
        route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ tailoring: proposal({ changes: [], droppedCount: 0 }), aiEnabled: true }) }),
      );
      await page.goto(PATH.job(id));
      const panel = page.getByRole("region", { name: "Tailored resume" });
      await expect(panel.getByText("No changes were proposed", { exact: false })).toBeVisible();
      await expect(panel.getByRole("button", { name: "Create and preview" })).toHaveCount(0);
      await expect(panel.getByRole("button", { name: "Propose again" })).toBeVisible();
    });
  });

  test("a row in My jobs opens the job from anywhere on it; its Delete button only deletes, with Undo", async ({ page, request }) => {
    const title = unique("Whole row");
    const id = await createPosition(request, title);
    await page.goto(PATH.jobs);
    const row = page.getByRole("listitem").filter({ hasText: title });
    await row.getByRole("button", { name: new RegExp(`^Delete ${title}`) }).click();
    // Changed on purpose (Sprint 04b story 3): no dialog; the row goes and Undo is offered (the server delete waits out the window). Undo brings it back.
    await expect(page.getByTestId("job-undo")).toBeVisible();
    await expect(page).toHaveURL(AT.jobs);
    await page.getByTestId("job-undo").click();
    await expect(row).toBeVisible();
    await row.click({ position: { x: 4, y: 4 } });
    await expect(page).toHaveURL(new RegExp(`/jobs/${id}$`));
  });
});

test.describe("Showing the job's skills in the most recent position", () => {
  test("is offered on the job form before anything is written, where the AI agent is on", async ({ page }) => {
    // The test API has no AI agent: stand in for a copy that has one.
    await page.route("**/api/v1/positions", (route) =>
      route.request().method() === "GET" ? route.fulfill({ json: { items: [], aiEnabled: true, researchEnabled: true } }) : route.continue(),
    );
    await page.goto(PATH.jobsTailor);

    const option = page.getByLabel("Show this job's skills in my two most recent positions");
    await expect(option).not.toBeChecked(); // never assumed: only the person knows what they did there
    await expect(page.getByText(/Tick this only if you used those\s+skills there: the resume will say you did\./)).toBeVisible();
    await option.check();
    await expect(option).toBeChecked();
    await expectNoA11yViolations(page);
  });

  test("is not offered where there is no AI agent to write the points", async ({ page }) => {
    await page.goto(PATH.jobsTailor);
    await expect(page.getByRole("heading", { level: 2, name: "Tailor a resume to a job" })).toBeVisible();
    await expect(page.getByLabel("Show this job's skills in my two most recent positions")).toHaveCount(0);
  });
});
