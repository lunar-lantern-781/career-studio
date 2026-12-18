import { expect } from "@playwright/test";
import { headers, standInOneStep, standInRealTailoring } from "./audit";
import { filled, toSearch } from "./nav";
import { listing, rec, standInJobSearch, test } from "./ux";
import { PATH } from "../routes";

// Journey 10 (Sprint 03, re-recorded): Today > Jobs > Search > open the listing page > "Tailor my resume" (one step) > the job page with the
// proposed changes > Create and preview. The listing page is the same page as a saved job's (Job | Resume | Note | People | Prep).
test("listing-tailor", async ({ page, request }) => {
  const r = rec(page, "listing-tailor");
  await standInJobSearch(page, [listing("l1"), listing("l2", { title: "Platform Engineer", company: "Fabrikam" })]);
  await standInOneStep(page);
  await standInRealTailoring(page, { alreadyProposed: true });
  await r.run(async () => {
    await page.goto(PATH.today);
    await toSearch(r, page);
    const link = page.getByRole("list", { name: "Jobs found" }).locator("a.row-main").first();
    await expect(link).toBeVisible();
    await page.waitForTimeout(1200);
    await r.screen("Find jobs results", link);
    await r.click(link, "open the listing");
    await page.waitForURL(/\/jobs\/search\/[^/]+$/, { timeout: 8000 }).catch(async () => { await link.click(); });
    const tailor = page.getByRole("button", { name: "Tailor my resume", exact: true });
    await expect(tailor).toBeVisible();
    await r.screen("Listing page", filled(page));
    await r.click(tailor, "Tailor my resume (one step)");
    await expect(page.getByRole("group", { name: "Proposed changes" })).toBeVisible({ timeout: 30_000 });
    r.firstValue();
    await r.screen("Job page with the proposed changes", filled(page));
    await r.click(filled(page), "Create and preview");
    await expect(page.getByRole("link", { name: /Tailored resume/ }).first()).toBeVisible({ timeout: 20_000 });
    // After Create the page scrolls to the made resume; the fold is measured as the page loads, from the top.
    await page.evaluate(() => window.scrollTo(0, 0));
    await r.screen("Job page, tailored resume made", filled(page));
  });
  const id = page.url().match(/jobs\/([0-9a-f-]{36})/)?.[1];
  if (id) await request.delete(`/api/v1/positions/${id}`, { headers });
});
