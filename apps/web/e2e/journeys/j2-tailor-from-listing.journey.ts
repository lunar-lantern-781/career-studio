import { expect } from "@playwright/test";
import { headers, standInOneStep, standInRealTailoring } from "./audit";
import { filled, toSearch } from "./nav";
import { listing, rec, standInJobSearch, test } from "./ux";
import { PATH, barLink } from "../routes";

// Journey 2 (re-recorded for Sprint 04, same name and id): Today > Jobs > Search > "Tailor my resume" on a card: one step to the job page with
// the proposed changes (first value), then Create and preview (counted in the whole journey).
test("tailor-from-listing", async ({ page, request }) => {
  const r = rec(page, "tailor-from-listing");
  await standInJobSearch(page, [listing("t1"), listing("t2", { title: "Platform Engineer", company: "Fabrikam" })]);
  await standInOneStep(page);
  await standInRealTailoring(page, { alreadyProposed: true });
  await r.run(async () => {
    await page.goto(PATH.today);
    await r.screen("Home (signed in)", barLink(page, "jobs"));
    await toSearch(r, page);
    const first = page.getByRole("list", { name: "Jobs found" }).getByRole("listitem").first();
    await expect(first).toBeVisible();
    await page.waitForTimeout(1200);
    await r.screen("Find jobs results (listing card with its buttons)", first.getByRole("button", { name: /Tailor my resume/ }));
    await r.click(first.getByRole("button", { name: /Tailor my resume/ }), "Tailor my resume to this job (one step)");
    await expect(page).toHaveURL(/\/jobs\/[0-9a-f-]{36}#tailor$/, { timeout: 30_000 });
    await expect(page.getByRole("group", { name: "Proposed changes" })).toBeVisible({ timeout: 30_000 });
    r.firstValue();
    await r.screen("Tailoring review", filled(page));
    await r.click(filled(page), "Create and preview");
    await expect(page.getByRole("link", { name: /Tailored resume/ }).first()).toBeVisible({ timeout: 20_000 });
    // After Create the page scrolls to the made resume; the fold is measured as the page loads, from the top.
    await page.evaluate(() => window.scrollTo(0, 0));
    await r.screen("Tailored resume made", filled(page));
  });
  const id = page.url().match(/jobs\/([0-9a-f-]{36})/)?.[1];
  if (id) await request.delete(`/api/v1/positions/${id}`, { headers });
});
