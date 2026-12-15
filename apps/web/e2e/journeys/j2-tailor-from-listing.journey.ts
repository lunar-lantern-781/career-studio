import { expect } from "@playwright/test";
import { listing, rec, standInJobSearch, standInTailoring, test } from "./ux";

// Journey 2: an account holder opens Find jobs, opens a listing, taps "Tailor my resume to this job" and reaches the review.
test("tailor-from-listing", async ({ page, request }) => {
  const r = rec(page, "tailor-from-listing");
  await standInJobSearch(page, [listing("t1"), listing("t2", { title: "Platform Engineer", company: "Fabrikam" })]);
  await standInTailoring(page);
  await r.run(async () => {
    await page.goto("/home");
    await r.screen("Home (signed in)", page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Find jobs", exact: true }));
    await r.click(page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Find jobs", exact: true }), "nav Find jobs");
    const first = page.getByRole("list", { name: "Jobs found" }).getByRole("listitem").first();
    await expect(first).toBeVisible();
    // The listing card already carries "Tailor my resume": reading the description first is optional (one more click) and not counted.
    await r.screen("Find jobs results (listing card with its buttons)", first.getByRole("button", { name: /Tailor my resume/ }));
    await r.click(first.getByRole("button", { name: /Tailor my resume/ }), "Tailor my resume to this job");
    await expect(page.getByLabel("Job title")).toHaveValue("Senior Backend Engineer");
    await r.screen("Tailor form (pre-filled from a listing, account)", page.getByRole("button", { name: "Tailor my resume" }));
    await r.click(page.getByRole("button", { name: "Tailor my resume" }), "Tailor my resume");
    await expect(page.getByRole("region", { name: "Tailored resume" })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("group", { name: "Proposed changes" })).toBeVisible();
    r.firstValue();
    await r.screen("Tailoring review", page.getByRole("region", { name: "Tailored resume" }).getByRole("button", { name: "Create and preview" }));
  });
  const id = page.url().match(/jobs\/([0-9a-f-]{36})/)?.[1];
  if (id) await request.delete(`/api/v1/positions/${id}`, { headers: { "X-CareerStudio-Client": "web" } });
});
