import { test } from "@playwright/test";
import { Audit, headers } from "./audit";
import { PATH } from "../routes";

// Sprint 03 re-check of the arrows the flow walk could not reach after the redesign (links moved): resume from a job, Resumes list, New resume.
test("R1 resume arrows", async ({ page }) => {
  const a = new Audit(page, "r1-resume-arrows");
  const items = ((await (await page.request.get("/api/v1/positions", { headers })).json()) as { items: { id: string; title: string; tailoredCount?: number }[] }).items;
  const tailored = items.find((p) => (p.tailoredCount ?? 0) > 0) ?? items[0]!;
  await a.step("resume from a job", async () => {
    await page.goto(PATH.today);
    await page.goto(PATH.job(tailored.id));
    await page.waitForTimeout(2500);
    await a.mark("Job page (has a tailored resume?)", `tailored=${tailored.tailoredCount ?? 0}`);
    const link = page.getByRole("link", { name: /full editor|Base resume|Tailored resume/i }).or(page.getByRole("button", { name: /full editor/i })).first();
    await a.click(link, "open the resume from the job"); a.navigated();
    await a.mark("Resume opened from a job");
    const to = await a.backArrow("resume opened from a job");
    await a.mark("After back from the resume", `lands ${to}`);
  });
  await a.step("resumes list", async () => {
    await page.goto(PATH.today); await page.goto(PATH.resumes); await page.waitForTimeout(1500);
    await a.mark("Resumes list");
    const to = await a.backArrow("resumes list");
    await a.mark("After back from Resumes", `lands ${to}`);
    await page.goto(PATH.resumes);
    await a.click(page.getByRole("link", { name: /New resume/ }), "+ New resume"); a.navigated();
    await a.mark("New resume");
    const to2 = await a.backArrow("new resume");
    await a.mark("After back from New resume", `lands ${to2}`);
  });
  await a.step("profile resume tab links", async () => {
    await page.goto(PATH.profile); await page.waitForTimeout(1500);
    const links = await page.locator("main a").allInnerTexts();
    await a.mark("Profile: links", links.map((l) => l.trim()).filter(Boolean).join(" | "));
  });
  a.save();
});
