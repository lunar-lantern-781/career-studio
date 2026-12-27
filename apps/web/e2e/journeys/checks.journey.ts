import { expect, test, type Locator, type Page } from "@playwright/test";
import * as fs from "node:fs";
import { headers, standInEmailJobPage, standInSend } from "./audit";
import { DESCRIPTION, SHOTS, listing, standInJobSearch, standInPostings } from "./ux";
import { PATH, barLink, bar, jobTab } from "../routes";

// Sprint 04b, last round: checks on a phone that no counter makes (what is drawn, what is covered, where the focus goes). Raw: .squadwright/tmp/ux4b/checks-*.json.
// A box is "free" when it is inside the first screen above the bottom bar and the point at its centre is the element itself (nothing drawn over it).
const OUT = "../../.squadwright/tmp/ux4b";
const result: Record<string, unknown> = {};
const note = (k: string, v: unknown) => { result[k] = v; };
test.afterAll(() => { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(`${OUT}/checks-${process.env.CHECK_TAG ?? "run"}.json`, JSON.stringify(result, null, 1)); console.log(JSON.stringify(result, null, 1)); });

async function free(page: Page, l: Locator) {
  const barTop = await bar(page).boundingBox().then((b) => b?.y ?? page.viewportSize()!.height).catch(() => page.viewportSize()!.height);
  const b = await l.first().boundingBox();
  if (!b) return { visible: false };
  const top = await l.first().evaluate((e) => { const r = e.getBoundingClientRect(); const t = document.elementFromPoint(r.x + r.width / 2, r.y + Math.min(r.height / 2, 10)); return !!t && (t === e || e.contains(t) || t.contains(e)); });
  return { visible: true, y: Math.round(b.y), bottom: Math.round(b.y + b.height), barTop: Math.round(barTop), aboveBar: b.y >= 0 && b.y + b.height <= barTop, notCovered: top };
}
const emailJob = async (page: Page, request: import("@playwright/test").APIRequestContext, o: { reply: boolean }) => {
  const made = await request.post("/api/v1/positions", { headers, data: { title: `State role ${Date.now().toString(36)}`, clientName: "Fabrikam Robotics", description: "Hi Avery, we have a Platform Engineer role. C#, Docker, SQL Server.", source: "Email", applyUrl: "https://jobs.example/apply/s1" } });
  expect(made.status()).toBe(201);
  const id = ((await made.json()) as { id: string }).id;
  if (o.reply) { await standInEmailJobPage(page, id); return id; }
  const email = { leadId: "00000000-0000-7000-8000-00000000e005", fromName: "Dana Lee", fromAddress: "dana@fabrikam.example", replyTo: null, subject: "Backend Engineer", receivedAt: new Date().toISOString(), body: "Hi, are you available?", hasDraft: false, preparedAt: null };
  await page.route(new RegExp(`/api/v1/positions/${id}$`), async (route) => { const real = await route.fetch(); await route.fulfill({ response: real, json: { ...(await real.json()), sourceEmail: email } }); });
  await page.route(`**/api/v1/positions/${id}/tailoring`, (route) => route.fulfill({ json: { tailoring: null, aiEnabled: false } }));
  await page.route(`**/api/v1/positions/${id}/reply`, (route) => (route.request().method() === "GET" ? route.fulfill({ json: { recruiterEmail: null, reply: null, sourceEmail: email } }) : route.fallback()));
  return id;
};
const phone = (page: Page) => test.skip((page.viewportSize()?.width ?? 0) >= 800, "a phone check");

test("phone: Tailor & draft reply running, then failed, on the job page", async ({ page, request }) => {
  phone(page);
  const id = await emailJob(page, request, { reply: false });
  const NOW = new Date().toISOString();
  const st = (o: object) => ({ state: "running", step: "match", stepNumber: 2, steps: 5, positionId: null, errorCode: null, message: null, startedAt: NOW, finishedAt: null, ...o });
  let mode: "running" | "failed" = "running";
  await page.route(/\/mail\/leads\/[0-9a-f-]{36}\/prepare-start$/, (r) => r.fulfill({ status: 202, json: mode === "running" ? st({ stepNumber: 1, step: "job" }) : st({ state: "failed", errorCode: "base_resume_missing", message: "Upload your resume on your profile first." }) }));
  await page.route(/\/mail\/leads\/[0-9a-f-]{36}\/prepare-status$/, (r) => r.fulfill({ json: mode === "running" ? st({}) : st({ state: "failed", errorCode: "base_resume_missing", message: "Upload your resume on your profile first." }) }));
  try {
    await page.goto(PATH.job(id, "reply"));
    await expect(page.getByTestId("next-step")).toBeVisible();
    await page.waitForTimeout(1200);
    note("reply tab selected", await page.getByRole("tab", { name: /^Reply/, selected: true }).count());
    await page.getByTestId("next-step").click();
    const noteEl = page.getByTestId("next-note");
    await expect(noteEl).toContainText(/Step \d of 5/);
    await page.waitForTimeout(600);
    note("running note", { text: await noteEl.innerText(), ...(await free(page, noteEl)), button: await free(page, page.getByTestId("next-step")) });
    await page.screenshot({ path: `${SHOTS}/check-phone-reply-running.png` });
    // the failed state, on a fresh load
    mode = "failed";
    await page.goto(PATH.job(id, "reply"));
    await expect(page.getByTestId("next-step")).toBeVisible();
    await page.waitForTimeout(800);
    await page.getByTestId("next-step").click();
    await expect(noteEl).toContainText(/not prepared|Upload your resume/, { timeout: 10_000 });
    const link = page.getByRole("link", { name: "Add your resume" });
    await page.waitForTimeout(600);
    note("failed note", { text: await noteEl.innerText(), note: await free(page, noteEl), link: await free(page, link), retryButton: await free(page, page.getByTestId("next-step")) });
    await page.screenshot({ path: `${SHOTS}/check-phone-reply-failed.png` });
  } finally { await request.delete(`/api/v1/positions/${id}`, { headers }); }
});

test("phone: Did you apply? and its question, on a job's page", async ({ page, request, context }) => {
  phone(page);
  const made = await request.post("/api/v1/positions", { headers, data: { title: `Return role ${Date.now().toString(36)}`, clientName: "Adatum Corp", description: DESCRIPTION, applyUrl: "https://jobs.example/apply/p1", source: "LinkedIn" } });
  const id = ((await made.json()) as { id: string }).id;
  await page.route(`**/api/v1/positions/${id}/tailoring`, (route) => (route.request().method() === "GET" ? route.fulfill({ json: { tailoring: { id: "00000000-0000-7000-8000-000000000060", status: "applied", method: "basic", model: null, createdAt: new Date().toISOString(), changes: [], droppedCount: 0, tailoredResume: { id: "00000000-0000-7000-8000-000000000061", name: "Tailored" }, warnings: [] }, aiEnabled: false } }) : route.fallback()));
  await context.route("https://jobs.example/**", (route) => route.fulfill({ body: "<html><body>posting</body></html>", contentType: "text/html" }));
  try {
    await page.goto(PATH.job(id));
    const apply = page.getByTestId("next-step");
    await expect(apply).toContainText("Apply on");
    const popup = page.waitForEvent("popup");
    await apply.click();
    await (await popup).close();
    await jobTab(page, "reply").click(); // the person is on the Note tab when they come back
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    const prompt = page.getByTestId("return-prompt");
    await expect(prompt).toContainText("Did you apply?");
    await page.waitForTimeout(600);
    note("did you apply", { text: await prompt.innerText(), prompt: await free(page, prompt), yes: await free(page, page.getByTestId("return-yes")), notYet: await free(page, page.getByTestId("return-not-yet")), elsewhere: await free(page, page.getByTestId("next-applied-elsewhere")) });
    await page.screenshot({ path: `${SHOTS}/check-phone-did-you-apply.png` });
  } finally { await request.delete(`/api/v1/positions/${id}`, { headers }); }
});

test("phone: after an unconfirmed send nothing invites a second one", async ({ page, request }) => {
  phone(page);
  const made = await request.post("/api/v1/positions", { headers, data: { title: `Unsure role ${Date.now().toString(36)}`, clientName: "Fabrikam Robotics", description: "Hi Avery, we have a Platform Engineer role. C#, Docker, SQL Server.", source: "Email" } });
  const id = ((await made.json()) as { id: string }).id;
  await standInEmailJobPage(page, id);
  await standInPostings(page);
  const unresolved = { sendId: "00000000-0000-7000-8000-0000000000aa", state: "unconfirmed", at: new Date().toISOString(), to: "dana@fabrikam.example" };
  const posts = await standInSend(page, id, true, { canSend: false, blocker: "send_unconfirmed", blockerMessage: "Check Sent in Gmail.", previewToken: null, unresolved });
  try {
    await page.goto(PATH.job(id, "reply"));
    await page.waitForTimeout(500);
    if ((await jobTab(page, "reply").getAttribute("aria-selected")) !== "true") await jobTab(page, "reply").click();
    await expect(page.getByTestId("send-unresolved")).toBeVisible();
    await page.waitForTimeout(700);
    const names = await page.getByRole("main").locator("button:visible, a:visible").evaluateAll((els) => els.map((e) => (e.getAttribute("aria-label") || e.textContent || "").trim().replace(/\s+/g, " ")).filter(Boolean));
    note("unconfirmed send", { box: await page.getByTestId("send-unresolved").innerText(), boxFree: await free(page, page.getByTestId("send-unresolved")), sendButtons: await page.getByTestId("send-reply").count(), filledButtons: await page.getByRole("main").locator(".btn-primary:visible").allInnerTexts(), visibleControls: names, posts: posts.length, nextCard: await page.getByTestId("next-card").innerText() });
    await page.screenshot({ path: `${SHOTS}/check-phone-unconfirmed-send.png` });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: `${SHOTS}/check-phone-unconfirmed-send-top.png` });
  } finally { await request.delete(`/api/v1/positions/${id}`, { headers }); }
});

test("phone: Sort and filter says what is on, also after a new search and after Back", async ({ page }) => {
  phone(page);
  await standInJobSearch(page, [listing("s1"), listing("s2", { title: "Platform Engineer", company: "Fabrikam", categories: ["direct"], fromEmployer: true, employmentType: "CONTRACTOR" })]);
  const log: unknown[] = [];
  const summary = page.getByTestId("find-refine").locator("summary");
  const state = async (when: string) => {
    const label = (await summary.innerText()).trim();
    const open = (await page.getByTestId("find-refine").getAttribute("open")) !== null;
    if (!open) await summary.click();
    const sort = await page.getByLabel("Sort by").inputValue().catch(() => "(not drawn)");
    const kind = await page.getByRole("combobox", { name: "Kind of job" }).inputValue().catch(() => "(not drawn)");
    const pressed = await page.getByRole("group", { name: "Show jobs from" }).getByRole("button", { pressed: true }).allInnerTexts().catch(() => ["(not drawn)"]);
    if (!open) await summary.click();
    log.push({ when, label, sort, kind, pressed: pressed.map((x) => x.replace(/\s+/g, " ")) });
  };
  await page.goto(PATH.findJobs);
  await expect(summary).toBeVisible();
  await state("start");
  await summary.click();
  await page.getByRole("group", { name: "Show jobs from" }).getByRole("button").nth(1).click();
  await state("a source set");
  await summary.click();
  const kindSel = page.getByRole("combobox", { name: "Kind of job" });
  if (await kindSel.count()) await kindSel.selectOption({ index: 1 }); else log.push({ when: "kind control not drawn for these listings" });
  await state("a kind set");
  await summary.click();
  await page.getByLabel("Sort by").selectOption("skills");
  await state("a sort set");
  // a new search: Change, then search again
  const change = page.getByRole("button", { name: /^Change/ }).first();
  if (await change.count()) { await change.click(); await page.waitForTimeout(400); const go = page.getByRole("button", { name: /^(Search|Show)/ }).first(); log.push({ when: "new search: Change opened", searchButton: await go.count() }); if (await go.count()) { await go.click(); await page.waitForTimeout(1500); } }
  await state("after a new search");
  // open a listing and come back (browser Back, then the page's back link)
  await page.getByRole("list", { name: "Jobs found" }).getByRole("link").first().click();
  await expect(page).toHaveURL(/\/jobs\/search\/[^/]+$/);
  await page.goBack();
  await expect(summary).toBeVisible();
  await state("after browser Back");
  await page.getByRole("list", { name: "Jobs found" }).getByRole("link").first().click();
  await page.getByRole("link", { name: /^Back to Search jobs/ }).first().click();
  await expect(summary).toBeVisible();
  await state("after the back link");
  note("sort and filter", log);
  await page.screenshot({ path: `${SHOTS}/check-phone-sort-and-filter.png` });
});

test("phone: closing a sheet puts the focus back on the button that opened it", async ({ page }) => {
  phone(page);
  const out: unknown[] = [];
  const active = () => page.evaluate(() => { const e = document.activeElement as HTMLElement | null; return e ? `${e.tagName.toLowerCase()} "${(e.getAttribute("data-testid") || e.textContent || "").trim().slice(0, 30)}"` : "none"; });
  for (const [name, openerLocator, how] of [["Tailor, Back to history", "tailor", "button"], ["Tailor, Escape", "tailor", "escape"], ["Search sheet, Back", "search", "button"]] as const) {
    await page.goto(PATH.jobs);
    await page.waitForTimeout(1500);
    const opener = openerLocator === "tailor" ? page.getByRole("button", { name: "Tailor a resume" }).first() : page.getByTestId("open-search-sheet").first();
    await opener.click();
    await page.waitForTimeout(700);
    if (how === "escape") await page.keyboard.press("Escape");
    else await page.locator(".jobs-panel-close:visible").first().click();
    await page.waitForTimeout(500);
    const isOpener = await opener.evaluate((e) => e === document.activeElement);
    out.push({ name, focusBackOnOpener: isOpener, focus: await active() });
  }
  note("sheet focus", out);
});

test("phone: tab strips at 360, 390 and 430, and no flicker when only the height changes", async ({ page, request }) => {
  phone(page);
  const made = await request.post("/api/v1/positions", { headers, data: { title: `Tabs role ${Date.now().toString(36)}`, clientName: "Fabrikam Robotics", description: DESCRIPTION, source: "Email" } });
  const id = ((await made.json()) as { id: string }).id;
  await standInEmailJobPage(page, id);
  const pages: [string, string][] = [["profile", PATH.profile], ["jobs", PATH.jobs], ["job page", PATH.job(id)], ["email settings", PATH.settingsEmail], ["people", PATH.people], ["search", PATH.findJobs]];
  const rows: unknown[] = [];
  try {
    for (const w of [360, 390, 430]) {
      await page.setViewportSize({ width: w, height: 844 });
      for (const [name, path] of pages) {
        await page.goto(path);
        await page.waitForTimeout(1400);
        const r = await page.evaluate(() => [...document.querySelectorAll("[role=tablist]")].filter((t) => (t as HTMLElement).offsetParent !== null).map((t) => {
          const strip = t as HTMLElement;
          const tabs = [...strip.querySelectorAll("[role=tab]")] as HTMLElement[];
          const cut = tabs.filter((x) => { const b = x.getBoundingClientRect(); const s = strip.getBoundingClientRect(); return b.right > Math.min(s.right, window.innerWidth) + 0.5 || b.left < s.left - 0.5 || x.scrollWidth > x.clientWidth + 1; }).map((x) => x.textContent?.trim());
          const rowsN = new Set(tabs.map((x) => Math.round(x.getBoundingClientRect().top))).size;
          return { label: strip.getAttribute("aria-label"), tabs: tabs.length, rows: rowsN, cut, scrollsSideways: strip.scrollWidth > strip.clientWidth + 1 };
        }));
        rows.push({ w, page: name, strips: r });
      }
      // only the height changes: sample the first strip's box and its tabs' rows every frame while the height goes 844 > 700 > 844
      await page.goto(PATH.profile);
      await page.waitForTimeout(1200);
      await page.evaluate(() => { const w = window as unknown as { __s: string[]; __go: boolean }; w.__s = []; w.__go = true; const t = document.querySelector("[role=tablist]") as HTMLElement; const tick = () => { const b = t.getBoundingClientRect(); w.__s.push(`${Math.round(b.height)}|${new Set([...t.querySelectorAll("[role=tab]")].map((x) => Math.round(x.getBoundingClientRect().top))).size}|${t.scrollWidth > t.clientWidth}`); if (w.__go) requestAnimationFrame(tick); }; tick(); });
      for (const h of [700, 844, 600, 844]) { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(350); }
      const s = await page.evaluate(() => { const w = window as unknown as { __s: string[]; __go: boolean }; w.__go = false; return w.__s; });
      const seq = s.filter((x, i) => i === 0 || x !== s[i - 1]);
      rows.push({ w, heightOnlyChange: { frames: s.length, distinct: [...new Set(s)], changes: seq.length - 1, sequence: seq.slice(0, 12) } });
    }
    note("tab strips", rows);
    await page.setViewportSize({ width: 360, height: 844 });
    await page.goto(PATH.profile);
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${SHOTS}/check-phone-tabs-360-profile.png` });
    await page.goto(PATH.job(id));
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${SHOTS}/check-phone-tabs-360-job.png` });
  } finally { await request.delete(`/api/v1/positions/${id}`, { headers }); }
  void barLink;
});
