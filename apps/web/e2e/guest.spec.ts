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
    await page.getByRole("button", { name: "Tailor and download" }).click();
    await expect(page.getByText("Choose your resume file.")).toBeVisible();

    // The profile, the library and settings belong to an account.
    for (const place of ["Profile", "Resumes"]) {
      await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: place }).click();
      await expect(page.getByRole("heading", { level: 1, name: "Create an account to use this page" })).toBeVisible();
    }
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
});
