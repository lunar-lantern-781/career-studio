import { expect } from "@playwright/test";
import { headers, rec, test, DESCRIPTION } from "./ux";
import { PATH, barLink } from "../routes";

// Journey 15 (new, Sprint 04b): a Jobs row's status and delete. Jobs > the status of one row (a select on the row) > Delete the row. The real API holds the job.
test("jobs-row-status-delete", async ({ page, request }) => {
  const r = rec(page, "jobs-row-status-delete");
  const title = `Row role ${Date.now().toString(36)}`;
  const made = await request.post("/api/v1/positions", { headers, data: { title, clientName: "Adatum Corp", description: DESCRIPTION, applyUrl: "https://jobs.example/apply/r1", source: "Company site" } });
  expect(made.status()).toBe(201);
  const id = ((await made.json()) as { id: string }).id;
  const deletes: string[] = [];
  page.on("request", (q) => { if (q.method() === "DELETE" && q.url().includes(id)) deletes.push(q.url()); });
  try {
    await r.run(async () => {
      await page.goto(PATH.today);
      await r.click(barLink(page, "jobs"), "bar: Jobs");
      const list = page.getByRole("list", { name: "Your positions" });
      const row = list.getByRole("listitem").filter({ hasText: title });
      await expect(row).toBeVisible();
      await r.screen("Jobs list, a row", row.getByRole("combobox").first());
      await r.select(row.getByRole("combobox", { name: `Status of ${title}` }), "applied", "row status: Applied");
      await expect(row.getByRole("combobox", { name: `Status of ${title}` })).toHaveValue("applied");
      r.firstValue();
      await r.screen("Jobs list, row marked Applied", row.getByRole("button", { name: new RegExp(`^Delete ${title}`) }));
      await r.click(row.getByRole("button", { name: new RegExp(`^Delete ${title}`) }), "Delete");
      await expect(list.getByRole("listitem").filter({ hasText: title })).toHaveCount(0);
      await expect(page.getByTestId("job-undo")).toBeVisible();
      await r.screen("Jobs list, row deleted (Undo offered)", page.getByTestId("job-undo"));
      await page.waitForTimeout(11_000);
      expect(deletes.length).toBe(1);
    });
  } finally {
    await request.delete(`/api/v1/positions/${id}`, { headers });
  }
});
