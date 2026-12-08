import { expect, test } from "@playwright/test";
import { expectNoA11yViolations, unique } from "./helpers";

// Trying the app without an account: one job, one tailored resume, then an account is asked for.
test.use({ storageState: { cookies: [], origins: [] } });

const headers = { "X-CareerStudio-Client": "web" };
const DESCRIPTION =
  "We are looking for a Senior Backend Engineer to build REST APIs with C# and ASP.NET Core, work with SQL Server and Docker, and mentor engineers on a payments team.";

test.describe("A free try without an account", () => {
  test("starts from the start page, asks for a resume to upload, and keeps account pages for accounts", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/home$/);
    await expect(page.getByRole("heading", { level: 1, name: "A resume written for each job" })).toBeVisible();
    // The introduction says everything an account gives, not only resumes; and offers no way out to someone who is not in.
    await expect(page.getByRole("region", { name: "Everything for the job hunt, in one place" }).getByRole("listitem")).toHaveCount(6);
    await expect(page.getByRole("region", { name: "Everything for the job hunt, in one place" })).toContainText("Interview preparation");
    await expect(page.getByRole("button", { name: "Sign out" })).toHaveCount(0);
    if (process.env.LOOK_SHOTS) await page.screenshot({ path: `${process.env.LOOK_SHOTS}/landing.png`, fullPage: true });
    await expect(page.getByText("Your first tailored resume is free and needs no account.")).toBeVisible();
    await expectNoA11yViolations(page);

    await page.getByRole("button", { name: "Tailor a resume" }).click();
    await expect(page).toHaveURL(/\/jobs#tailor$/);
    await expect(page.getByRole("heading", { level: 2, name: "Tailor a resume to a job" })).toBeVisible();

    // There is no base resume to choose: the resume is uploaded, and asked for by name.
    await expect(page.getByText("My base resume")).toBeHidden();
    await expect(page.getByLabel("Your resume")).toBeVisible();
    await expect(page.getByText("This first one is free and needs no account.")).toBeVisible();
    await expectNoA11yViolations(page);
    await page.getByLabel("Job title").fill("Senior Backend Engineer");
    await page.getByLabel("Job description").fill(DESCRIPTION);
    await page.getByRole("button", { name: "Tailor my resume" }).click();
    await expect(page.getByText("Choose your resume file.")).toBeVisible();

    // The profile, the library and settings belong to an account.
    await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Resumes" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Create an account to use this page" })).toBeVisible();
    // Profile and Settings are not offered to someone who is not signed in; going to the profile's address says why.
    await expect(page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Profile" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Settings" })).toHaveCount(0);
    await page.goto("/profile");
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

  test("after its one job, the next asks for an account, and the job stays to be opened", async ({ page }) => {
    await page.goto("/home");
    await page.getByRole("button", { name: "Tailor a resume" }).click();
    await expect(page).toHaveURL(/\/jobs#tailor$/);
    const title = unique("Free try job");
    expect((await page.request.post("/api/v1/positions", { headers, data: { title, description: DESCRIPTION } })).status()).toBe(201);

    // A second job is refused by the server, whatever the page shows.
    const second = await page.request.post("/api/v1/positions", { headers, data: { title: "Another", description: DESCRIPTION } });
    expect(second.status()).toBe(403);
    expect(((await second.json()) as { code: string }).code).toBe("account_required");

    await page.goto("/jobs");
    await expect(page.getByText("You have made your free resume")).toBeVisible();
    await expect(page.getByLabel("Job title")).toBeHidden();
    await expectNoA11yViolations(page);
    await page.getByRole("button", { name: "Open my resume" }).click();
    const row = page.getByRole("listitem").filter({ hasText: title });
    await expect(row).toBeVisible();
    await expect(row.getByRole("button", { name: /Delete/ })).toHaveCount(0);

    await page.goto("/home");
    await expect(page.getByText("You have made your free resume")).toBeVisible();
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
    await page.goto("/home");
    await page.getByRole("button", { name: "Tailor a resume" }).click();

    await expect(page.getByRole("alert").filter({ hasText: "The free try is not available" })).toContainText("The free try has already been used.");
    await expect(page).toHaveURL(/\/home$/);
    await expect(page.getByRole("link", { name: "Create an account" })).toBeVisible();
    await expectNoA11yViolations(page);
  });

  test("a visitor can use the app before signing up: lessons open at once, and real jobs are previewed", async ({ page }) => {
    const sent: string[] = [];
    await page.route("**/api/v1/job-search/preview**", (route) => {
      sent.push(new URL(route.request().url()).search);
      return route.fulfill({
        json: {
          configured: true, total: 14, fromKept: false,
          items: [
            { title: "Senior Project Manager", company: "Fabrikam", location: "Austin, TX", remote: false, postedAt: new Date().toISOString(), source: "LinkedIn", applyUrl: "https://jobs.example/2", employmentType: "FULLTIME", salary: "$110,000 a year" },
            { title: "Delivery Manager", company: "Tailspin", location: null, remote: true, postedAt: null, source: null, applyUrl: null, employmentType: null, salary: null },
          ],
        },
      });
    });
    await page.goto("/home");
    const tryIt = page.getByRole("region", { name: "Try it now, no account needed" });
    // Until something is typed there are no results; interview preparation is offered from the start, since a pasted job description is enough for it.
    await expect(tryIt.getByRole("region").getByRole("heading")).toHaveText(["Prepare for an interview"]);

    // What they do finds lessons straight away, with nothing sent anywhere.
    await tryIt.getByLabel("Your role, a skill, or a topic").fill("Project manager");
    const lessons = tryIt.getByRole("list", { name: "Lessons and courses" }).getByRole("listitem");
    await expect(lessons.first()).toContainText("Project management");
    await expect(lessons.first().getByRole("link")).toHaveAttribute("href", "/learn/project-management");
    await expect(lessons.nth(1).getByRole("link")).toHaveAttribute("href", /^\/learn\/project-management\/pm-/);
    expect(sent).toEqual([]);
    await expectNoA11yViolations(page);

    // A look at real jobs, on request: a few listings, how many there were, and what an account adds.
    await tryIt.getByLabel(/^Where/).fill("Texas");
    await tryIt.getByRole("button", { name: "Show me jobs" }).click();
    const jobs = tryIt.getByRole("list", { name: "Jobs found" }).getByRole("listitem");
    await expect(jobs).toHaveCount(2);
    await expect(jobs.first()).toContainText("Senior Project Manager");
    await expect(jobs.first()).toContainText("Fabrikam · Austin, TX");
    await expect(jobs.nth(1)).toContainText("Tailspin · Remote");
    await expect(tryIt.getByText("Showing 2 of 14 posted in the past week for “Project manager”.")).toBeVisible();
    await expect(tryIt.getByText(/See all 14, ordered by how well each fits your skills/)).toBeVisible();
    expect(sent).toEqual(["?keywords=Project+manager&location=Texas"]);
    if (process.env.LOOK_SHOTS) await page.screenshot({ path: `${process.env.LOOK_SHOTS}/landing-try.png`, fullPage: true });
    await expectNoA11yViolations(page);

    // A lesson opens and can be stepped through, without being sent to sign in.
    await lessons.nth(1).getByRole("link").click();
    await expect(page).toHaveURL(/\/learn\/project-management\/pm-[a-z-]+$/);
    await expect(page.getByRole("region", { name: "Picture for this step" })).toBeVisible();
    await page.getByRole("button", { name: /^Next: / }).click();
    await expect(page).toHaveURL(/\?step=2$/);
    // The first four steps are a visitor's to read; the fifth asks for an account, and says how much they have read.
    await page.getByRole("button", { name: /^Next: / }).click();
    await page.getByRole("button", { name: /^Next: / }).click();
    await expect(page).toHaveURL(/\?step=4$/);
    await expect(page.getByRole("region", { name: "Picture for this step" })).toBeVisible();
    await page.getByRole("button", { name: /^Next: / }).click();
    const gate = page.getByRole("region", { name: "Create an account to carry on" });
    await expect(gate).toContainText(/You have read the first 4 of this lesson's \d+ steps/);
    await expect(page.getByRole("region", { name: "Picture for this step" })).toHaveCount(0);
    await expect(gate.getByRole("link", { name: "Create an account" })).toHaveAttribute("href", "/signup");
    await expectNoA11yViolations(page);
    // Going straight to a later step by its address shows the same thing, not the step.
    await page.goto(page.url().replace(/\?step=\d+$/, "?step=7"));
    await expect(gate).toBeVisible();
    await gate.getByRole("button", { name: "Back to step 4" }).click();
    await expect(page.getByRole("region", { name: "Picture for this step" })).toBeVisible();
    await page.goto("/learn");
    await expect(page.getByRole("heading", { level: 1, name: "Learn" })).toBeVisible();
    await expect(page.getByRole("list", { name: "Courses", exact: true }).getByRole("heading")).toHaveCount(6);
    await page.waitForTimeout(500);
    await expect(page).toHaveURL(/\/learn$/); // still here: not bounced to sign in
    // The parts that are an account's own still ask for one.
    await page.goto("/learn/studio");
    await expect(page.getByRole("heading", { level: 1, name: "Create an account to use this page" })).toBeVisible();

    // A start on interview preparation: from the topic typed, or from a job description if they have one.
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
    await page.goto("/home");
    await tryIt.getByLabel("Your role, a skill, or a topic").fill("Project manager");
    const prep = tryIt.getByRole("region", { name: "Prepare for an interview" });
    await expect(prep.getByText(/prepared from the role, skill or topic you typed above \(“Project manager”\)/)).toBeVisible();
    await prep.getByLabel(/^Job description/).fill("Senior Project Manager for a banking client. You will plan releases and manage risk.");
    await prep.getByRole("button", { name: "Prepare me" }).click();
    await expect(prep.getByText("You will plan and run delivery for a banking client.")).toBeVisible();
    await expect(prep.getByRole("list", { name: "Topics to prepare" }).getByRole("listitem").first()).toContainText("Risk management");
    await expect(prep.getByRole("list", { name: "Likely questions" })).toContainText("How do you handle a slipping critical task?");
    await expect(prep.getByText(/With a free account you get the whole preparation, set against your own skills/)).toBeVisible();
    expect(asked).toEqual({ description: "Senior Project Manager for a banking client. You will plan releases and manage risk.", topic: "Project manager" });
    if (process.env.LOOK_SHOTS) await prep.screenshot({ path: `${process.env.LOOK_SHOTS}/landing-prep.png` });
    await expectNoA11yViolations(page);
    // Past what a free try has, the server says so and the page passes it on.
    await page.unroute("**/api/v1/interview-prep/preview");
    await page.route("**/api/v1/interview-prep/preview", (route) =>
      route.fulfill({ status: 429, contentType: "application/problem+json", json: { status: 429, code: "preview_limit_reached", title: "Too many", detail: "That is all the interview preparation a free try has. Create an account for more: it is free, and prepares you against your own profile." } }),
    );
    await prep.getByRole("button", { name: "Prepare me" }).click();
    await expect(prep.getByRole("alert")).toContainText("That is all the interview preparation a free try has.");

    // Something nothing teaches yet says so, and points at what there is.
    await page.goto("/home");
    await tryIt.getByLabel("Your role, a skill, or a topic").fill("Underwater welding");
    await expect(tryIt.getByText("Nothing here teaches that yet.")).toBeVisible();
    await expect(tryIt.getByRole("link", { name: "See every course" })).toHaveAttribute("href", "/learn");
  });

  test("nothing that belongs to an account can be reached without one, whichever way a visitor arrives", async ({ page }) => {
    // Every page of an account sends a visitor to sign in, when opened by its address...
    for (const path of ["/resumes", "/profile", "/jobs", "/find-jobs", "/settings", "/learn/studio"]) {
      await page.goto(path);
      await expect(page, path).toHaveURL(/\/signin/);
    }
    // ...and the server refuses the data behind them, whatever the page does.
    for (const api of ["/api/v1/resumes?page=1", "/api/v1/profile", "/api/v1/positions", "/api/v1/learning/lessons", "/api/v1/learning/progress", "/api/v1/job-search?keywords=developer", "/api/v1/job-search/preview?keywords=developer"]) {
      expect((await page.request.get(api, { headers })).status(), api).toBe(401);
    }
    expect((await page.request.post("/api/v1/interview-prep/preview", { headers, data: { topic: "developer" } })).status()).toBe(401);

    // The limit on a lesson is on the step, not on how it was reached: by Next, by its address, by the keyboard, or by Back.
    const gate = page.getByRole("region", { name: "Create an account to carry on" });
    const picture = page.getByRole("region", { name: "Picture for this step" });
    await page.goto("/learn/dsa/dsa-binary-search?step=9");
    await expect(gate).toBeVisible();
    await expect(picture).toHaveCount(0);
    await page.goto("/learn/dsa");
    await page.goBack();
    await expect(gate).toBeVisible();
    await expect(picture).toHaveCount(0);
    await page.goto("/learn/dsa/dsa-binary-search?step=4");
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
