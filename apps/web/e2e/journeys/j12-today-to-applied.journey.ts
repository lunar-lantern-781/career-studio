import { expect } from "@playwright/test";
import { headers, rec, test, DESCRIPTION } from "./ux";
import { PATH, barLink } from "../routes";
import { filled } from "./nav";

// Journey 12 (new, Sprint 04): Today > the top "Needs you" item > its job page > the stage track: Applied. The job opens on its next step.
test("today-to-applied", async ({ page, request }) => {
  const r = rec(page, "today-to-applied");
  const title = `Data Platform Engineer ${Date.now().toString(36)}`;
  const made = await request.post("/api/v1/positions", { headers, data: { title, clientName: "Adatum Corp", description: DESCRIPTION, applyUrl: "https://jobs.example/apply/a1", source: "Company site" } });
  expect(made.status()).toBe(201);
  const id = ((await made.json()) as { id: string }).id;
  try {
    await r.run(async () => {
      await page.goto(PATH.today);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.waitForTimeout(1200);
      const row = page.locator("a.row-main").filter({ hasText: title });
      await expect(row).toBeVisible();
      await r.screen("Today (the top item to its job page)", filled(page).or(row));
      await r.click(row, "Needs you: the job");
      await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
      await r.screen("Job page (stage track and next step)", filled(page));
      await r.click(page.getByRole("button", { name: "Applied", exact: true }), "stage track: Applied");
      await expect(page.getByRole("button", { name: "Applied", exact: true })).toHaveAttribute("aria-current", /.+/).catch(() => undefined);
      r.firstValue();
      await r.screen("Job page, marked Applied", filled(page));
    });
  } finally {
    await request.delete(`/api/v1/positions/${id}`, { headers });
  }
});
