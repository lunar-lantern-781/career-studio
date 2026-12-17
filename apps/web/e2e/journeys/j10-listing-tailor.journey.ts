import { expect } from "@playwright/test";
import { headers, standInOneStep, standInRealTailoring } from "./audit";
import { listing, rec, standInJobSearch, test } from "./ux";

// Journey 10 (new, Sprint 03): Find jobs -> open the listing page -> "Tailor my resume" (one step) -> the job page with the proposed changes
// -> Create and preview. The same one-step call as journey 2, started from the listing page instead of the card.
test("listing-tailor", async ({ page, request }) => {
  const r = rec(page, "listing-tailor");
  await standInJobSearch(page, [listing("l1"), listing("l2", { title: "Platform Engineer", company: "Fabrikam" })]);
  await standInOneStep(page);
  await standInRealTailoring(page, { alreadyProposed: true }); // the one-step call already made the proposal
  await r.run(async () => {
    await page.goto("/home");
    await r.click(page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Find jobs", exact: true }), "nav Find jobs");
    const link = page.getByRole("list", { name: "Jobs found" }).locator("a.row-main").first();
    await expect(link).toBeVisible();
    await page.waitForTimeout(1200);
    await r.screen("Find jobs results", link);
    await r.click(link, "open the listing");
    await page.waitForURL(/\/find-jobs\/[^/]+$/, { timeout: 8000 }).catch(async () => { await link.click(); });
    const tailor = page.getByRole("button", { name: "Tailor my resume", exact: true });
    await expect(tailor).toBeVisible();
    await r.screen("Listing page", tailor);
    await r.click(tailor, "Tailor my resume (one step)");
    await expect(page.getByRole("group", { name: "Proposed changes" })).toBeVisible({ timeout: 30_000 });
    r.firstValue();
    await r.screen("Job page with the proposed changes", page.getByRole("region", { name: "Tailored resume" }).getByRole("button", { name: "Create and preview" }));
    await r.click(page.getByRole("region", { name: "Tailored resume" }).getByRole("button", { name: "Create and preview" }), "Create and preview");
    await expect(page.getByRole("link", { name: /Tailored resume/ }).first()).toBeVisible({ timeout: 20_000 });
    await r.screen("Job page, tailored resume made", page.getByRole("button", { name: /Download/ }));
  });
  const id = page.url().match(/jobs\/([0-9a-f-]{36})/)?.[1];
  if (id) await request.delete(`/api/v1/positions/${id}`, { headers });
});
