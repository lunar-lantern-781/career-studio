import { expect, test } from "./fixtures";
import { DESKTOP, PHONE, docx, expectFoldAndWords, expectNoA11yViolations, fieldCount, settled, wordsAboveFold } from "./helpers";
import { listing, standInJobSearch, standInResumeReader, standInTailoring } from "./journeys/ux";
import { PATH, barLink } from "./routes";

// Sprint 04b, story 4: the visitor's free try (no account), one screen at a time, on a phone and on a wide screen. Each screen shows its main
// action in the first screen and at most 120 words; a step asks for at most 7 fields and 3 clicks; sign-up is offered after the value.
test.use({ storageState: { cookies: [], origins: [] } });

const RESUME = { name: "Avery-Example.docx", mimeType: "application/octet-stream", buffer: docx(["Avery Example", "Lead Engineer, Northwind", "Mentored 5 engineers."]) };

for (const [name, size] of [["phone", PHONE], ["desktop", DESKTOP]] as const) {
  test.describe(`the free try on a ${name}`, () => {
    test.use({ viewport: size });

    test("every screen keeps its main action in the first screen, within the word budget", async ({ page }) => {
      test.slow();
      await standInJobSearch(page, [listing("g1"), listing("g2", { title: "Platform Engineer", company: "Fabrikam" })]);
      await standInTailoring(page);
      await standInResumeReader(page);
      let clicks = 0;
      const screens: string[] = [];
      const note = async (what: string) => { await settled(page); screens.push(`${what}: ${await wordsAboveFold(page)} words, ${await fieldCount(page)} fields`); };

      await page.goto(PATH.today);
      await barLink(page, "jobs").first().click();
      clicks++;
      await expect(page.getByLabel("Job title or skill")).toBeVisible();
      await note("Find jobs (preview)");
      await expectFoldAndWords(page, "Find jobs (preview)", page.getByRole("button", { name: "Show me jobs" }));
      // Value first: nothing in the first screen asks for an account before any job has been shown.
      expect(await page.locator("main .btn-primary:visible").allTextContents(), "the one filled button asks for the search, not for an account").toEqual(["Show me jobs"]);
      await expectNoA11yViolations(page);
      await page.getByLabel("Job title or skill").fill("Backend Engineer");
      await page.getByRole("button", { name: "Show me jobs" }).click();
      clicks++;
      const found = page.getByRole("list", { name: "Jobs found" });
      await expect(found.getByRole("listitem").first()).toBeVisible();
      await note("Jobs found");
      await expectFoldAndWords(page, "Jobs found", found.getByRole("listitem").first());
      // ...and once they are shown, an account is offered (not before).
      await expect(page.getByRole("link", { name: "Create an account" }).first()).toBeVisible();
      await expectNoA11yViolations(page);

      const job = found.getByRole("listitem").first();
      await job.locator(".landing-job-open").click();
      clicks++;
      const tailor = job.getByRole("button", { name: "Tailor my resume to this job" });
      await expect(tailor).toBeVisible();
      await note("Listing opened");
      await expectFoldAndWords(page, "Listing opened", tailor);
      await expectNoA11yViolations(page);

      await tailor.click();
      clicks++;
      await expect(page.getByLabel("Job title")).toHaveValue("Senior Backend Engineer");
      await expect(page.getByLabel("Your resume")).toBeVisible();
      await note("Tailor form (pre-filled)");
      await expectFoldAndWords(page, "Tailor form (pre-filled)", page.getByLabel("Your resume"));
      expect(await fieldCount(page), "fields in the tailor step").toBeLessThanOrEqual(7);
      await expectNoA11yViolations(page);

      await page.getByLabel("Your resume").setInputFiles(RESUME);
      clicks++;
      await expectFoldAndWords(page, "Tailor form with the resume chosen", page.getByRole("button", { name: "Tailor my resume" }));
      await page.getByRole("button", { name: "Tailor my resume" }).click();
      clicks++;
      const made = page.getByRole("region", { name: "Tailored resume" });
      await expect(made).toBeVisible({ timeout: 30_000 });
      await note("Tailoring review");
      await expectFoldAndWords(page, "Tailoring review", made.getByRole("button", { name: "Create and preview" }));
      // The sticky bar is solid: nothing of the cards behind it shows through (Sprint 04b, last UX round, B3).
      const sticky = page.locator(".apply-bar.sticky").first();
      if ((await sticky.count()) > 0) {
        const look = await sticky.evaluate((e) => ({ bg: getComputedStyle(e).backgroundColor, blur: getComputedStyle(e).backdropFilter }));
        expect(look.bg, "the apply bar's background").toMatch(/^rgb\(/);
        expect(look.blur).toBe("none");
      }
      await expectNoA11yViolations(page);

      await made.getByRole("button", { name: "Create and preview" }).click();
      clicks++;
      await expect(made.getByRole("button", { name: /Download/ }).first()).toBeVisible();
      await note("Tailored resume made");
      await expectFoldAndWords(page, "Tailored resume made", made.getByRole("button", { name: /Download/ }));
      await expectNoA11yViolations(page);
      test.info().annotations.push({ type: "measures", description: `${name}: ${clicks} clicks; ${screens.join("; ")}` });
    });
  });
}

test.describe("a failed AI call in the free try", () => {
  test.use({ viewport: PHONE });

  test("keeps what was typed and says what went wrong", async ({ page }) => {
    test.slow();
    await standInJobSearch(page, [listing("g1")]);
    // Reading the uploaded resume is an AI call; here it fails.
    await page.route("**/api/v1/positions/*/base-resume", (route) =>
      route.request().method() === "POST" ? route.fulfill({ status: 502, json: { code: "ai_unavailable", message: "The AI reader could not be reached. Try again in a moment." } }) : route.fallback(),
    );
    await page.goto(PATH.findJobs);
    await page.getByLabel("Job title or skill").fill("Backend Engineer");
    await page.getByRole("button", { name: "Show me jobs" }).click();
    const job = page.getByRole("list", { name: "Jobs found" }).getByRole("listitem").first();
    await job.locator(".landing-job-open").click();
    await job.getByRole("button", { name: "Tailor my resume to this job" }).click();
    await expect(page.getByLabel("Job title")).toHaveValue("Senior Backend Engineer");
    // The person changes what the listing filled in, then tailors.
    await page.getByLabel(/^Company/).fill("Contoso Mutual (typed)");
    await page.getByLabel("Your resume").setInputFiles(RESUME);
    await page.getByRole("button", { name: "Tailor my resume" }).click();
    await expect(page.getByRole("alert").first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByLabel("Job title")).toHaveValue("Senior Backend Engineer");
    await expect(page.getByLabel(/^Company/)).toHaveValue("Contoso Mutual (typed)");
    await expect(page.getByLabel("Job description")).not.toHaveValue("");
    await expectNoA11yViolations(page);
  });
});

test("a visitor who presses Jobs before the server has said who is there lands on the preview, not on sign-in", async ({ page }) => {
  await page.route("**/api/v1/auth/session", async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  await page.goto(PATH.today);
  await barLink(page, "jobs").first().click(); // the session answer is still on its way
  await expect(page.getByLabel("Job title or skill")).toBeVisible({ timeout: 15_000 });
  await expect(page).toHaveURL(/\/jobs\/search$/);
  await expect(page).not.toHaveURL(/signin/);
});
