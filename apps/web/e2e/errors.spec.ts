import path from "node:path";
import { expect, test, type Page } from "./fixtures";
import { createResume, expectNoA11yViolations, unique } from "./helpers";
import { PATH } from "./routes";

// Errors that say what went wrong and how to fix it (Sprint 05, story 7): the silent failures now speak, and a form that did not save
// lists what to fix as links. Nothing depends on the clock; every failure is made by answering a request, never by waiting.
const SHOTS = path.resolve(__dirname, "../../../.squadwright/sprints/sprint-05/shots/errors");
const DESCRIPTION = "Senior Backend Engineer for a banking client.\nRequirements: C#, ASP.NET Core and SQL Server.\nNice to have: Kubernetes, Terraform.";
const problem = (status: number, code: string, detail: string, more: object = {}) => ({
  status,
  contentType: "application/problem+json",
  body: JSON.stringify({ status, code, detail, ...more }),
});

/** The first button that sends the new job form (a phone has one main button, a wide screen has "Save only" as well). */
const saveJob = (page: Page) => page.locator('form button[type="submit"]:visible').first();

const VIEWS = [
  { name: "desktop", size: { width: 1360, height: 900 } },
  { name: "phone", size: { width: 390, height: 844 } },
] as const;

test.describe("Failures that used to be silent", () => {
  test("People says what did not load, keeps the contacts, and tries again on request", async ({ page }) => {
    let answering = false;
    await page.route("**/api/v1/network", (route) => (answering ? route.continue() : route.abort()));
    await page.route("**/api/v1/positions", (route) => (answering ? route.continue() : route.abort()));
    await page.goto(PATH.people);
    const notice = page.getByTestId("network-partial");
    await expect(notice).toContainText("The totals and your jobs could not be loaded.");
    await expect(notice).toContainText("Your contacts are safe");
    await expect(page.getByRole("tab", { name: /Contacts/ })).toBeVisible(); // the page stands
    await expectNoA11yViolations(page);

    answering = true;
    await notice.getByRole("button", { name: "Try again" }).click();
    await expect(notice).toHaveCount(0);
  });

  test("a job saved without the positions typed on its form says so on the job", async ({ page }) => {
    await page.route("**/api/v1/positions/*/experiences", (route) => route.fulfill(problem(500, "server_error", "Something went wrong.")));
    await page.goto(PATH.jobsTailor);
    await page.getByLabel("Job title", { exact: true }).first().fill(unique("Job whose experience is not kept"));
    await page.getByLabel("Job description").fill(DESCRIPTION);
    await page.locator("summary", { hasText: "Options" }).click();
    await page.getByRole("button", { name: "Add an experience" }).click();
    const form = page.getByRole("group", { name: "New experience" });
    await form.getByLabel("Job title").fill("Consultant");
    await form.getByLabel("Employer").fill("Tailspin");
    await form.getByLabel("Started (year and month)").fill("2021-01");
    await form.getByLabel("Left (year and month)").fill("2021-12");
    await form.getByRole("button", { name: "Add to this job" }).click();
    await page.getByRole("button", { name: "Save only" }).click();

    await expect(page).toHaveURL(/\/jobs\/[0-9a-f-]+\?experience=failed$/);
    const notice = page.getByTestId("experience-failed");
    await expect(notice).toContainText("This job is saved, but the positions you added were not.");
    await expect(notice).toContainText("Add them again in the set-up above. Nothing else was lost.");
    await expect(page.getByTestId("tailor-setup")).toHaveAttribute("open", "");
    await expectNoA11yViolations(page);
  });

  test("a session that ended says so on Sign in, and still returns only to a page of this app", async ({ page, request }) => {
    const real = (await (await request.get("/api/v1/auth/session")).json()) as object;
    let ended = false;
    // The positions list answers 401 (the session ended); from then on the session says nobody is signed in.
    // The 401 comes after the page has been told someone is signed in: that is what makes it "signed out" and not just "not signed in".
    const told = page.waitForResponse((r) => new URL(r.url()).pathname.endsWith("/auth/session"));
    await page.route("**/api/v1/positions", async (route) => {
      if (ended) return route.continue();
      await told;
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      ended = true;
      return route.fulfill(problem(401, "unauthorized", "Sign in to continue."));
    });
    // Only the sign-in page is told nobody is signed in, so that it is the 401 (and not the session check) that sends the person there.
    await page.route("**/api/v1/auth/session", (route) =>
      ended && /\/signin/.test(route.request().frame()?.url() ?? "") ? route.fulfill({ json: { ...real, signedIn: false, email: null } }) : route.continue(),
    );
    await page.goto(PATH.jobsHistory);
    await expect(page).toHaveURL(/\/signin\?next=%2Fjobs%23history&ended=1$/);
    const notice = page.getByTestId("auth-ended");
    await expect(notice).toContainText("You were signed out.");
    await expect(notice).toContainText("Sign in again to carry on where you were. Anything you typed and had not saved may need typing again.");
    await expect(notice).not.toContainText(/account|password|email/i);
    await expectNoA11yViolations(page);

    // The first sign-in failure replaces it with the failure itself, so there is one message at a time.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => window.scrollTo(0, 0));
    const button = (await page.locator("#main .auth-card .btn-primary").boundingBox())!;
    const bar = (await page.locator(".sidebar").boundingBox())!;
    expect(button.y + button.height, "the main button ends above the bar while the notice shows").toBeLessThanOrEqual(bar.y);
  });
});

test.describe("The notice at the top of a form", () => {
  for (const mode of ["light", "dark"] as const)
    for (const view of VIEWS) {
      test(`new job form, ${mode}, ${view.name}: lists what to fix, takes focus, links to each box, and passes axe`, async ({ page }) => {
        await page.setViewportSize(view.size);
        await page.emulateMedia({ colorScheme: mode });
        await page.goto(PATH.jobsTailor);
        await saveJob(page).click();

        const notice = page.getByTestId("job-form-errors");
        // One reading: focus moves into a labelled group (not an alert), so a screen reader says the title once.
        await expect(notice).toHaveAttribute("role", "group");
        await expect(notice).toHaveAccessibleName(/This job is not saved yet/);
        await expect(notice).toBeFocused();
        await expect(notice).toContainText("This job is not saved yet. 2 things to fix:");
        const lines = notice.getByRole("listitem");
        await expect(lines).toHaveText(["Job title: Enter the job title.", /^Job description: Paste the job description: at least 50 characters, about three sentences\. It has 0 now\.$/]);
        await expectNoA11yViolations(page);
        await page.screenshot({ path: path.join(SHOTS, `new-job-${mode}-${view.name}.png`) });

        await notice.getByRole("link", { name: "Job description" }).click();
        await expect(page.getByLabel("Job description")).toBeFocused();
        await notice.getByRole("link", { name: "Job title" }).click();
        await expect(page.getByLabel("Job title", { exact: true }).first()).toBeFocused();
        // Putting a box right takes its line away and keeps the count true.
        await page.getByLabel("Job title", { exact: true }).first().fill("Backend engineer");
        await saveJob(page).click();
        await expect(notice).toContainText("1 thing to fix:");
      });
    }

  test("a link opens the closed Options when its box is inside", async ({ page }) => {
    await page.goto(PATH.jobsTailor);
    await page.getByLabel("Job title", { exact: true }).first().fill("Backend engineer");
    await page.getByLabel("Job description").fill(DESCRIPTION);
    await page.locator("summary", { hasText: "Options" }).click();
    await page.getByLabel(/Keywords/).fill(Array.from({ length: 26 }, (_, i) => `skill${i}`).join(", "));
    await page.locator("summary", { hasText: "Options" }).click(); // closed again, with the problem inside
    await saveJob(page).click();
    const notice = page.getByTestId("job-form-errors");
    await expect(notice).toContainText("Keywords: Give at most 25 keywords.");
    await page.locator("summary", { hasText: "Options" }).click(); // closed once more by hand
    await expect(page.getByLabel(/Keywords/)).toBeHidden();
    await notice.getByRole("link", { name: "Keywords" }).click();
    await expect(page.getByLabel(/Keywords/)).toBeFocused();
  });

  test("a server refusal with no wording of its own still names the field, and never shows an internal name", async ({ page }) => {
    await page.route("**/api/v1/positions", (route) =>
      route.request().method() === "POST"
        ? route.fulfill(problem(422, "validation_failed", "One or more values are invalid.", { errors: { description: ["The description is too short."], clientKey: ["A key of 8 to 64 letters is needed."] } }))
        : route.continue(),
    );
    await page.goto(PATH.jobsTailor);
    await page.getByLabel("Job title", { exact: true }).first().fill("Backend engineer");
    await page.getByLabel("Job description").fill(DESCRIPTION);
    await saveJob(page).click();
    const notice = page.getByTestId("job-form-errors");
    await expect(notice).toContainText("Job description: The description is too short.");
    await expect(page.locator("main")).not.toContainText(/clientKey|One or more values/);
  });
});

test.describe("The other forms with several boxes use the same notice", () => {
  for (const mode of ["light", "dark"] as const)
    for (const view of VIEWS) {
      test(`profile job form, ${mode}, ${view.name}: the notice is at the top, takes focus, and Save stays reachable`, async ({ page }) => {
        await page.setViewportSize(view.size);
        await page.emulateMedia({ colorScheme: mode });
        await page.goto(PATH.profile);
        await page.getByRole("tab", { name: "Experience" }).click();
        await page.getByTestId("add-experience").click();
        const save = page.getByTestId("experience-save");
        await save.click();
        const notice = page.getByTestId("experience-form-errors");
        await expect(notice).toBeFocused();
        await expect(notice).toHaveAttribute("role", "group");
        await expect(notice).toContainText("This job is not saved yet. 2 things to fix:");
        await expect(notice.getByRole("listitem")).toHaveText([/^Employer: /, /^Job title: /]);
        await expectNoA11yViolations(page);
        await page.screenshot({ path: path.join(SHOTS, `profile-job-${mode}-${view.name}.png`) });
        // Save can still be pressed (the notice does not push it out of reach) and the first line leads to its box.
        await save.scrollIntoViewIfNeeded();
        await expect(save).toBeVisible();
        await notice.getByRole("link", { name: "Employer" }).click();
        await expect(page.getByTestId("experience-form").getByLabel("Employer")).toBeFocused();
      });
    }

  test("Add someone lists what to fix and is read once (a group that takes focus, not an alert)", async ({ page }) => {
    await page.goto(PATH.people);
    await page.getByRole("button", { name: "Add someone" }).click();
    const add = page.getByRole("region", { name: "Add someone" });
    await add.getByLabel("Email").fill("not an address");
    await add.getByRole("button", { name: "Add" }).click();
    const notice = add.getByTestId("contact-form-errors");
    await expect(notice).toBeFocused();
    await expect(notice.getByRole("listitem")).toHaveText(["Name: Give the person's name.", "Email: Enter an email address like name@example.com."]);
    await expectNoA11yViolations(page);
    await page.screenshot({ path: path.join(SHOTS, "add-someone-desktop.png") });
  });
});

test.describe("The resume editor says which part did not save", () => {
  test("a refused save names the field, in the bar and in the notice, and the link goes to it", async ({ page, request }) => {
    const id = await createResume(request, unique("Resume the server refuses"));
    await page.route(`**/api/v1/resumes/${id}`, (route) =>
      route.request().method() === "PUT"
        ? route.fulfill(
            problem(422, "validation_failed", "One or more values are invalid.", {
              errors: {},
              issues: [{ code: "contact.name_required", severity: "error", message: "Add your name before exporting.", field: "fullName" }],
            }),
          )
        : route.continue(),
    );
    await page.goto(PATH.resumeEdit(id));
    await page.getByLabel("Email").fill("avery@example.test");
    const bar = page.locator(".save-status");
    await expect(bar).toContainText("Not saved. Full name: Add your name before exporting.");
    await expect(bar).not.toContainText("One or more values");
    const notice = page.getByTestId("resume-form-errors");
    await expect(notice).toContainText("This resume is not saved yet. 1 thing to fix:");
    await notice.getByRole("link", { name: "Full name" }).click();
    await expect(page.getByLabel("Full name")).toBeFocused();
    await expectNoA11yViolations(page);
    await page.screenshot({ path: path.join(SHOTS, "editor-desktop.png") });
  });
});

/** Where a screenshot of an error state is kept for review. */
export async function shot(page: Page, name: string) {
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
}
