import { expect } from "@playwright/test";
import { docx } from "../../../apps/web/e2e/helpers";
import { listing, rec, standInJobSearch, standInResumeReader, standInTailoring, test } from "./ux";

// Journey 1: a new visitor with no account looks at jobs for a role, starts the free try and gets a tailored resume.
test.use({ storageState: { cookies: [], origins: [] } });

test("new-visitor", async ({ page }) => {
  const r = rec(page, "new-visitor");
  await standInJobSearch(page, [listing("g1"), listing("g2", { title: "Platform Engineer", company: "Fabrikam" })]);
  await standInTailoring(page);
  await standInResumeReader(page);
  await r.run(async () => {
    await page.goto("/");
    await r.screen("Start page", page.getByRole("button", { name: "Tailor a resume" }));
    await r.click(page.getByRole("navigation").getByRole("link", { name: "Find jobs", exact: true }).first(), "nav Find jobs");
    await r.screen("Find jobs (preview)", page.getByLabel("Job title or skill"), page.getByRole("button", { name: "Show me jobs" }));
    await r.type(page.getByLabel("Job title or skill"), "Backend Engineer", "job title or skill");
    await r.click(page.getByRole("button", { name: "Show me jobs" }), "Show me jobs");
    await expect(page.getByRole("list", { name: "Jobs found" }).getByRole("listitem").first()).toBeVisible();
    await r.screen("Jobs found (preview)", page.getByRole("list", { name: "Jobs found" }).getByRole("listitem").first());
    const job = page.getByRole("list", { name: "Jobs found" }).getByRole("listitem").first();
    await r.click(job.locator(".landing-job-open"), "Open the first listing");
    await expect(job.getByRole("button", { name: "Tailor my resume to this job" })).toBeVisible();
    await r.screen("Listing opened (preview)", job.getByRole("button", { name: "Tailor my resume to this job" }));
    await r.click(job.getByRole("button", { name: "Tailor my resume to this job" }), "Tailor my resume to this job (starts the free try)");
    await expect(page.getByLabel("Job title")).toHaveValue("Senior Backend Engineer");
    await r.screen("Tailor form (pre-filled)", page.getByLabel("Your resume"), page.getByRole("button", { name: "Tailor my resume" }));
    await r.upload(page.getByLabel("Your resume"), { name: "Avery-Example.docx", mimeType: "application/octet-stream", buffer: docx(["Avery Example", "Lead Engineer, Northwind", "Mentored 5 engineers."]) }, "resume file");
    await r.screen("Tailor form with the resume chosen", page.getByRole("button", { name: "Tailor my resume" }));
    await r.click(page.getByRole("button", { name: "Tailor my resume" }), "Tailor my resume");
    await expect(page.getByRole("region", { name: "Tailored resume" })).toBeVisible({ timeout: 30_000 });
    await r.screen("Tailoring review", page.getByRole("region", { name: "Tailored resume" }).getByRole("button", { name: "Create and preview" }));
    const reviewMs = Date.now();
    await r.click(page.getByRole("region", { name: "Tailored resume" }).getByRole("button", { name: "Create and preview" }), "Create and preview");
    await expect(page.getByRole("region", { name: "Tailored resume" }).getByRole("button", { name: /Download/ }).first()).toBeVisible();
    r.firstValue();
    await r.screen("Tailored resume made", page.getByRole("region", { name: "Tailored resume" }).getByRole("button", { name: /Download/ }));
    void reviewMs;
  });
});
