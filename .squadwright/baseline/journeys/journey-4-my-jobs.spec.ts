import { expect } from "@playwright/test";
import { headers, rec, standInPostings, test, DESCRIPTION } from "./ux";

// Journey 4: My jobs (history first; "Tailor a resume" opens a side panel) -> open a job -> Apply / Status / Reply / Find recruiters.
test("my-jobs", async ({ page, request }) => {
  const r = rec(page, "my-jobs");
  await standInPostings(page);
  await page.route("**/api/v1/positions/*/recruiters", (route) => route.fulfill({ json: { confirmed: [], fromEmail: [], atCompany: [], saved: [], search: [{ label: "Recruiters for this role on LinkedIn", url: "https://www.linkedin.com/search/results/people/?keywords=recruiter" }], company: "Contoso Mutual" } }));
  const title = `Senior Backend Engineer ${Date.now().toString(36)}`;
  const made = await request.post("/api/v1/positions", { headers, data: { title, clientName: "Contoso Mutual", description: DESCRIPTION, applyUrl: "https://jobs.example/apply/m1", source: "LinkedIn" } });
  expect(made.status()).toBe(201);
  const id = ((await made.json()) as { id: string }).id;
  try {
    await r.run(async () => {
      await page.goto("/home");
      await r.screen("Home (signed in)", page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "My jobs", exact: true }));
      await r.click(page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "My jobs", exact: true }), "nav My jobs");
      await expect(page.getByRole("heading", { name: "My jobs", level: 1 })).toBeVisible();
      await r.screen("My jobs (history)", page.getByRole("listitem").filter({ hasText: title }).getByRole("link").first());
      // Observation only (not part of the counted path): the side panel the Tailor button opens.
      const open = page.getByRole("button", { name: "Tailor a resume" });
      if (await page.getByLabel("Job title").isHidden()) {
        await open.click();
        await expect(page.getByLabel("Job title")).toBeVisible();
        await r.screen("My jobs with the Tailor panel open (observed, not counted)");
        await page.getByRole("button", { name: "Back to history" }).first().click();
      }
      const link = page.getByRole("list").getByRole("link", { name: new RegExp(title) }).first();
      await r.click(link.or(page.getByRole("listitem").filter({ hasText: title }).getByRole("link").first()), "open the job");
      const next = page.getByRole("group", { name: "Next steps" });
      await expect(next).toBeVisible();
      r.firstValue();
      await r.screen("Job page: Next steps row", next.getByRole("link", { name: /^Apply on/ }));
      const popup = page.waitForEvent("popup");
      await r.click(next.getByRole("link", { name: /^Apply on/ }), "Apply on LinkedIn (opens the posting)");
      await (await popup).close();
      await r.click(next.getByRole("button", { name: "Yes, I applied" }), "Yes, I applied");
      await r.select(next.getByLabel("Status"), "interviewing", "Status");
      await r.click(next.getByRole("button", { name: "Find recruiters" }), "Find recruiters");
      await expect(page.getByRole("tab", { name: "Recruiters" })).toHaveAttribute("aria-selected", "true");
      await r.screen("Recruiters tab", next.getByRole("button", { name: "Reply to the recruiter" }));
      await r.click(next.getByRole("button", { name: "Reply to the recruiter" }), "Reply to the recruiter");
      await expect(page.getByRole("tab", { name: "Reply" })).toHaveAttribute("aria-selected", "true");
      await r.screen("Reply tab", page.getByRole("tabpanel", { name: "Reply" }).getByRole("button").first());
    });
  } finally {
    await request.delete(`/api/v1/positions/${id}`, { headers });
  }
});
