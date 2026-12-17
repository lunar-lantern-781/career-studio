import { expect } from "@playwright/test";
import { listing, rec, standInJobSearch, standInPrep, test } from "./ux";

// Journey 3: an account holder prepares for an interview from a listing (Find jobs -> "Prepare for the interview").
test("interview-prep", async ({ page, request }) => {
  const r = rec(page, "interview-prep");
  await standInJobSearch(page, [listing("p1"), listing("p2", { title: "Platform Engineer", company: "Fabrikam" })]);
  await standInPrep(page);
  await r.run(async () => {
    await page.goto("/home");
    await r.screen("Home (signed in)", page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Find jobs", exact: true }));
    await r.click(page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Find jobs", exact: true }), "nav Find jobs");
    const first = page.getByRole("list", { name: "Jobs found" }).getByRole("listitem").first();
    await expect(first).toBeVisible();
    await r.screen("Find jobs results", first.getByRole("button", { name: /^Prepare for the interview/ }));
    await r.click(first.getByRole("button", { name: /^Prepare for the interview/ }), "Prepare for the interview");
    await expect(page.getByRole("region", { name: "Prepare for the interview" }).getByRole("heading", { name: "Your preparation" })).toBeVisible({ timeout: 30_000 });
    r.firstValue();
    await r.screen("Your preparation", page.getByRole("region", { name: "Prepare for the interview" }).getByRole("heading", { name: "Your preparation" }));
    // The same state under the name the Sprint 02 exception list uses for it.
    await r.screen("Job page: Interview prep tab", page.getByRole("heading", { name: "Your preparation" }));
  });
  const id = page.url().match(/jobs\/([0-9a-f-]{36})/)?.[1];
  if (id) await request.delete(`/api/v1/positions/${id}`, { headers: { "X-CareerStudio-Client": "web" } });
});
