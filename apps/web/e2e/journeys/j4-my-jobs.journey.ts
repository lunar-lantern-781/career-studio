import { expect } from "@playwright/test";
import { headers, rec, standInPostings, test, DESCRIPTION } from "./ux";
import { PATH, barLink } from "../routes";
import { filled } from "./nav";

// Journey 4 (re-recorded for Sprint 04, same name and id): Today > Jobs (the list) > open a job > its page (Job | Resume | Note | People | Prep,
// the stage track, one next step) > mark it Applied on the track > People (Find recruiters) > Note.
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
      await page.goto(PATH.today);
      await r.screen("Home (signed in)", barLink(page, "jobs"));
      await r.click(barLink(page, "jobs"), "bar: Jobs");
      await expect(page.getByRole("heading", { name: "My jobs", level: 1 })).toBeVisible();
      await r.screen("My jobs (history)", page.getByRole("listitem").filter({ hasText: title }).getByRole("link").first());
      // Observation only (not counted): the side panel the Tailor button opens.
      if (await page.getByLabel("Job title").isHidden()) {
        await page.getByRole("button", { name: "Tailor a resume" }).first().click();
        await expect(page.getByLabel("Job title")).toBeVisible();
        await r.screen("My jobs with the Tailor panel open (observed, not counted)", filled(page));
        await page.getByRole("button", { name: "Back to history" }).first().click();
      }
      await r.click(page.getByRole("listitem").filter({ hasText: title }).getByRole("link").first(), "open the job");
      await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
      r.firstValue();
      await r.screen("Job page: Next steps row", filled(page));
      await r.click(page.getByRole("button", { name: "Applied", exact: true }), "stage track: Applied");
      await r.click(page.getByRole("tab", { name: "People" }), "tab People");
      await page.waitForTimeout(1200);
      await r.click(page.getByRole("button", { name: "Find recruiters" }).first(), "Find recruiters");
      await expect(page.getByRole("heading", { name: "Named on this job" })).toBeVisible();
      await r.screen("Recruiters tab", filled(page).or(page.getByRole("button", { name: "Add someone" })));
      await r.click(page.getByRole("tab", { name: /^(Note|Reply)/ }), "tab Note");
      await r.screen("Note tab", filled(page).or(page.getByRole("main").getByRole("textbox").first()));
    });
  } finally {
    await request.delete(`/api/v1/positions/${id}`, { headers });
  }
});
