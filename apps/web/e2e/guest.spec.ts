import { expect, test } from "./fixtures";
import { expectNoA11yViolations, unique } from "./helpers";
import { PATH, AT, barLink, placeLink, bar } from "./routes";

// Trying the app without an account: two jobs, a tailored resume for each, then an account is asked for.
test.use({ storageState: { cookies: [], origins: [] } });

const headers = { "X-CareerStudio-Client": "web" };
const DESCRIPTION =
  "We are looking for a Senior Backend Engineer to build REST APIs with C# and ASP.NET Core, work with SQL Server and Docker, and mentor engineers on a payments team.";

test.describe("A free try without an account", () => {
  test("starts from the start page, asks for a resume to upload, and keeps account pages for accounts", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(AT.today);
    await expect(page.getByRole("heading", { level: 1, name: "A resume written for each job" })).toBeVisible();
    // The introduction says everything an account gives, not only resumes; and offers no way out to someone who is not in.
    await expect(page.getByRole("region", { name: "Everything for the job hunt, in one place" }).getByRole("listitem")).toHaveCount(6);
    await expect(page.getByRole("region", { name: "Everything for the job hunt, in one place" })).toContainText("Interview preparation");
    await expect(page.getByRole("button", { name: "Sign out" })).toHaveCount(0);
    if (process.env.LOOK_SHOTS) await page.screenshot({ path: `${process.env.LOOK_SHOTS}/landing.png`, fullPage: true });
    await expect(page.getByText("Your first two tailored resumes are free and need no account.")).toBeVisible();
    await expectNoA11yViolations(page);

    await page.getByRole("button", { name: "Tailor a resume" }).click();
    await expect(page).toHaveURL(AT.jobsTailor);
    await expect(page.getByRole("heading", { level: 2, name: "Tailor a resume to a job" })).toBeVisible();

    // There is no base resume to choose: the resume is uploaded, and asked for by name.
    await expect(page.getByText("My base resume")).toBeHidden();
    await expect(page.getByLabel("Your resume")).toBeVisible();
    await expect(page.getByText("Your first two are free and need no account.")).toBeVisible();
    await expectNoA11yViolations(page);
    await page.getByLabel("Job title").fill("Senior Backend Engineer");
    await page.getByLabel("Job description").fill(DESCRIPTION);
    await page.getByRole("button", { name: "Tailor my resume" }).click();
    // Said twice on purpose (clearer errors, Sprint 05): in the list of what to correct, and beside the field itself.
    await expect(page.getByRole("listitem").filter({ hasText: "Choose your resume file." })).toBeVisible();
    await expect(page.locator("#position-resume-error")).toContainText("Choose your resume file.");

    // The profile, the library and settings belong to an account.
    await page.goto(PATH.resumes);
    await expect(page.getByRole("heading", { level: 1, name: "Create an account to use this page" })).toBeVisible();
    // Profile and Settings are not offered to someone who is not signed in; going to the profile's address says why.
    await expect(barLink(page, "me")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Settings" })).toHaveCount(0);
    await page.goto(PATH.profile);
    await expect(page.getByRole("heading", { level: 1, name: "Create an account to use this page" })).toBeVisible();
    // What they do get is light or dark: three choices, nothing else.
    await page.getByRole("button", { name: "Theme" }).click();
    await expect(page.getByRole("radio")).toHaveCount(3);
    await page.getByRole("radio", { name: /^Dark/ }).check();
    await expect(page.locator("html")).toHaveAttribute("data-mode", "dark");
    await expect(page.getByRole("link", { name: "All settings" })).toHaveCount(0);
    await page.getByRole("radio", { name: /^System/ }).check();
    await page.keyboard.press("Escape");
    await expectNoA11yViolations(page);
    await page.getByRole("link", { name: "Create an account" }).click();
    await expect(page).toHaveURL(/\/signup$/);
    await expect(page.getByRole("heading", { level: 1, name: "Create your account" })).toBeVisible();
  });

  test("after its two jobs, the next asks for an account, and the jobs stay to be opened", async ({ page }) => {
    await page.goto(PATH.today);
    await page.getByRole("button", { name: "Tailor a resume" }).click();
    await expect(page).toHaveURL(AT.jobsTailor);
    const title = unique("Free try job");
    expect((await page.request.post("/api/v1/positions", { headers, data: { title, description: DESCRIPTION } })).status()).toBe(201);

    // With one made, the form is still offered for the second.
    await page.goto(PATH.jobsTailor);
    await expect(page.getByLabel("Job title")).toBeVisible();
    await expect(page.getByText("You have made your free resumes")).toHaveCount(0);
    expect((await page.request.post("/api/v1/positions", { headers, data: { title: unique("Second free job"), description: DESCRIPTION } })).status()).toBe(201);

    // A third job is refused by the server, whatever the page shows.
    const second = await page.request.post("/api/v1/positions", { headers, data: { title: "Another", description: DESCRIPTION } });
    expect(second.status()).toBe(403);
    expect(((await second.json()) as { code: string }).code).toBe("account_required");

    await page.goto(PATH.jobs);
    await expect(page.getByText("You have made your free resumes")).toBeVisible();
    await expect(page.getByLabel("Job title")).toBeHidden();
    await expectNoA11yViolations(page);
    // The free resumes are right there, under the notice; no more can be started.
    await expect(page.getByRole("button", { name: "Tailor a resume" })).toHaveCount(0);
    const row = page.getByRole("listitem").filter({ hasText: title });
    await expect(row).toBeVisible();
    await expect(row.getByRole("button", { name: /Delete/ })).toHaveCount(0);

    await page.goto(PATH.today);
    await expect(page.getByText("You have made your free resumes")).toBeVisible();
    await expect(page.getByRole("button", { name: "Tailor a resume" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Create an account" })).toBeVisible();
  });

  test("when the free try has already been used, the start page says so and does not say when another is possible", async ({ page }) => {
    await page.route("**/api/v1/auth/guest", (route) =>
      route.fulfill({
        status: 403,
        contentType: "application/problem+json",
        body: JSON.stringify({ status: 403, code: "account_required", detail: "The free try has already been used. Create an account to carry on: it is free." }),
      }),
    );
    await page.goto(PATH.today);
    await page.getByRole("button", { name: "Tailor a resume" }).click();

    await expect(page.getByRole("alert").filter({ hasText: "The free try is not available" })).toContainText("The free try has already been used.");
    await expect(page).toHaveURL(AT.today);
    await expect(page.getByRole("link", { name: "Create an account" })).toBeVisible();
    await expectNoA11yViolations(page);
  });

  test("the start page says what the app is and how it treats a resume, without anything made up about its users", async ({ page }) => {
    await page.goto(PATH.today);
    await expect(page.getByRole("heading", { level: 1, name: "A resume written for each job" })).toBeVisible();
    // In order: how it works, what it does, a look around, what it promises, what is free, questions, and a close.
    await expect(page.getByRole("main").getByRole("heading", { level: 2 })).toHaveText([
      "1. Paste the job", "2. Upload your resume", "3. Download it tailored",
      "Everything for the job hunt, in one place", "Look around before you sign up", "You stay in control",
      "What you get, with and without an account", "Questions people ask", "Start with one job",
    ]);
    // The old search box is gone from here: jobs are on Find jobs and lessons on Learn.
    await expect(page.getByRole("region", { name: "Try it now, no account needed" })).toHaveCount(0);
    const look = page.getByRole("region", { name: "Look around before you sign up" });
    await expect(look.getByRole("link", { name: /See real jobs for your role/ })).toHaveAttribute("href", PATH.findJobs);
    await expect(look.getByRole("link", { name: /Read a lesson/ })).toHaveAttribute("href", PATH.learn);
    await expect(page.getByRole("region", { name: "You stay in control" }).getByRole("listitem")).toHaveCount(6);
    // The limits in the comparison are the real ones.
    const table = page.getByRole("region", { name: "What you get, with and without an account" }).getByRole("table");
    await expect(table.getByRole("row", { name: /Lessons/ })).toContainText("The first four steps of any lesson");
    await expect(table.getByRole("row", { name: /Job search/ })).toContainText("two searches a day");
    // Questions open to their answers.
    const faq = page.getByRole("region", { name: "Questions people ask" });
    await expect(faq.getByText("Nothing is added without it", { exact: false })).toBeHidden();
    await faq.getByText("Will it invent experience I do not have?").click();
    await expect(faq.getByText("unless you confirm it", { exact: false })).toBeVisible();
    // Nothing that would need real customers to be true: no counts of users, ratings or praise.
    await expect(page.getByRole("main")).not.toContainText(/\d[\d,.]*\+? (users|job seekers|customers)|testimonial|rated \d|Trustpilot/i);
    if (process.env.LOOK_SHOTS) await page.screenshot({ path: `${process.env.LOOK_SHOTS}/landing-new.png`, fullPage: true });
    await expectNoA11yViolations(page);
    await page.setViewportSize({ width: 390, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    await expectNoA11yViolations(page);
  });

  test("a visitor can use the app before signing up: lessons on Learn, and jobs and interview preparation on Find jobs", async ({ page }) => {
    // Lessons: found as they type, with nothing sent anywhere, and open without signing in.
    await page.goto(PATH.learn);
    const search = page.getByRole("region", { name: "Search the lessons" });
    await search.getByLabel("Find a lesson by your role, a skill, or a topic").fill("Project manager");
    const lessons = search.getByRole("list", { name: "Lessons and courses found" }).getByRole("listitem");
    await expect(lessons.first()).toContainText("Project management");
    await expect(lessons.first().getByRole("link")).toHaveAttribute("href", PATH.learnAt("project-management"));
    await expect(lessons.nth(1).getByRole("link")).toHaveAttribute("href", /^\/prepare\/learn\/project-management\/pm-/);
    await expectNoA11yViolations(page);
    // The top of the page says how much there is; a visitor has finished nothing, so that is not counted.
    await expect(page.getByLabel("What there is to learn").getByRole("term")).toHaveText(["Courses", "Lessons", "Hours, about"]);
    // A course does not tell someone without an account that their progress is saved to one.
    await page.goto(PATH.learnAt("project-management"));
    await expect(page.getByRole("region", { name: "Your progress" })).toContainText("0 of 5 lessons finished. Kept in this browser. Create an account to keep it everywhere.");
    await expect(page.getByRole("region", { name: "Your progress" }).getByRole("progressbar")).toHaveAttribute("max", "5");
    // A link drawn as a filled button keeps its text colour when pointed at (it once took the colour of its own background).
    const start = page.getByRole("region", { name: "Your progress" }).getByRole("link", { name: /^Start: / });
    const colourOf = () => start.evaluate((el) => getComputedStyle(el).color);
    const resting = await colourOf();
    await start.hover();
    await page.waitForTimeout(400);
    expect(await colourOf()).toBe(resting);
    await expectNoA11yViolations(page); // contrast is checked with the pointer on it
    await page.mouse.move(0, 0);
    await expectNoA11yViolations(page);
    await page.setViewportSize({ width: 390, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(PATH.learn);
    await search.getByLabel("Find a lesson by your role, a skill, or a topic").fill("Underwater welding");
    await expect(search.getByText("Nothing here teaches that yet.", { exact: false })).toBeVisible();
    await search.getByRole("button", { name: "Project manager" }).click();

    // A lesson opens and can be stepped through, without being sent to sign in.
    await lessons.nth(1).getByRole("link").click();
    await expect(page).toHaveURL(/\/prepare\/learn\/project-management\/pm-[a-z-]+$/);
    await expect(page.getByRole("region", { name: "Picture for this step" })).toBeVisible();
    await page.getByRole("button", { name: /^Next: / }).click();
    await expect(page).toHaveURL(/\?step=2$/);
    // The first four steps are a visitor's to read; the fifth asks for an account, and says how much they have read.
    await page.getByRole("button", { name: /^Next: / }).click();
    await page.getByRole("button", { name: /^Next: / }).click();
    await expect(page).toHaveURL(/\?step=4$/);
    await page.getByRole("button", { name: /^Next: / }).click();
    const gate = page.getByRole("region", { name: "Create an account to carry on" });
    await expect(gate).toContainText(/You have read the first 4 of this lesson's \d+ steps/);
    await expect(page.getByRole("region", { name: "Picture for this step" })).toHaveCount(0);
    await expectNoA11yViolations(page);
    // The picture for a step is a stage with depth: parts stand on a floor and what travels is lit. On a phone the
    // picture scrolls inside its own frame and the page itself does not move sideways.
    await page.goto(PATH.learnAt("system-design/load-balancing?step=4"));
    const stage = page.getByRole("group", { name: "Picture, scrolls sideways on a narrow screen" });
    await expect(stage.getByRole("img")).toBeVisible();
    expect(await stage.evaluate((el) => getComputedStyle(el).perspective)).not.toBe("none");
    await expectNoA11yViolations(page);
    await page.setViewportSize({ width: 390, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    // ...and the words and the picture are one column, each the width of the screen (the words once had a 26px strip).
    expect(await page.getByRole("region", { name: "Picture for this step" }).evaluate((el) => el.getBoundingClientRect().width)).toBeGreaterThan(300);
    expect(await page.getByRole("heading", { level: 2, name: "Not all requests are equal" }).evaluate((el) => el.getBoundingClientRect().width)).toBeGreaterThan(250);
    await expectNoA11yViolations(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(PATH.learnStudio);
    await expect(page).toHaveURL(/\/signin/);

    // Jobs: a few real listings on request, how many there were, and what an account adds.
    const sent: string[] = [];
    await page.route("**/api/v1/job-search/preview**", (route) => {
      sent.push(new URL(route.request().url()).search);
      return route.fulfill({
        json: {
          configured: true, total: 14, fromKept: false, opensLeft: 2,
          items: [
            { id: "a", title: "Senior Project Manager", company: "Fabrikam", location: "Austin, TX", remote: false, postedAt: new Date().toISOString(), source: "LinkedIn", employmentType: "FULLTIME", salary: "$110,000 a year", opened: false },
            { id: "b", title: "Delivery Manager", company: "Tailspin", location: null, remote: true, postedAt: null, source: null, employmentType: null, salary: null, opened: false },
          ],
        },
      });
    });
    await page.goto(PATH.findJobs);
    const jobsCard = page.getByRole("region", { name: "Look at real jobs, no account needed" });
    await page.getByLabel("Job title or skill").fill("Project manager");
    await jobsCard.getByLabel(/^Where/).fill("Texas");
    await jobsCard.getByRole("button", { name: "Show me jobs" }).click();
    const jobs = jobsCard.getByRole("list", { name: "Jobs found" }).getByRole("listitem");
    await expect(jobs).toHaveCount(2);
    await expect(jobs.first()).toContainText("Fabrikam · Austin, TX");
    await expect(jobs.nth(1)).toContainText("Tailspin · Remote");
    await expect(jobsCard.getByText(/Showing 2 of 14 posted in the past week for “Project manager”\. Choose any two to open in full/)).toBeVisible();
    expect(sent).toEqual(["?keywords=Project+manager&location=Texas"]);

    // Interview preparation, in the tab beside the jobs: from the job title typed, or from a job description if they have one.
    let asked: unknown = null;
    await page.route("**/api/v1/interview-prep/preview", (route) => {
      asked = route.request().postDataJSON();
      return route.fulfill({
        json: {
          roleFocus: "You will plan and run delivery for a banking client.", fromDescription: true, method: "ai",
          expectations: [{ area: "Planning", why: "You own the release plan.", evidence: "" }],
          topics: [{ topic: "Risk management", priority: "high", whatToKnow: ["Likelihood times impact", "The four responses"] }],
          questions: [{ question: "How do you handle a slipping critical task?", kind: "role", goodAnswer: ["Find the float"] }],
        },
      });
    });
    await page.getByRole("tab", { name: "Prepare for an interview" }).click();
    const prep = page.getByRole("region", { name: "Prepare for an interview" });
    await expect(prep.getByText(/prepared from the job title or skill you typed above \(“Project manager”\)/)).toBeVisible();
    await prep.getByLabel(/^Job description/).fill("Senior Project Manager for a banking client. You will plan releases and manage risk.");
    await prep.getByRole("button", { name: "Prepare me" }).click();
    await expect(prep.getByText("You will plan and run delivery for a banking client.")).toBeVisible();
    await expect(prep.getByRole("list", { name: "Topics to prepare" }).getByRole("listitem").first()).toContainText("Risk management");
    await expect(prep.getByRole("list", { name: "Likely questions" })).toContainText("How do you handle a slipping critical task?");
    expect(asked).toEqual({ description: "Senior Project Manager for a banking client. You will plan releases and manage risk.", topic: "Project manager" });
    await expectNoA11yViolations(page);
    // Past what a free try has, the server says so, and both ways forward follow the message.
    await page.unroute("**/api/v1/interview-prep/preview");
    await page.route("**/api/v1/interview-prep/preview", (route) =>
      route.fulfill({ status: 429, contentType: "application/problem+json", json: { status: 429, code: "preview_limit_reached", title: "Too many", detail: "That is all the interview preparation a free try has. Create an account for more: it is free, and prepares you against your own profile." } }),
    );
    await prep.getByRole("button", { name: "Prepare me" }).click();
    await expect(prep.getByRole("alert")).toContainText("That is all the interview preparation a free try has.");
    await expect(prep.getByRole("alert").getByRole("link", { name: "Create an account" })).toHaveAttribute("href", "/signup");
    await expect(prep.getByRole("alert").getByRole("link", { name: "sign in" })).toHaveAttribute("href", "/signin");
  });

  test("nothing that belongs to an account can be reached without one, whichever way a visitor arrives", async ({ page }) => {
    // Every page of an account sends a visitor to sign in, when opened by its address...
    for (const path of ["/resumes", "/profile", "/jobs", "/settings", "/learn/studio"]) {
      await page.goto(path);
      await expect(page, path).toHaveURL(/\/signin/);
    }
    // ...and the server refuses the data behind them, whatever the page does.
    for (const api of ["/api/v1/resumes?page=1", "/api/v1/profile", "/api/v1/positions", "/api/v1/learning/lessons", "/api/v1/learning/progress", "/api/v1/job-search?keywords=developer", "/api/v1/job-search/preview?keywords=developer"]) {
      expect((await page.request.get(api, { headers })).status(), api).toBe(401);
    }
    expect((await page.request.post("/api/v1/interview-prep/preview", { headers, data: { topic: "developer" } })).status()).toBe(401);

    // Find jobs is not one of them: a visitor is shown a preview there, not a demand to sign in. The bar offers a
    // visitor only places that answer: no jobs or resumes of their own, and no profile.
    await page.route("**/api/v1/job-search/preview**", (route) =>
      route.fulfill({
        json: {
          configured: true, total: 9, fromKept: true, opensLeft: 1,
          items: [
            { id: "j1", title: "Backend Developer", company: "Contoso", location: "Austin, TX", remote: false, postedAt: null, source: "Dice", employmentType: null, salary: null, opened: false },
            { id: "j2", title: "Platform Engineer", company: "Fabrikam", location: null, remote: true, postedAt: null, source: "Indeed", employmentType: null, salary: null, opened: false },
          ],
        },
      }),
    );
    // Opening a listing: the first is given in full and uses the visitor's last opening, so the second is refused.
    await page.route("**/api/v1/job-search/preview/listing**", (route) =>
      new URL(route.request().url()).searchParams.get("id") === "j1"
        ? route.fulfill({ json: { id: "j1", title: "Backend Developer", company: "Contoso", location: "Austin, TX", remote: false, postedAt: null, source: "Dice", applyUrl: "https://jobs.example/backend", description: `Contoso needs a backend developer.\n${DESCRIPTION}`, employmentType: null, salary: null, opensLeft: 0 } })
        : route.fulfill({ status: 429, contentType: "application/problem+json", json: { status: 429, code: "open_limit_reached", title: "Too many", detail: "A free try opens two of these jobs. Create an account to open every job the search finds: it is free." } }),
    );
    await page.goto(PATH.today);
    const nav = bar(page);
    await expect(nav.getByRole("link")).toHaveText(["Today", "Jobs", "Prepare"]); // (Sprint 04: the four places; a visitor has no Me)
    await barLink(page, "jobs").click(); // for a visitor, Jobs is the search preview
    await expect(page).toHaveURL(AT.findJobs);
    await expect(page.getByRole("heading", { level: 1, name: "Search jobs" })).toBeVisible();
    const preview = page.getByRole("region", { name: "Look at real jobs, no account needed" });
    await preview.getByRole("button", { name: "Show me jobs" }).click();
    await expect(preview.getByRole("alert")).toHaveText("Type a job title or a skill first.");
    // Jobs and interview preparation are two tabs at the top, so that neither is under the other and missed.
    const tabs = page.getByRole("tablist", { name: "What to do" });
    await expect(tabs.getByRole("tab")).toHaveText(["Look at jobs", "Prepare for an interview"]);
    await expect(tabs.getByRole("tab", { name: "Look at jobs" })).toHaveAttribute("aria-selected", "true");
    await page.getByLabel("Job title or skill").fill("Backend developer");
    await preview.getByRole("button", { name: "Show me jobs" }).click();
    const found = preview.getByRole("list", { name: "Jobs found" }).getByRole("listitem");
    await expect(found).toHaveText([/Backend Developer.*Contoso · Austin, TX/, /Platform Engineer.*Fabrikam · Remote/]);
    await expect(preview.getByText(/Showing 2 of 9 posted in the past week for “Backend developer”\. Choose any one to open in full/)).toBeVisible();
    await expect(page.getByRole("region", { name: "What an account adds" }).getByRole("link", { name: "Create an account" })).toHaveAttribute("href", "/signup");
    await expect(page).toHaveURL(AT.findJobs); // still here
    await expectNoA11yViolations(page);

    // A listing opens in place: its description, the posting it came from, and what can be done with it.
    const first = found.nth(0);
    await first.getByRole("button", { name: /Backend Developer/ }).click();
    await expect(first.getByRole("button", { name: /Backend Developer/ })).toHaveAttribute("aria-expanded", "true");
    await expect(first.getByRole("group", { name: "Description of Backend Developer" })).toContainText("Contoso needs a backend developer.");
    await expect(first.getByRole("link", { name: /See the original posting/ })).toHaveAttribute("href", "https://jobs.example/backend");
    await expect(first.getByRole("link", { name: /See the original posting/ })).toHaveAttribute("target", "_blank");
    await expectNoA11yViolations(page);
    // That was the last one a free try opens: the other says how to open it, and is not a control any more.
    await expect(preview.getByText(/You have opened the jobs a free try includes/)).toBeVisible();
    await expect(found.nth(1).getByRole("button")).toHaveCount(0);
    await expect(found.nth(1).getByRole("link", { name: "Create an account" })).toHaveAttribute("href", "/signup");
    // Closing and opening it again asks for nothing more.
    await first.getByRole("button", { name: /Backend Developer/ }).click();
    await expect(first.getByRole("group", { name: "Description of Backend Developer" })).toBeHidden();
    await first.getByRole("button", { name: /Backend Developer/ }).click();

    // From the listing to preparing for its interview: the other tab opens with the description filled in.
    await first.getByRole("button", { name: "Prepare me for this interview" }).click();
    await expect(tabs.getByRole("tab", { name: "Prepare for an interview" })).toHaveAttribute("aria-selected", "true");
    await expect(tabs.getByRole("tab", { name: "Prepare for an interview" })).toBeFocused();
    await expect(page.getByRole("status").filter({ hasText: "The description of “Backend Developer” is filled in" })).toBeVisible();
    await expect(page.getByLabel(/^Job description/)).toHaveValue(/Contoso needs a backend developer\./);
    await expect(preview).toBeHidden();
    await expectNoA11yViolations(page);
    // The tabs answer the arrow keys.
    await page.keyboard.press("ArrowLeft");
    await expect(tabs.getByRole("tab", { name: "Look at jobs" })).toBeFocused();
    await expect(preview).toBeVisible();

    // From the listing to a tailored resume: the job is filled in on My jobs, with the resume still to upload.
    await first.getByRole("button", { name: "Tailor my resume to this job" }).click();
    await expect(page).toHaveURL(AT.jobsTailor);
    await expect(page.getByText("The job is filled in from the listing")).toBeVisible();
    await expect(page.getByLabel("Job title")).toHaveValue("Backend Developer");
    await expect(page.getByLabel("Job description")).toHaveValue(/Contoso needs a backend developer\./);
    await page.goto(PATH.findJobs);
    // Now on a free try (the preview started one), My jobs is offered, since that is where its jobs will be.
    await page.reload();
    await expect(nav.getByRole("link")).toHaveText(["Today", "Jobs", "Prepare"]); // (Sprint 04: the same three places; the free try has no Me)

    // The limit on a lesson is on the step, not on how it was reached: by Next, by its address, by the keyboard, or by Back.
    const gate = page.getByRole("region", { name: "Create an account to carry on" });
    const picture = page.getByRole("region", { name: "Picture for this step" });
    await page.goto(PATH.learnAt("dsa/dsa-binary-search?step=9"));
    await expect(gate).toBeVisible();
    await expect(picture).toHaveCount(0);
    await page.goto(PATH.learnAt("dsa"));
    await page.goBack();
    await expect(gate).toBeVisible();
    await expect(picture).toHaveCount(0);
    await page.goto(PATH.learnAt("dsa/dsa-binary-search?step=4"));
    await expect(picture).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await expect(gate).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await expect(gate).toBeVisible();
    await expect(picture).toHaveCount(0);
    // The quiz and the longer material, which come with the last step, are not on the page either.
    await expect(page.getByRole("heading", { name: "Check what you learned" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Go deeper" })).toHaveCount(0);
  });
});
