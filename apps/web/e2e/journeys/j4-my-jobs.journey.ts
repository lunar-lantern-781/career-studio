import { expect } from "@playwright/test";
import { headers, rec, standInPostings, test, DESCRIPTION } from "./ux";

// Journey 4 (re-recorded for Sprint 03, same name and id): My jobs (history) -> open a job -> its page (Resume | Reply | People | Prep blocks)
// -> Apply / Status / People (Find recruiters) / Reply. On a phone each block is a tab, so reaching People and Reply costs a tap there.
test("my-jobs", async ({ page, request }) => {
  const r = rec(page, "my-jobs");
  await standInPostings(page);
  await page.route("**/api/v1/positions/*/recruiters", (route) => route.fulfill({ json: { confirmed: [], fromEmail: [], atCompany: [], saved: [], search: [{ label: "Recruiters for this role on LinkedIn", url: "https://www.linkedin.com/search/results/people/?keywords=recruiter" }], company: "Contoso Mutual" } }));
  const title = `Senior Backend Engineer ${Date.now().toString(36)}`;
  const made = await request.post("/api/v1/positions", { headers, data: { title, clientName: "Contoso Mutual", description: DESCRIPTION, applyUrl: "https://jobs.example/apply/m1", source: "LinkedIn" } });
  expect(made.status()).toBe(201);
  const id = ((await made.json()) as { id: string }).id;
  const phone = (page.viewportSize()?.width ?? 1440) < 800;
  try {
    await r.run(async () => {
      await page.goto("/home");
      await r.screen("Home (signed in)", page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "My jobs", exact: true }));
      await r.click(page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "My jobs", exact: true }), "nav My jobs");
      await expect(page.getByRole("heading", { name: "My jobs", level: 1 })).toBeVisible();
      await r.screen("My jobs (history)", page.getByRole("listitem").filter({ hasText: title }).getByRole("link").first());
      // Observation only (not counted): the side panel the Tailor button opens.
      if (await page.getByLabel("Job title").isHidden()) {
        await page.getByRole("button", { name: "Tailor a resume" }).click();
        await expect(page.getByLabel("Job title")).toBeVisible();
        await r.screen("My jobs with the Tailor panel open (observed, not counted)");
        await page.getByRole("button", { name: "Back to history" }).first().click();
      }
      const link = page.getByRole("list").getByRole("link", { name: new RegExp(title) }).first();
      await r.click(link.or(page.getByRole("listitem").filter({ hasText: title }).getByRole("link").first()), "open the job");
      await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
      const apply = page.getByRole("link", { name: /^Apply on/ });
      await expect(apply).toBeVisible();
      r.firstValue();
      await r.screen("Job page: Next steps row", page.getByRole("main").locator(".btn-primary:visible").first());
      const popup = page.waitForEvent("popup");
      await r.click(apply, "Apply on LinkedIn (opens the posting)");
      await (await popup).close();
      await r.click(page.getByRole("button", { name: "Yes, I applied" }), "Yes, I applied");
      await r.select(page.getByLabel("Status"), "interviewing", "Status");
      if (phone) await r.click(page.getByRole("tab", { name: "People" }), "tab People");
      await r.click(page.getByRole("button", { name: "Find recruiters" }), "Find recruiters (People block)");
      await expect(page.getByRole("heading", { name: "Named on this job" })).toBeVisible();
      await r.screen("Recruiters tab", page.getByRole("button", { name: "Add someone" }));
      if (phone) await r.click(page.getByRole("tab", { name: "Reply" }), "tab Reply");
      const reply = page.getByRole("region", { name: "Reply to the recruiter" });
      await expect(reply).toBeVisible();
      await r.screen("Reply tab", reply.getByRole("button", { name: "Write reply" }));
    });
  } finally {
    await request.delete(`/api/v1/positions/${id}`, { headers });
  }
});
