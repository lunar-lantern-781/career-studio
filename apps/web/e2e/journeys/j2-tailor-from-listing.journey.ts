import { expect } from "@playwright/test";
import { headers, standInOneStep, standInRealTailoring } from "./audit";
import { listing, rec, standInJobSearch, test } from "./ux";

// Journey 2 (re-recorded for Sprint 03, same name and id): an account holder opens Find jobs and taps "Tailor my resume" on a card.
// One step now: the click makes the job and the proposal and lands on the job's Tailor tab with the proposed changes (was a second form).
// First value = the proposed changes shown (as in the baseline). "Create and preview" is counted in the whole journey.
test("tailor-from-listing", async ({ page, request }) => {
  const r = rec(page, "tailor-from-listing");
  await standInJobSearch(page, [listing("t1"), listing("t2", { title: "Platform Engineer", company: "Fabrikam" })]);
  await standInOneStep(page);
  await standInRealTailoring(page, { alreadyProposed: true }); // the one-step call already made the proposal
  await r.run(async () => {
    await page.goto("/home");
    await r.screen("Home (signed in)", page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Find jobs", exact: true }));
    await r.click(page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Find jobs", exact: true }), "nav Find jobs");
    const first = page.getByRole("list", { name: "Jobs found" }).getByRole("listitem").first();
    await expect(first).toBeVisible();
    await page.waitForTimeout(1200);
    await r.screen("Find jobs results (listing card with its buttons)", first.getByRole("button", { name: /Tailor my resume/ }));
    await r.click(first.getByRole("button", { name: /Tailor my resume/ }), "Tailor my resume to this job (one step)");
    await expect(page).toHaveURL(/\/jobs\/[0-9a-f-]{36}#tailor$/, { timeout: 30_000 });
    await expect(page.getByRole("group", { name: "Proposed changes" })).toBeVisible({ timeout: 30_000 });
    r.firstValue();
    await r.screen("Tailoring review", page.getByRole("region", { name: "Tailored resume" }).getByRole("button", { name: "Create and preview" }));
    await r.click(page.getByRole("region", { name: "Tailored resume" }).getByRole("button", { name: "Create and preview" }), "Create and preview");
    await expect(page.getByRole("link", { name: /Tailored resume/ }).first()).toBeVisible({ timeout: 20_000 });
    await r.screen("Tailored resume made", page.getByRole("button", { name: /Download/ }));
  });
  const id = page.url().match(/jobs\/([0-9a-f-]{36})/)?.[1];
  if (id) await request.delete(`/api/v1/positions/${id}`, { headers });
});
