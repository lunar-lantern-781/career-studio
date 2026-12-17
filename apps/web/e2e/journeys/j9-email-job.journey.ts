import { expect } from "@playwright/test";
import { headers, standInEmailJobPage, standInMail, standInRealTailoring } from "./audit";
import { rec, standInPostings, test } from "./ux";

// Journey 9 (new, Sprint 03): an email job. Home -> My jobs -> From your email -> "Prepare reply & open the job" -> the job's Reply view
// with the stored reply, the draft state and the resume to download. The mail service, Gmail and the AI are stood in for; the job is real.
test("email-job", async ({ page, request }) => {
  const r = rec(page, "email-job");
  const made = await request.post("/api/v1/positions", { headers, data: { title: `Platform Engineer ${Date.now().toString(36)}`, clientName: "Fabrikam Robotics", description: "Hi Avery, we have a Platform Engineer role. C#, Docker, SQL Server.", source: "Email" } });
  expect(made.status()).toBe(201);
  const id = ((await made.json()) as { id: string }).id;
  await standInMail(page, id);
  await standInRealTailoring(page);
  await standInEmailJobPage(page, id); // after the tailoring stand-in, so its "resume made" answer wins for this job
  await standInPostings(page);
  try {
    await r.run(async () => {
      await page.goto("/home");
      await r.screen("Home (signed in)", page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "My jobs", exact: true }));
      await r.click(page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "My jobs", exact: true }), "nav My jobs");
      await r.click(page.getByRole("tab", { name: /From your email/ }), "tab From your email");
      const prepare = page.getByRole("button", { name: /Prepare reply & open the job/ });
      await expect(prepare).toBeVisible();
      await r.screen("Job emails (one new lead)", prepare);
      await r.click(prepare, "Prepare reply & open the job");
      await expect(page).toHaveURL(/\/jobs\/[0-9a-f-]{36}#reply$/, { timeout: 30_000 });
      const reply = page.getByRole("region", { name: "Reply to Dana Lee" });
      await expect(reply.getByTestId("reply-download")).toBeVisible();
      r.firstValue();
      await r.screen("Job page, Reply view (reply, draft, resume to download)", reply.getByTestId("reply-download"));
    });
  } finally {
    await request.delete(`/api/v1/positions/${id}`, { headers });
  }
});
