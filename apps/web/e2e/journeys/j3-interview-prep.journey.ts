import { expect } from "@playwright/test";
import { listing, rec, standInJobSearch, standInPrep, test } from "./ux";
import { PATH, barLink } from "../routes";
import { filled, toSearch } from "./nav";

// Journey 3: an account holder prepares for an interview from a listing (Find jobs -> "Prepare for the interview").
test("interview-prep", async ({ page, request }) => {
  const r = rec(page, "interview-prep");
  await standInJobSearch(page, [listing("p1"), listing("p2", { title: "Platform Engineer", company: "Fabrikam" })]);
  await standInPrep(page);
  await r.run(async () => {
    await page.goto(PATH.today);
    await r.screen("Home (signed in)", barLink(page, "jobs"));
    await toSearch(r, page);
    const first = page.getByRole("list", { name: "Jobs found" }).getByRole("listitem").first();
    await expect(first).toBeVisible();
    await page.waitForTimeout(1200);
    await r.screen("Find jobs results", first.getByRole("button", { name: /^Prepare for the interview/ }));
    await r.click(first.getByRole("button", { name: /^Prepare for the interview/ }), "Prepare for the interview");
    await expect(page.locator("main").getByRole("heading", { name: "Your preparation" })).toBeVisible({ timeout: 30_000 });
    r.firstValue();
    await r.screen("Your preparation", page.locator("main").getByRole("heading", { name: "Your preparation" }));
    // The same state under the name the Sprint 02 exception list uses for it.
    await r.screen("Job page: Interview prep tab", filled(page));
  });
  const id = page.url().match(/jobs\/([0-9a-f-]{36})/)?.[1];
  if (id) await request.delete(`/api/v1/positions/${id}`, { headers: { "X-CareerStudio-Client": "web" } });
});
