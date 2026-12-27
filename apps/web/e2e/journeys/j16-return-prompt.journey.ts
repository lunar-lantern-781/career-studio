import { expect } from "@playwright/test";
import { headers, rec, test, DESCRIPTION } from "./ux";
import { PATH, barLink } from "../routes";

// Journey 16 (new, Sprint 04b): the return prompt. Jobs > open a job > "Apply on ..." (the posting opens in another tab, stood in for) > back in
// the app "Did you apply?" > Yes, I applied. The first value is the job marked Applied.
test("return-prompt", async ({ page, request, context }) => {
  const r = rec(page, "return-prompt");
  const title = `Return role ${Date.now().toString(36)}`;
  const made = await request.post("/api/v1/positions", { headers, data: { title, clientName: "Adatum Corp", description: DESCRIPTION, applyUrl: "https://jobs.example/apply/p1", source: "LinkedIn" } });
  expect(made.status()).toBe(201);
  const id = ((await made.json()) as { id: string }).id;
  // "Apply on ..." is the next step once a tailored resume exists: the tailoring is stood in for as already applied (as in e2e/jobs-list.spec.ts, "The return prompt").
  await page.route(`**/api/v1/positions/${id}/tailoring`, (route) => (route.request().method() === "GET" ? route.fulfill({ json: { tailoring: { id: "00000000-0000-7000-8000-000000000060", status: "applied", method: "basic", model: null, createdAt: new Date().toISOString(), changes: [], droppedCount: 0, tailoredResume: { id: "00000000-0000-7000-8000-000000000061", name: "Tailored" }, warnings: [] }, aiEnabled: false } }) : route.fallback()));
  await context.route("https://jobs.example/**", (route) => route.fulfill({ body: "<html><body>posting</body></html>", contentType: "text/html" }));
  try {
    await r.run(async () => {
      await page.goto(PATH.today);
      await r.click(barLink(page, "jobs"), "bar: Jobs");
      await r.click(page.getByRole("listitem").filter({ hasText: title }).getByRole("link").first(), "open the job");
      const apply = page.getByTestId("next-step");
      await expect(apply).toContainText("Apply on");
      await r.screen("Job page, Apply on", apply);
      const popup = page.waitForEvent("popup");
      await r.click(apply, "Apply on (opens the posting)");
      await (await popup).close();
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      const prompt = page.getByTestId("return-prompt");
      await expect(prompt).toContainText("Did you apply?");
      await r.screen("Did you apply? (return prompt)", prompt.getByTestId("return-yes"));
      await r.click(prompt.getByTestId("return-yes"), "Yes, I applied");
      await expect(page.getByTestId("stage-applied")).toHaveAttribute("aria-current", "step");
      r.firstValue();
      await r.screen("Job page, marked Applied", page.getByRole("main").locator(".btn-primary:visible, .btn-ink:visible").or(page.getByTestId("stage-applied")));
    });
  } finally {
    await request.delete(`/api/v1/positions/${id}`, { headers });
  }
});
