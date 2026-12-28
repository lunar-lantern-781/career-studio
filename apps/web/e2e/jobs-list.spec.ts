import { expect, test, type Page } from "./fixtures";
import { expectNoA11yViolations } from "./helpers";
import { PATH, AT } from "./routes";

// Sprint 04b, story 3: the one Jobs list (filters, source tags, the red dot, stage on the row, Delete with Undo, Load more), the search sheet,
// the return prompt ("Did you apply?") and "Tailor & draft reply" for a job email. The list, the lead and the prepare calls are stood in for
// where the test must decide them; the sign-in is the real worker account. Nothing here can send mail.
const ID = (n: number) => `00000000-0000-7000-8000-0000000000${n.toString().padStart(2, "0")}`;
const LEAD = (n: number) => `00000000-0000-7000-8000-00000000e0${n.toString().padStart(2, "0")}`;
const NOW = "2026-03-02T10:00:00Z";
const zero = { all: 0, search: 0, email: 0, saved: 0, closed: 0 };
const row = (n: number, over: Record<string, unknown> = {}) => ({
  key: `position:${ID(n)}`, kind: "position", positionId: ID(n), leadId: null, listingId: null, title: `Example role ${n}`, company: "Contoso Bank", location: "Austin, TX", source: "pasted", sourceLabel: null,
  stage: "saved", pipeline: "saved", isNew: false, dismissed: false, kindOfJob: null, at: NOW, hasTailored: false, hasReply: false, ...over,
});
const leadRow = (n: number, over: Record<string, unknown> = {}) => row(n, { key: `lead:${LEAD(n)}`, kind: "lead", positionId: null, leadId: LEAD(n), title: `Email role ${n}`, source: "email", sourceLabel: "Dana Lee", stage: null, pipeline: null, isNew: true, ...over });
const listingRow = (n: number, over: Record<string, unknown> = {}) => row(n, { key: `listing:l${n}`, kind: "listing", positionId: null, listingId: `l${n}`, title: `Search role ${n}`, source: "search", sourceLabel: "LinkedIn", stage: null, pipeline: null, ...over });

type Calls = { jobs: URLSearchParams[]; other: { method: string; path: string; search: string }[] };
/** Stands in for GET /jobs (the answer can depend on the query) and records every other call the list makes to the calls it stands in for. */
async function stand(page: Page, answer: (q: URLSearchParams) => { items: unknown[]; counts?: Record<string, number>; total?: number; hasMore?: boolean; page?: number }) {
  const calls: Calls = { jobs: [], other: [] };
  await page.route(/\/api\/v1\/jobs(\?.*)?$/, (route) => {
    const q = new URL(route.request().url()).searchParams;
    calls.jobs.push(q);
    const a = answer(q);
    return route.fulfill({ json: { items: a.items, total: a.total ?? a.items.length, page: a.page ?? 1, pageSize: 50, hasMore: a.hasMore ?? false, counts: a.counts ?? { ...zero, all: a.items.length } } });
  });
  // With no job of its own the account's paste form opens by itself (a second filled button, in the way of the list): one job is stood in so the list is what is on show.
  await page.route("**/api/v1/positions", (route) =>
    route.request().method() === "GET" ? route.fulfill({ json: { items: [{ id: ID(3), title: "Example role 3", clientName: "Contoso Bank", createdAt: NOW, analysis: null, tailoredCount: 0, lastTailoredAt: null, resumeCount: 0 }, { id: ID(1), title: "Example role 1", clientName: "Contoso Bank", createdAt: NOW, analysis: null, tailoredCount: 3, lastTailoredAt: NOW, resumeCount: 3 }], aiEnabled: false } }) : route.fallback(),
  );
  const record = (route: import("@playwright/test").Route, body: unknown, status = 200) => {
    calls.other.push({ method: route.request().method(), path: new URL(route.request().url()).pathname.replace("/api/v1", ""), search: new URL(route.request().url()).search });
    return status === 204 ? route.fulfill({ status: 204 }) : route.fulfill({ status, json: body as object });
  };
  await page.route(/\/api\/v1\/positions\/[0-9a-f-]{36}(\?.*)?$/, (route) => (route.request().method() === "DELETE" ? record(route, {}, 204) : route.fallback()));
  await page.route(/\/api\/v1\/positions\/[0-9a-f-]{36}\/stage$/, (route) => record(route, { id: ID(1), stage: "applied", title: "x" }));
  await page.route(/\/api\/v1\/mail\/leads\/[0-9a-f-]{36}\/(add|dismiss|restore)$/, (route) => record(route, { id: LEAD(1), status: route.request().url().endsWith("/add") ? "added" : "new", positionId: ID(77), title: "x" }));
  await page.route(/\/api\/v1\/job-search\/listings\/[^/]+\/dismiss$/, (route) => record(route, { id: "l1" }));
  return calls;
}
const list = (page: Page) => page.getByRole("list", { name: "Your positions" });
const filled = (page: Page) => page.getByRole("main").locator(".btn-primary:visible");

test.describe("One Jobs list", () => {
  test("rows from every source: tags, the red dot, kind chips only for a kind that is known, every row opens", async ({ page }) => {
    await stand(page, () => ({
      items: [leadRow(1, { kindOfJob: "vendor" }), listingRow(2), row(3, { kindOfJob: "direct", hasTailored: true, hasReply: true }), row(4, { source: "email", sourceLabel: "Dana Lee" })],
      counts: { all: 4, search: 1, email: 2, saved: 2, closed: 0 },
    }));
    await page.goto(PATH.jobs);
    const rows = list(page).getByRole("listitem");
    await expect(rows).toHaveCount(4);
    await expect(rows.nth(0).getByTestId("job-source")).toHaveText("Email · Dana Lee");
    await expect(rows.nth(0)).toContainText("New:"); // the red dot has words for a screen reader
    await expect(rows.nth(1).getByTestId("job-source")).toHaveText("Search · LinkedIn");
    await expect(rows.nth(2).getByTestId("job-source")).toHaveText("Pasted");
    await expect(rows.nth(2)).toContainText("Resume tailored");
    await expect(rows.nth(2)).toContainText("Reply written");
    await expect(rows.nth(3)).not.toContainText("New:");
    // Kind chips: only the kinds some row has; a row with no kind shows none.
    const kinds = page.getByRole("group", { name: "Kind of job" });
    await expect(kinds.getByRole("button")).toHaveText(["Direct employer", "Vendor"]);
    await expect(rows.nth(1).getByTestId("job-kind")).toHaveCount(0);
    // The filters and their counts.
    await expect(page.getByRole("group", { name: "Show" }).getByRole("button")).toHaveText([/^All\s*4/, /^Search\s*1/, /^Email\s*2/, /^Saved\s*2/, /^Closed\s*0/]);
    // Every row opens something: a job, a search result's page, or (a job email) the job once it is added.
    await expect(rows.nth(2).getByRole("link", { name: /Example role 3/ })).toHaveAttribute("href", `/jobs/${ID(3)}`);
    await expect(rows.nth(1).getByRole("link", { name: /Search role 2/ })).toHaveAttribute("href", "/jobs/search/l2");
    await expect(filled(page)).toHaveCount(1);
    await expectNoA11yViolations(page);
  });

  test("no known kind: no kind chips at all", async ({ page }) => {
    await stand(page, () => ({ items: [row(1), row(2)] }));
    await page.goto(PATH.jobs);
    await expect(list(page).getByRole("listitem")).toHaveCount(2);
    await expect(page.getByRole("group", { name: "Kind of job" })).toHaveCount(0);
  });

  test("a job email opens as a job: it is added, then its page opens", async ({ page }) => {
    const calls = await stand(page, () => ({ items: [leadRow(1)] }));
    await page.goto(PATH.jobs);
    await list(page).getByRole("button", { name: /Email role 1/ }).first().click();
    await expect(page).toHaveURL(new RegExp(`/jobs/${ID(77)}$`));
    expect(calls.other.map((c) => `${c.method} ${c.path.split("/").pop()}`)).toEqual(["POST add"]);
  });

  test("filters and kind chips ask the server and say what is pressed", async ({ page }) => {
    const calls = await stand(page, (q) => ({ items: q.get("filter") === "saved" ? [row(1)] : [row(1), row(2, { kindOfJob: "vendor" }), row(3, { stage: "closed" })], counts: { all: 3, search: 0, email: 0, saved: 2, closed: 1 } }));
    await page.goto(PATH.jobs);
    await expect(page.getByTestId("filter-all")).toHaveAttribute("aria-pressed", "true");
    await page.getByTestId("filter-saved").click();
    await expect(page.getByTestId("filter-saved")).toHaveAttribute("aria-pressed", "true");
    await expect(list(page).getByRole("listitem")).toHaveCount(1);
    expect(calls.jobs.at(-1)!.get("filter")).toBe("saved");
    await page.getByTestId("filter-all").click();
    await page.getByTestId("kind-vendor").click();
    await expect(page.getByTestId("kind-vendor")).toHaveAttribute("aria-pressed", "true");
    expect(calls.jobs.at(-1)!.get("kind")).toBe("vendor");
    expect(calls.jobs.at(-1)!.get("filter")).toBeNull();
    await expectNoA11yViolations(page);
  });

  test("a stage is changed on the row (2 clicks) and the list is read again", async ({ page }) => {
    let reads = 0;
    const calls = await stand(page, () => (++reads > 1 ? { items: [row(1, { stage: "applied", pipeline: "applied" })] } : { items: [row(1)] }));
    await page.goto(PATH.jobs);
    const select = page.getByRole("combobox", { name: "Status of Example role 1" });
    await expect(select).toHaveValue("saved");
    await select.selectOption("applied");
    await expect.poll(() => calls.other.map((c) => `${c.method} ${c.path.split("/").pop()}`)).toEqual(["PUT stage"]);
    await expect(select).toHaveValue("applied");
    expect(reads).toBeGreaterThan(1);
  });

  test("Delete then Undo: nothing is sent, the row comes back where it was", async ({ page }) => {
    await page.clock.install();
    const calls = await stand(page, () => ({ items: [row(1), row(2), row(3)] }));
    await page.goto(PATH.jobs);
    const rows = list(page).getByRole("listitem");
    await expect(rows).toHaveCount(3);
    await rows.nth(1).getByRole("button", { name: /^Delete Example role 2/ }).click(); // click 1
    await expect(rows).toHaveCount(2);
    await expect(page.getByText("“Example role 2” was deleted.")).toBeVisible();
    await expectNoA11yViolations(page);
    await page.getByTestId("job-undo").click();
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(1)).toContainText("Example role 2");
    await page.clock.fastForward(10_000);
    expect(calls.other.filter((c) => c.method === "DELETE")).toEqual([]);
  });

  test("Delete without Undo: the DELETE is sent after the window, once, keeping the resumes", async ({ page }) => {
    await page.clock.install();
    const calls = await stand(page, () => ({ items: [row(1), row(2)] }));
    await page.goto(PATH.jobs);
    await list(page).getByRole("listitem").first().getByRole("button", { name: /^Delete/ }).click();
    await page.clock.fastForward(3000);
    expect(calls.other.filter((c) => c.method === "DELETE")).toEqual([]);
    await page.clock.fastForward(4000);
    await expect.poll(() => calls.other.filter((c) => c.method === "DELETE").map((c) => c.path)).toEqual([`/positions/${ID(1)}`]);
    await expect(page.getByTestId("job-undo")).toHaveCount(0);
    expect(calls.other.filter((c) => c.method === "DELETE").map((c) => c.search)).toEqual([""]); // the resumes are kept unless asked
  });

  test("a job with resumes: Delete says they are kept; 'Delete the resumes too' sends the delete with them, after the window; Undo still undoes", async ({ page }) => {
    await page.clock.install();
    const calls = await stand(page, () => ({ items: [row(1), row(2)] }));
    await page.goto(PATH.jobs);
    const first = () => list(page).getByRole("listitem").first();
    // Kept: the line says so, a job with no resumes offers no second choice.
    await first().getByRole("button", { name: /^Delete/ }).click();
    await expect(page.getByText("“Example role 1” was deleted. Its 3 resumes are kept.")).toBeVisible();
    await expectNoA11yViolations(page);
    // Chosen: the line changes, the window keeps running, and the DELETE carries resumes=true once.
    await page.getByTestId("job-delete-resumes").click();
    await expect(page.getByText("“Example role 1” was deleted with its 3 resumes.")).toBeVisible();
    await expect(page.getByTestId("job-delete-resumes")).toHaveCount(0);
    await page.clock.fastForward(3000);
    expect(calls.other.filter((c) => c.method === "DELETE")).toEqual([]);
    await page.clock.fastForward(4000);
    await expect.poll(() => calls.other.filter((c) => c.method === "DELETE").map((c) => c.path + c.search)).toEqual([`/positions/${ID(1)}?resumes=true`]);
    // A job with no resumes has no second choice.
    await first().getByRole("button", { name: /^Delete/ }).click();
    await expect(page.getByTestId("job-delete-resumes")).toHaveCount(0);
    await page.getByTestId("job-undo").click();
    await expect(list(page).getByRole("listitem")).toHaveCount(1);
  });

  test("choosing the resumes too and then Undo sends nothing; leaving the page sends the delete with the resumes", async ({ page }) => {
    const calls = await stand(page, () => ({ items: [row(1)] }));
    await page.goto(PATH.jobs);
    const del = () => list(page).getByRole("listitem").first().getByRole("button", { name: /^Delete/ });
    await del().click();
    await page.getByTestId("job-delete-resumes").click();
    await page.getByTestId("job-undo").click();
    await expect(list(page).getByRole("listitem")).toHaveCount(1);
    await del().click();
    await expect(page.getByTestId("job-delete-resumes")).toBeVisible(); // a new delete starts from keeping them
    expect(calls.other.filter((c) => c.method === "DELETE")).toEqual([]);
    await page.getByTestId("job-delete-resumes").click();
    await page.getByRole("link", { name: "Prepare for an interview" }).click(); // another page of the app, well inside the Undo window
    await expect.poll(() => calls.other.filter((c) => c.method === "DELETE").map((c) => c.path + c.search)).toEqual([`/positions/${ID(1)}?resumes=true`]);
  });

  test("leaving the page sends a delete that was waiting, so it is not lost", async ({ page }) => {
    await page.clock.install();
    const calls = await stand(page, () => ({ items: [row(1), row(2)] }));
    await page.goto(PATH.jobs);
    await list(page).getByRole("listitem").first().getByRole("button", { name: /^Delete/ }).click();
    expect(calls.other.filter((c) => c.method === "DELETE")).toEqual([]);
    await page.getByRole("link", { name: "Prepare for an interview" }).click(); // another page of the app, well inside the Undo window
    await expect.poll(() => calls.other.filter((c) => c.method === "DELETE").length).toBe(1);
  });

  test("a delete the server refuses puts the row back and says why", async ({ page }) => {
    await page.clock.install();
    await stand(page, () => ({ items: [row(1)] }));
    await page.route(/\/api\/v1\/positions\/[0-9a-f-]{36}(\?.*)?$/, (route) => (route.request().method() === "DELETE" ? route.fulfill({ status: 409, contentType: "application/problem+json", json: { status: 409, code: "conflict", title: "Could not delete." } }) : route.fallback()));
    await page.goto(PATH.jobs);
    await list(page).getByRole("listitem").first().getByRole("button", { name: /^Delete/ }).click();
    await page.clock.fastForward(7000);
    await expect(page.getByRole("alert").filter({ hasText: "could not be deleted" })).toBeVisible();
    await expect(list(page).getByRole("listitem")).toHaveCount(1);
    await expectNoA11yViolations(page);
  });

  test("a job email and a search result are set aside, and Undo brings each back", async ({ page }) => {
    const calls = await stand(page, () => ({ items: [leadRow(1), listingRow(2)] }));
    await page.goto(PATH.jobs);
    const rows = list(page).getByRole("listitem");
    await rows.nth(0).getByRole("button", { name: /^Not for me/ }).click();
    await expect(rows).toHaveCount(1);
    await page.getByTestId("job-undo").click();
    await expect(rows).toHaveCount(2);
    await rows.nth(1).getByRole("button", { name: /^Not for me/ }).click();
    await page.getByTestId("job-undo").click();
    await expect(rows).toHaveCount(2);
    expect(calls.other.map((c) => `${c.method} ${c.path.split("/").slice(-2).join("/")}`)).toEqual(["POST dismiss"].map((x) => x.replace("POST dismiss", `POST ${LEAD(1)}/dismiss`)).concat([`POST ${LEAD(1)}/restore`, "POST l2/dismiss", "DELETE l2/dismiss"]));
  });

  test("100 or more jobs: 50 at a time with Load more, no sideways scroll", async ({ page }) => {
    const all = Array.from({ length: 120 }, (_, i) => row((i % 90) + 1, { key: `position:p${i}`, positionId: ID((i % 90) + 1), title: `Long title ${i} `.repeat(6) }));
    const calls = await stand(page, (q) => {
      const p = Number(q.get("page") ?? 1);
      return { items: all.slice((p - 1) * 50, p * 50), total: 120, page: p, hasMore: p * 50 < 120, counts: { ...zero, all: 120 } };
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(PATH.jobs);
    await expect(list(page).getByRole("listitem")).toHaveCount(50);
    await expect(page.getByText("Showing 50 of 120.")).toBeVisible();
    await page.getByTestId("load-more").click();
    await expect(list(page).getByRole("listitem")).toHaveCount(100);
    await page.getByTestId("load-more").click();
    await expect(list(page).getByRole("listitem")).toHaveCount(120);
    await expect(page.getByTestId("load-more")).toHaveCount(0);
    expect(calls.jobs.map((q) => q.get("page"))).toEqual([null, "2", "3"]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    await expectNoA11yViolations(page);
  });

  test("empty: one empty state, its action is Search, and the page still has one filled button", async ({ page }) => {
    await stand(page, () => ({ items: [], counts: zero }));
    await page.route("**/api/v1/job-search/defaults", (route) => route.fulfill({ json: { configured: true, keywords: "", location: "", skillWords: "", searchesLeftToday: 15, skills: 0 } }));
    await page.goto(PATH.jobs);
    const empty = page.getByTestId("jobs-empty");
    await expect(empty).toContainText("No jobs yet");
    await expect(filled(page)).toHaveCount(1);
    await expectNoA11yViolations(page);
    await empty.getByTestId("empty-search").click();
    await expect(page.getByRole("tab", { name: "Search", selected: true })).toBeVisible();
  });

  test("phone: filters, rows and their buttons are 44px high, and a delete is 2 taps", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await stand(page, () => ({ items: [leadRow(1), row(2)], counts: { all: 2, search: 0, email: 1, saved: 1, closed: 0 } }));
    await page.goto(PATH.jobs);
    for (const el of [page.getByTestId("filter-all"), page.getByTestId("tailor-draft"), page.getByTestId("job-remove").first(), page.getByRole("combobox", { name: "Status of Example role 2" })]) {
      expect((await el.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    await expectNoA11yViolations(page);
  });
});

test.describe("The search sheet", () => {
  const defaults = { configured: true, keywords: "Platform engineer", location: "Remote", skillWords: "C#", searchesLeftToday: 15, skills: 4 };
  test("Search jobs opens a sheet with Paste a job and Search; Esc closes it and the focus returns to the button", async ({ page }) => {
    await stand(page, () => ({ items: [row(1)] }));
    await page.route("**/api/v1/job-search/defaults", (route) => route.fulfill({ json: defaults }));
    await page.route("**/api/v1/job-search?*", (route) => route.fulfill({ json: { configured: true, items: [], fromKept: false, fetchedAt: new Date().toISOString(), searchesLeftToday: 14, page: 1, hasMore: false, skillsCompared: 4, type: "all", typeCounts: { all: 0, fulltime: 0, contract: 0, parttime: 0, internship: 0 } } }));
    await page.goto(PATH.jobs);
    const opener = page.getByTestId("open-search-sheet");
    await opener.click();
    const sheet = page.getByRole("complementary", { name: "Tailor a resume to a job" });
    await expect(sheet.getByRole("tablist", { name: "Add a job" }).getByRole("tab")).toHaveText(["Paste a job", "Search"]);
    await expect(sheet.getByRole("tab", { name: "Search" })).toHaveAttribute("aria-selected", "true");
    await expect(sheet.getByRole("tabpanel", { name: "Search" }).getByLabel("Job title")).toBeVisible();
    await expect(page).toHaveURL(/#search$/);
    await expectNoA11yViolations(page);
    await sheet.getByRole("tab", { name: "Paste a job" }).click();
    await expect(sheet.getByRole("heading", { name: "Tailor a resume to a job" })).toBeVisible();
    await sheet.getByRole("tab", { name: "Search" }).click();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(opener).toBeFocused();
  });

  test("Tailor a resume still opens the paste form; #search opens the search; the full Search page is still there", async ({ page, request }) => {
    await stand(page, () => ({ items: [row(1)] }));
    await page.goto(PATH.jobsTailor);
    await expect(page.getByRole("tab", { name: "Paste a job", selected: true })).toBeVisible();
    await page.goto(PATH.jobs + "#search");
    await page.reload();
    await expect(page.getByRole("tab", { name: "Search", selected: true })).toBeVisible();
    await page.goto(PATH.findJobs);
    await expect(page.getByRole("heading", { level: 1, name: "Search jobs" })).toBeVisible();
    expect((await request.get("/find-jobs", { maxRedirects: 0 })).status()).toBe(308);
    expect((await request.get("/job-emails", { maxRedirects: 0 })).status()).toBe(308);
  });
});

test.describe("Tailor & draft reply", () => {
  const status = (over: Record<string, unknown> = {}) => ({ state: "running", step: "match", stepNumber: 2, steps: 5, positionId: null, errorCode: null, message: null, startedAt: NOW, finishedAt: null, ...over });
  async function mail(page: Page, polls: Record<string, unknown>[], start: { status?: number; body?: unknown } = {}) {
    const seen: string[] = [];
    await page.route(/\/api\/v1\/mail\/leads\/[0-9a-f-]{36}\/prepare-start$/, (route) => {
      seen.push("start");
      return route.fulfill({ status: start.status ?? 202, contentType: (start.status ?? 202) >= 400 ? "application/problem+json" : "application/json", json: (start.body ?? status({ stepNumber: 1, step: "job" })) as object });
    });
    await page.route(/\/api\/v1\/mail\/leads\/[0-9a-f-]{36}\/prepare-status$/, (route) => {
      seen.push("status");
      return route.fulfill({ json: polls.length > 1 ? polls.shift()! : polls[0]! });
    });
    await page.route(/\/api\/v1\/mail\/leads\/[0-9a-f-]{36}\/prepare$/, (route) => {
      seen.push("OLD-PREPARE");
      return route.fulfill({ status: 500, json: {} });
    });
    return seen;
  }

  test("one action on a job email row: the steps are told, then the job opens on its Reply tab; nothing is sent", async ({ page }) => {
    test.slow();
    await stand(page, () => ({ items: [leadRow(1)] }));
    const seen = await mail(page, [status({ stepNumber: 2 }), status({ stepNumber: 4, step: "reply", positionId: ID(77) }), status({ state: "done", stepNumber: 5, step: "draft", positionId: ID(77) })]);
    await page.route(/\/api\/v1\/positions\/[0-9a-f-]{36}\/send$|\/reply\/send$/, (route) => {
      seen.push("SEND");
      return route.fulfill({ status: 500, json: {} });
    });
    await page.goto(PATH.jobs);
    await page.getByTestId("tailor-draft").click(); // click 1
    const progress = page.getByTestId("prepare-status");
    await expect(progress).toContainText("Step 1 of 5");
    await expect(progress).toContainText("Nothing is sent");
    await expect(page.getByTestId("tailor-draft")).toBeDisabled();
    await expectNoA11yViolations(page);
    await expect(progress).toContainText("Step 2 of 5", { timeout: 10_000 });
    await expect(page).toHaveURL(new RegExp(`/jobs/${ID(77)}#reply$`), { timeout: 20_000 });
    expect(seen).not.toContain("SEND");
    expect(seen).not.toContain("OLD-PREPARE");
    expect(seen.filter((s) => s === "start")).toHaveLength(1);
  });

  test("failed: the reason and Try again; a missing resume says to add one", async ({ page }) => {
    await stand(page, () => ({ items: [leadRow(1)] }));
    await mail(page, [status()], { body: status({ state: "failed", errorCode: "base_resume_missing", message: "Upload your resume on your profile first." }) });
    await page.goto(PATH.jobs);
    await page.getByTestId("tailor-draft").click();
    const progress = page.getByTestId("prepare-status");
    await expect(progress).toContainText("The reply was not prepared.");
    await expect(progress).toContainText("Upload your resume on your profile first.");
    await expect(progress.getByRole("link", { name: "Add your resume" })).toHaveAttribute("href", "/me/profile");
    await expect(page.getByTestId("tailor-draft")).toBeEnabled();
    await expectNoA11yViolations(page);
  });

  test("another email is being prepared: said plainly, with Try again", async ({ page }) => {
    await stand(page, () => ({ items: [leadRow(1)] }));
    await mail(page, [status()], { status: 409, body: { status: 409, code: "prepare_busy", title: "Busy." } });
    await page.goto(PATH.jobs);
    await page.getByTestId("tailor-draft").click();
    await expect(page.getByTestId("prepare-status")).toContainText("Another email is being prepared.");
    await expect(page.getByTestId("prepare-status").getByRole("button", { name: /^Try again/ })).toBeVisible();
    await expectNoA11yViolations(page);
  });

  test("a status lost after a restart is said, with a way to start again", async ({ page }) => {
    test.slow();
    await stand(page, () => ({ items: [leadRow(1)] }));
    await mail(page, [status({ state: "idle", stepNumber: 0, step: null })]);
    await page.goto(PATH.jobs);
    await page.getByTestId("tailor-draft").click();
    await expect(page.getByTestId("prepare-status")).toContainText("The preparation was interrupted.", { timeout: 10_000 });
    await expect(page.getByTestId("prepare-status").getByRole("button", { name: /^Start again/ })).toBeVisible();
    await expectNoA11yViolations(page);
  });
});

test.describe("The return prompt", () => {
  const APPLY = "https://careers.example/apply/1";
  const H = { "X-CareerStudio-Client": "web" };
  const made: string[] = [];
  test.afterEach(async ({ request }) => {
    for (const id of made.splice(0)) await request.delete(`/api/v1/positions/${id}`, { headers: H });
  });
  /** A real job, shown with a posting address (and tailored), at the stage asked for; the PUTs to its stage are recorded. */
  async function job(page: Page, request: import("@playwright/test").APIRequestContext, stage: string) {
    const r = await request.post("/api/v1/positions", { headers: H, data: { title: `Return role ${Date.now()}`, clientName: "Contoso Bank", description: "Senior Backend Engineer for a banking client.\nRequirements: C#, ASP.NET Core and SQL Server.\nNice to have: Kubernetes, Terraform." } });
    expect(r.status()).toBe(201);
    const id = ((await r.json()) as { id: string }).id;
    made.push(id);
    if (stage !== "saved") expect((await request.put(`/api/v1/positions/${id}/stage`, { headers: H, data: { stage } })).ok()).toBeTruthy();
    await page.route(new RegExp(`/api/v1/positions/${id}$`), async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const real = await route.fetch();
      await route.fulfill({ response: real, json: { ...(await real.json()), applyUrl: APPLY, source: "LinkedIn" } });
    });
    await page.route(`**/api/v1/positions/${id}/tailoring`, (route) => route.fulfill({ json: { tailoring: { id: ID(60), status: "applied", method: "basic", model: null, createdAt: NOW, changes: [], droppedCount: 0, tailoredResume: { id: ID(61), name: "Tailored" }, warnings: [] }, aiEnabled: false } }));
    const puts: string[] = [];
    page.on("request", (q) => {
      if (q.method() === "PUT" && q.url().endsWith(`/positions/${id}/stage`)) puts.push(q.postData() ?? "");
    });
    await page.route("https://careers.example/**", (route) => route.fulfill({ body: "<html><body>Example</body></html>", contentType: "text/html" }));
    await page.goto(PATH.job(id));
    return { id, puts };
  }
  const returned = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event("focus")));

  test("after Apply opens, coming back asks 'Did you apply?'; Yes moves to Applied only on the click", async ({ page, request }) => {
    const { puts } = await job(page, request, "saved");
    const apply = page.getByTestId("next-step");
    await expect(apply).toContainText("Apply on");
    const popup = page.waitForEvent("popup");
    await apply.click();
    await (await popup).close();
    await returned(page);
    const prompt = page.getByTestId("return-prompt");
    await expect(prompt).toContainText("Did you apply?");
    await expect(prompt.getByRole("button", { name: "I applied another way" })).toBeVisible();
    await expect(filled(page)).toHaveCount(1);
    expect(puts).toEqual([]); // nothing moved yet
    await expectNoA11yViolations(page);
    await prompt.getByRole("button", { name: "Yes, I applied" }).click();
    await expect.poll(() => puts.length).toBe(1);
    await expect(page.getByTestId("stage-applied")).toHaveAttribute("aria-current", "step");
    await expect(page.getByTestId("return-prompt")).toHaveCount(0);
  });

  test("on a phone (390 by 844) the return prompt is on screen with both answers reachable above the bar, and passes axe", async ({ page, request }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const { puts } = await job(page, request, "saved");
    const popup = page.waitForEvent("popup");
    await page.getByTestId("next-step").click();
    await (await popup).close();
    await returned(page);
    const prompt = page.getByTestId("return-prompt");
    await expect(prompt).toContainText("Did you apply?");
    await prompt.scrollIntoViewIfNeeded();
    const bar = await page.locator(".sidebar").boundingBox();
    for (const answer of [prompt.getByRole("button", { name: "Yes, I applied" }), prompt.getByTestId("return-not-yet")]) {
      const box = (await answer.boundingBox())!;
      expect(box.x, "inside the width").toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, "inside the width").toBeLessThanOrEqual(390);
      // (To a hundredth of a pixel: the browser can report 44 as 43.99998.)
      expect(Math.round(box.height * 100) / 100, "a target of at least 44 px").toBeGreaterThanOrEqual(44);
      if (bar && bar.y > 200) expect(box.y + box.height, "above the bar along the bottom").toBeLessThanOrEqual(bar.y);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    await expectNoA11yViolations(page);
    await prompt.getByRole("button", { name: "Yes, I applied" }).click();
    await expect.poll(() => puts.length).toBe(1);
  });

  test("Not yet changes nothing, and the prompt is not asked again in the same visit", async ({ page, request }) => {
    const { puts } = await job(page, request, "saved");
    const popup = page.waitForEvent("popup");
    await page.getByTestId("next-step").click();
    await (await popup).close();
    await returned(page);
    await page.getByTestId("return-not-yet").click();
    await expect(page.getByTestId("return-prompt")).toHaveCount(0);
    await expect(page.getByTestId("next-step")).toContainText("Apply on"); // the card is back as it was
    await returned(page);
    await expect(page.getByTestId("return-prompt")).toHaveCount(0);
    expect(puts).toEqual([]);
    await expect(page.getByTestId("stage-tailored")).toHaveAttribute("aria-current", "step"); // not moved
  });

  test("a job that is already Applied is not asked, and coming back without having opened Apply asks nothing", async ({ page, request }) => {
    await job(page, request, "applied");
    await expect(page.getByTestId("next-card")).toBeVisible();
    await returned(page);
    await expect(page.getByTestId("return-prompt")).toHaveCount(0);
  });

  test("without opening Apply, a return asks nothing", async ({ page, request }) => {
    await job(page, request, "saved");
    await returned(page);
    await expect(page.getByTestId("return-prompt")).toHaveCount(0);
    await expect(page.getByTestId("next-step")).toBeVisible();
  });

  test("the job page's 'Tailor & draft reply' for an email job runs the steps and lands on Reply", async ({ page, request }) => {
    test.slow();
    const r = await request.post("/api/v1/positions", { headers: { "X-CareerStudio-Client": "web" }, data: { title: `Email job ${Date.now()}`, clientName: "Fabrikam", description: "Senior Backend Engineer for a banking client.\nRequirements: C#, ASP.NET Core and SQL Server.\nNice to have: Kubernetes, Terraform." } });
    expect(r.status()).toBe(201);
    const id = ((await r.json()) as { id: string }).id;
    try {
      const email = { leadId: LEAD(5), fromName: "Dana Lee", fromAddress: "dana@fabrikam.example", replyTo: null, subject: "Backend Engineer", receivedAt: NOW, body: "Hi, are you available?", hasDraft: false, preparedAt: null };
      await page.route(new RegExp(`/api/v1/positions/${id}$`), async (route) => {
        const real = await route.fetch();
        await route.fulfill({ response: real, json: { ...(await real.json()), sourceEmail: email } });
      });
      await page.route(`**/api/v1/positions/${id}/tailoring`, (route) => route.fulfill({ json: { tailoring: null, aiEnabled: false } }));
      await page.route(`**/api/v1/positions/${id}/reply`, (route) => (route.request().method() === "GET" ? route.fulfill({ json: { recruiterEmail: null, reply: null, sourceEmail: email } }) : route.fallback()));
      const seen: string[] = [];
      await page.route(/\/mail\/leads\/[0-9a-f-]{36}\/prepare-start$/, (route) => (seen.push("start"), route.fulfill({ status: 202, json: { state: "running", step: "job", stepNumber: 1, steps: 5, positionId: id, errorCode: null, message: null, startedAt: NOW, finishedAt: null } })));
      await page.route(/\/mail\/leads\/[0-9a-f-]{36}\/prepare-status$/, (route) => route.fulfill({ json: { state: "done", step: "draft", stepNumber: 5, steps: 5, positionId: id, errorCode: null, message: null, startedAt: NOW, finishedAt: NOW } }));
      await page.goto(PATH.job(id));
      await expect(page.getByTestId("next-step")).toHaveText("Tailor & draft reply");
      await expect(filled(page)).toHaveCount(1);
      await page.getByTestId("next-step").click(); // click 1
      await expect(page.getByTestId("next-note")).toContainText("Step 1 of 5");
      await expect(page.getByRole("tab", { name: /^Reply/, selected: true })).toBeVisible({ timeout: 15_000 });
      expect(seen).toEqual(["start"]);
    } finally {
      await request.delete(`/api/v1/positions/${id}`, { headers: { "X-CareerStudio-Client": "web" } });
    }
  });
});

// Review fixes (Sprint 04b): each test below fails on the code it was written against.
test.describe("The Jobs list under change", () => {
  const uuid = (i: number) => `00000000-0000-7000-8000-${i.toString(16).padStart(12, "0")}`;
  const deletes = (calls: Calls) => calls.other.filter((c) => c.method === "DELETE");

  test("switching to another browser tab does not send a delete; Undo still works", async ({ page }) => {
    const calls = await stand(page, () => ({ items: [row(1), row(2)] }));
    await page.goto(PATH.jobs);
    await list(page).getByRole("listitem").first().getByRole("button", { name: /^Delete/ }).click();
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.waitForTimeout(700);
    expect(deletes(calls), "hiding the tab is not leaving the page").toEqual([]);
    await page.getByTestId("job-undo").click();
    await expect(list(page).getByRole("listitem")).toHaveCount(2);
    expect(deletes(calls)).toEqual([]);
  });

  test("'Delete the resumes too' does nothing once the DELETE has been sent", async ({ page }) => {
    await page.clock.install();
    const calls = await stand(page, () => ({ items: [row(1), row(2)] }));
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    await page.route(/\/api\/v1\/positions\/[0-9a-f-]{36}(\?.*)?$/, async (route) => {
      if (route.request().method() !== "DELETE") return route.fallback();
      calls.other.push({ method: "DELETE", path: new URL(route.request().url()).pathname.replace("/api/v1", ""), search: new URL(route.request().url()).search });
      await held;
      return route.fulfill({ status: 204 });
    });
    await page.goto(PATH.jobs);
    await list(page).getByRole("listitem").first().getByRole("button", { name: /^Delete/ }).click();
    await page.clock.fastForward(7000);
    await expect.poll(() => deletes(calls).length).toBe(1);
    // The request is in flight: the line must not claim that the resumes go too.
    await page.getByTestId("job-delete-resumes").click();
    await expect(page.getByText("“Example role 1” was deleted. Its 3 resumes are kept.")).toBeVisible();
    release();
    await expect(page.getByTestId("job-undo")).toHaveCount(0);
    expect(deletes(calls).map((c) => c.search)).toEqual([""]);
  });

  const many = (n: number) => Array.from({ length: n }, (_, i) => row(i + 1, { key: `position:p${i}`, positionId: uuid(i + 1), title: `Job number ${i}` }));

  test("Load more after a delete that ran does not skip a job", async ({ page }) => {
    await page.clock.install();
    const all = many(120);
    const calls = await stand(page, (q) => {
      const p = Number(q.get("page") ?? 1);
      return { items: all.slice((p - 1) * 50, p * 50), total: all.length, page: p, hasMore: p * 50 < all.length, counts: { ...zero, all: all.length, saved: all.length } };
    });
    await page.route(/\/api\/v1\/positions\/[0-9a-f-]{36}(\?.*)?$/, (route) => {
      if (route.request().method() !== "DELETE") return route.fallback();
      const id = new URL(route.request().url()).pathname.split("/").pop();
      all.splice(all.findIndex((r) => r.positionId === id), 1);
      calls.other.push({ method: "DELETE", path: `/positions/${id}`, search: "" });
      return route.fulfill({ status: 204 });
    });
    await page.goto(PATH.jobs);
    await expect(list(page).getByRole("listitem")).toHaveCount(50);
    await list(page).getByRole("listitem").first().getByRole("button", { name: /^Delete/ }).click();
    await page.clock.fastForward(7000);
    await expect.poll(() => deletes(calls).length).toBe(1);
    await expect(page.getByTestId("job-undo")).toHaveCount(0);
    await page.getByTestId("load-more").click();
    await expect(list(page).getByRole("listitem")).toHaveCount(100);
    // Every job the server still lists is shown once, in order: job 50 slid up into the first page when job 0 went (it was skipped before).
    const titles = await list(page).getByRole("listitem").locator(".name").allTextContents();
    expect(titles.map((t) => t.trim())).toEqual(all.slice(0, 100).map((r) => r.title));
  });

  test("rows that answer after the filter changed do not join the new list", async ({ page }) => {
    const all = many(120);
    await stand(page, (q) => {
      if (q.get("filter") === "email") return { items: [leadRow(1), leadRow(2)] };
      const p = Number(q.get("page") ?? 1);
      return { items: all.slice((p - 1) * 50, p * 50), total: 120, page: p, hasMore: p * 50 < 120, counts: { ...zero, all: 120, email: 2 } };
    });
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    await page.route(/\/api\/v1\/jobs\?.*page=2/, async (route) => {
      await gate;
      return route.fallback();
    });
    await page.goto(PATH.jobs);
    await expect(list(page).getByRole("listitem")).toHaveCount(50);
    await page.getByTestId("load-more").click(); // the answer is held
    await page.getByTestId("filter-email").click();
    await expect(list(page).getByRole("listitem")).toHaveCount(2);
    release();
    await page.waitForTimeout(700);
    await expect(list(page).getByRole("listitem")).toHaveCount(2);
    await expect(list(page)).not.toContainText("Job number");
  });

  test("a stage change keeps every page that was loaded, and counts stay right while a delete waits", async ({ page }) => {
    const all = many(120);
    await stand(page, (q) => {
      const p = Number(q.get("page") ?? 1);
      return { items: all.slice((p - 1) * 50, p * 50), total: 120, page: p, hasMore: p * 50 < 120, counts: { ...zero, all: 120, saved: 120 } };
    });
    await page.goto(PATH.jobs);
    await page.getByTestId("load-more").click();
    await expect(list(page).getByRole("listitem")).toHaveCount(100);
    await page.getByRole("combobox", { name: "Status of Job number 3", exact: true }).selectOption("applied");
    await expect(page.getByRole("combobox", { name: "Status of Job number 3", exact: true })).toHaveValue("applied");
    await page.waitForTimeout(700);
    await expect(list(page).getByRole("listitem"), "the list does not fall back to its first 50").toHaveCount(100);
    // A delete waits (server still counts it): a change after it must not bring the count back up.
    await list(page).getByRole("listitem").first().getByRole("button", { name: /^Delete/ }).click();
    await expect(page.getByTestId("filter-all")).toContainText("119");
    await page.getByRole("combobox", { name: "Status of Job number 4", exact: true }).selectOption("applied");
    await page.waitForTimeout(700);
    await expect(page.getByTestId("filter-all")).toContainText("119");
    await expect(page.getByText("Showing 99 of 119.")).toBeVisible();
  });

  test("a stage change while Load more is running waits for it, then reads every loaded page again: no page is skipped or read twice over", async ({ page }) => {
    const all = many(120);
    const calls = await stand(page, (q) => {
      const p = Number(q.get("page") ?? 1);
      return { items: all.slice((p - 1) * 50, p * 50), total: 120, page: p, hasMore: p * 50 < 120, counts: { ...zero, all: 120, saved: 120 } };
    });
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    await page.route(/\/api\/v1\/jobs\?.*page=2/, async (route) => {
      await gate;
      return route.fallback();
    });
    await page.goto(PATH.jobs);
    await expect(list(page).getByRole("listitem")).toHaveCount(50);
    await page.getByTestId("load-more").click(); // page 2 is on its way, and held
    await page.getByRole("combobox", { name: "Status of Job number 3", exact: true }).selectOption("applied");
    await page.waitForTimeout(500);
    // The re-read after the stage change did not start beside Load more: only the first page has been asked for (the second is held at the gate).
    expect(calls.jobs.map((q) => q.get("page") ?? "1")).toEqual(["1"]);
    release();
    await expect(list(page).getByRole("listitem")).toHaveCount(100);
    await expect.poll(() => calls.jobs.map((q) => q.get("page") ?? "1").join(",")).toBe("1,2,1,2");
    const titles = await list(page).getByRole("listitem").locator(".name").allTextContents();
    expect(titles.map((t) => t.trim())).toEqual(all.slice(0, 100).map((r) => r.title));
    await page.getByTestId("load-more").click();
    await expect(list(page).getByRole("listitem")).toHaveCount(120);
  });

  test("a reply that finishes while the person is typing does not open over it; 'Open the reply' is offered", async ({ page }) => {
    test.slow();
    await stand(page, () => ({ items: [leadRow(1)] }));
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const running = { state: "running", step: "match", stepNumber: 2, steps: 5, positionId: null, errorCode: null, message: null, startedAt: NOW, finishedAt: null };
    await page.route(/\/api\/v1\/mail\/leads\/[0-9a-f-]{36}\/prepare-start$/, (route) => route.fulfill({ status: 202, json: { ...running, stepNumber: 1, step: "job" } }));
    await page.route(/\/api\/v1\/mail\/leads\/[0-9a-f-]{36}\/prepare-status$/, async (route) => {
      await gate;
      return route.fulfill({ json: { ...running, state: "done", step: "draft", stepNumber: 5, positionId: ID(77), finishedAt: NOW } });
    });
    await page.route("**/api/v1/job-search/defaults", (route) => route.fulfill({ json: { configured: true, keywords: "", location: "", skillWords: "", searchesLeftToday: 15, skills: 0 } }));
    await page.goto(PATH.jobs);
    await page.getByTestId("tailor-draft").click();
    await expect(page.getByTestId("prepare-status")).toContainText("Step 1 of 5");
    await page.getByTestId("open-search-sheet").click();
    const sheet = page.getByRole("complementary", { name: "Tailor a resume to a job" });
    await sheet.getByRole("tabpanel", { name: "Search" }).getByLabel("Job title").fill("Platform engineer");
    release();
    await page.waitForTimeout(3500);
    await expect(page).toHaveURL(/\/jobs#search$|\/jobs$/);
    await expect(sheet.getByRole("tabpanel", { name: "Search" }).getByLabel("Job title")).toHaveValue("Platform engineer");
    await expect(page.getByTestId("open-reply")).toHaveAttribute("href", `/jobs/${ID(77)}#reply`);
  });
});

test("B5: a read queued behind Load more with the old filter does not join the new list", async ({ page }) => {
  const zeroes = { all: 120, search: 0, email: 0, saved: 120, closed: 0 };
  const all = Array.from({ length: 120 }, (_, i) => row(i + 1, { key: `position:p${i}`, positionId: `00000000-0000-7000-8000-${String(i + 1).padStart(12, "0")}`, title: `Job number ${i}` }));
  const savedOnly = [row(900, { title: "Only in the new filter" })];
  await stand(page, (q) => {
    if (q.get("filter") === "closed") return { items: savedOnly, total: 1, counts: { ...zeroes } };
    const p = Number(q.get("page") ?? 1);
    return { items: all.slice((p - 1) * 50, p * 50), total: 120, page: p, hasMore: p * 50 < 120, counts: { ...zeroes } };
  });
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  await page.route(/\/api\/v1\/jobs\?(?!.*filter=).*page=2/, async (route) => {
    await gate;
    return route.fallback();
  });
  await page.goto(PATH.jobs);
  await expect(list(page).getByRole("listitem")).toHaveCount(50);
  await page.getByTestId("load-more").click(); // page 2 of the old list, held
  await page.getByRole("combobox", { name: "Status of Job number 3", exact: true }).selectOption("applied"); // a re-read of the old list, queued behind it
  await page.getByTestId("filter-closed").click();
  await expect(list(page).getByRole("listitem")).toHaveCount(1);
  release();
  await page.waitForTimeout(1500);
  await expect(list(page).getByRole("listitem")).toHaveCount(1);
  await expect(list(page)).toContainText("Only in the new filter");
});
