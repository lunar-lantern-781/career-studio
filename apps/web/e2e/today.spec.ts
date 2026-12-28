import { expect, test, type Page } from "./fixtures";
import { expectNoA11yViolations } from "./helpers";
import { PATH, AT, barLink } from "./routes";

// Sprint 04, stories 3 and 4: Today (what needs the person, what is new) and the phone cuts (Jobs > Search folds to one line; the people pages
// lead with their main action). The server's answers are stood in for where the test must decide them; the sign-in is the real worker account.
const SHOTS = process.env.LOOK_SHOTS;
const headers = { "X-CareerStudio-Client": "web" };
const ID = (n: number) => `00000000-0000-7000-8000-0000000000${n.toString().padStart(2, "0")}`;
const job = (n: number, stage: string, over: Record<string, unknown> = {}) => ({ stage, tailoredCount: stage === "saved" && n === 1 ? 0 : 1, hasPrep: false, hasReply: false, id: ID(n), title: `Example role ${n}`, clientName: "Contoso Bank", createdAt: new Date().toISOString(), analysis: null, ...over });
const lead = (n: number, over: Record<string, unknown> = {}) => ({
  id: `00000000-0000-7000-8000-00000000e0${n.toString().padStart(2, "0")}`, source: "forward", fromName: "Dana Lee", fromAddress: "dana@fabrikam-staffing.example", subject: `Requirement ${n}`, receivedAt: new Date().toISOString(),
  title: `Email role ${n}`, company: "Fabrikam", location: "Austin, TX", terms: "Contract, 12 months", status: "new", positionId: null, method: "ai", matchedSkills: ["C#"], topStrengthsNamed: 1, preparedAt: null, hasDraft: false, prepNotes: [], ...over,
});
const listing = (id: string, title: string) => ({ id, title, company: "Woodgrove Bank", location: "Chicago, IL", remote: false, postedAt: new Date().toISOString(), source: "LinkedIn", applyUrl: null, description: "Build services in C#. ".repeat(6), employmentType: "FULLTIME", salary: null, matchedSkills: ["C#", "Azure"], matchedTopStrengths: 0, sources: ["LinkedIn"], categories: ["linkedin"] });
const latest = (items: unknown[]) => ({ configured: true, canSearch: true, items, fetchedAt: new Date().toISOString(), searchesLeftToday: 14, total: items.length });
const todayBody = (needs: number, listings = 0, emails = 0) => ({ needsYou: { total: needs, interviews: 0, followUps: 0, toTailor: needs, repliesToWrite: 0 }, newJobs: { total: listings + emails, listings, emails } });

/** A signed-in account that has said what it does, has a resume and a job: the page is Today, not the set-up. */
async function ready(page: Page, o: { jobs: unknown[]; leads?: unknown[]; listings?: unknown[]; today: ReturnType<typeof todayBody>; gmail?: "connected" | "off"; check?: "ok" | "fail" }) {
  // The mail status (the tool row's Check my email / Connect Gmail) and the check itself, stood in for.
  const mailCalls: string[] = [];
  let failNext = o.check === "fail";
  await page.route("**/api/v1/mail", (route) =>
    route.fulfill({ json: { forwardAddress: null, forwardConfirm: null, gmail: { available: true, connected: (o.gmail ?? "connected") === "connected", address: "avery@example.com", checkedAt: new Date(Date.now() - 20 * 60_000).toISOString(), problem: null, canDraft: true }, digest: { on: false, hour: 8, timeZone: "UTC" }, canEmail: false, newCount: 0, readByAi: false } }),
  );
  await page.route("**/api/v1/mail/check", (route) => {
    mailCalls.push(route.request().method());
    if (failNext) {
      failNext = false;
      return route.fulfill({ status: 503, json: { title: "Gmail did not answer." } });
    }
    return route.fulfill({ json: { checked: 3, found: 1 } });
  });
  await page.route("**/api/v1/profile", async (route) => {
    const real = await route.fetch();
    const body = (await real.json()) as Record<string, unknown>;
    await route.fulfill({ response: real, json: { ...body, fullName: "Avery Example", currentTitle: "Backend engineer", baseResume: { id: ID(90), name: "Avery base", updatedAt: new Date().toISOString() } } });
  });
  await page.route("**/api/v1/positions", (route) => route.fulfill({ json: { items: o.jobs, aiEnabled: false } }));
  await page.route("**/api/v1/network/reminders**", (route) => route.fulfill({ json: { items: [] } }));
  await page.route("**/api/v1/today**", (route) => route.fulfill({ json: o.today }));
  await page.route("**/api/v1/job-search/latest", (route) => route.fulfill({ json: latest(o.listings ?? []) }));
  const calls: { method: string; path: string }[] = [];
  const leads = (o.leads ?? []) as ReturnType<typeof lead>[];
  await page.route("**/api/v1/mail/leads**", (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/v1/mail", "");
    calls.push({ method: request.method(), path });
    const one = leads.find((l) => path.startsWith(`/leads/${l.id}`));
    if (request.method() === "GET" && path === "/leads") return route.fulfill({ json: { items: leads } });
    if (request.method() === "POST" && one && path.endsWith("/dismiss")) return route.fulfill({ json: Object.assign(one, { status: "dismissed" }) });
    if (request.method() === "POST" && one && path.endsWith("/restore")) return route.fulfill({ json: Object.assign(one, { status: "new" }) });
    if (request.method() === "POST" && one && path.endsWith("/add")) return route.fulfill({ json: Object.assign(one, { status: "added", positionId: ID(77) }) });
    return route.fulfill({ status: 404, json: {} });
  });
  await page.route("**/api/v1/job-search/listings/*/dismiss", (route) => {
    calls.push({ method: route.request().method(), path: new URL(route.request().url()).pathname });
    return route.fulfill({ json: listing("l1", "x") });
  });
  return Object.assign(calls, { mailCalls });
}

test.describe("Today", () => {
  test("the bar's count is the server's, and the page says the same", async ({ page }) => {
    await ready(page, { jobs: [job(1, "saved"), job(2, "saved")], today: todayBody(1) });
    await page.goto(PATH.today);
    await expect(page.getByRole("heading", { level: 1, name: /^Good (morning|afternoon|evening), Avery$/ })).toBeVisible();
    await expect(barLink(page, "today")).toHaveAttribute("data-count", "1");
    await expect(barLink(page, "today")).toHaveAccessibleName("Today, 1 needs you");
    await expect(page.getByText("One thing needs you")).toBeVisible();
    // The strip counts real jobs per step: one saved, one tailored.
    const stages = page.getByRole("navigation", { name: "Your applications" }).getByRole("link");
    await expect(stages).toHaveText([/^1\s*Saved/, /^1\s*Tailored/, /^0\s*Applied/, /^0\s*Interviewing/, /^0\s*Offer/]);
    await expect(page.getByRole("main").locator(".btn-primary")).toHaveCount(1);
  });

  test("new job emails and listings are under New for you; Not for me sets one aside and Undo brings it back", async ({ page }) => {
    const calls = await ready(page, { jobs: [job(3, "applied")], leads: [lead(1), lead(2)], listings: [listing("l1", "Backend Engineer 1")], today: todayBody(0, 1, 2) });
    await page.goto(PATH.today);
    const fresh = page.getByRole("region", { name: "New for you" });
    const emails = fresh.getByRole("list", { name: "New job emails" }).getByRole("listitem");
    await expect(emails).toHaveCount(2);
    await expect(emails.nth(0)).toContainText("Email · Dana Lee");
    await expect(fresh.getByRole("list", { name: "New jobs for you" }).getByRole("listitem")).toHaveCount(1);
    // Nothing waits, so the one filled button is the first new job's.
    await expect(page.getByRole("main").locator(".btn-primary")).toHaveCount(1);
    await expect(emails.nth(0).getByRole("button", { name: /^Open the job/ })).toHaveClass(/btn-primary/);

    await fresh.getByRole("button", { name: "Not for me: Backend Engineer 1" }).click();
    await expect(fresh.getByRole("list", { name: "New jobs for you" })).toHaveCount(0);
    await expect(fresh.getByText("Backend Engineer 1 is set aside.")).toBeVisible();
    await fresh.getByRole("button", { name: "Undo" }).click();
    await expect(fresh.getByRole("list", { name: "New jobs for you" }).getByRole("listitem")).toHaveCount(1);
    expect(calls.filter((c) => c.path.endsWith("/dismiss")).map((c) => c.method)).toEqual(["POST", "DELETE"]);

    await emails.nth(1).getByRole("button", { name: "Not for me: Email role 2" }).click();
    await expect(emails).toHaveCount(1);
    await fresh.getByRole("button", { name: "Undo" }).click();
    await expect(emails).toHaveCount(2);
    expect(calls.filter((c) => c.path.endsWith("/leads/00000000-0000-7000-8000-00000000e002/dismiss") || c.path.endsWith("/restore")).map((c) => c.path.split("/").pop())).toEqual(["dismiss", "restore"]);
    await expectNoA11yViolations(page);
  });

  test("New for you shows six at most, shared by emails and listings; the rest are one press away", async ({ page }) => {
    const leads = Array.from({ length: 9 }, (_, i) => lead(i + 1));
    const listings = Array.from({ length: 5 }, (_, i) => listing(`l${i + 1}`, `Backend Engineer ${i + 1}`));
    await ready(page, { jobs: [job(3, "applied")], leads, listings, today: todayBody(0, 5, 9) });
    await page.goto(PATH.today);
    const fresh = page.getByRole("region", { name: "New for you" });
    const emails = fresh.getByRole("list", { name: "New job emails" }).getByRole("listitem");
    const found = fresh.getByRole("list", { name: "New jobs for you" }).getByRole("listitem");
    await expect(emails).toHaveCount(3);
    await expect(found).toHaveCount(3);
    await expect(fresh.getByRole("link", { name: "See all 5 in Search jobs" })).toHaveAttribute("href", PATH.findJobs);
    await expect(fresh.getByRole("link", { name: "See all 9 from your email" })).toHaveAttribute("href", "/jobs#email");
    // One set aside: the next takes its place.
    await fresh.getByRole("button", { name: "Not for me: Backend Engineer 1", exact: true }).click();
    await expect(found).toHaveCount(3);
    await expect(found.nth(2)).toContainText("Backend Engineer 4");
    await expectNoA11yViolations(page);
  });

  test("an email job opens its job page in one click (it is saved the moment it is acted on)", async ({ page }) => {
    const calls = await ready(page, { jobs: [job(3, "applied")], leads: [lead(1)], today: todayBody(0, 0, 1) });
    await page.goto(PATH.today);
    await page.getByRole("button", { name: /^Open the job Email role 1/ }).click();
    await expect(page).toHaveURL(new RegExp(`/jobs/${ID(77)}$`));
    expect(calls.filter((c) => c.method === "POST").map((c) => c.path.split("/").pop())).toEqual(["add"]);
  });

  test("with nothing waiting and nothing new there is one empty state and its one action, the filled Search jobs", async ({ page }) => {
    await ready(page, { jobs: [job(3, "applied")], today: todayBody(0) });
    await page.goto(PATH.today);
    await expect(page.getByText("Nothing waits for you today", { exact: false }).first()).toBeVisible();
    const filled = page.getByRole("main").locator(".btn-primary");
    await expect(filled).toHaveCount(1);
    // Search jobs is that one filled button: there is no separate Find jobs.
    await expect(filled).toHaveText("Search jobs");
    await expect(filled).toHaveAttribute("href", PATH.findJobs);
    await expect(page.getByRole("link", { name: "Find jobs", exact: true })).toHaveCount(0);
    await expectNoA11yViolations(page);
  });

  test("the three tools are in the first screen, outlined, with 44px targets (phone and desktop)", async ({ page }) => {
    for (const size of [{ width: 390, height: 844 }, { width: 1360, height: 900 }]) {
      await page.setViewportSize(size);
      await ready(page, { jobs: [job(1, "saved")], leads: [lead(1)], today: todayBody(1, 0, 1) });
      await page.goto(PATH.today);
      const tools = page.getByRole("group", { name: "Start something" });
      for (const id of ["tool-tailor", "tool-search", "tool-email"]) {
        const tool = tools.getByTestId(id);
        await expect(tool).toBeInViewport({ ratio: 1 });
        const box = (await tool.boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
      }
      await expect(tools.getByTestId("tool-tailor")).toHaveText("Tailor a resume");
      await expect(tools.getByTestId("tool-tailor")).toHaveAttribute("href", "/jobs#tailor");
      await expect(tools.getByTestId("tool-search")).toHaveAttribute("href", PATH.findJobs);
      await expect(tools.getByTestId("tool-email")).toContainText("Check my email");
      await expect(tools.getByTestId("tool-email")).toContainText("20 min ago");
      // Outlined: the one filled button is still the top need's.
      await expect(page.getByRole("main").locator(".btn-primary")).toHaveCount(1);
      await expect(tools.locator(".btn-primary")).toHaveCount(0);
      await page.unrouteAll({ behavior: "ignoreErrors" });
    }
  });

  test("when Gmail is not connected the slot says Connect Gmail and goes to Me > Email", async ({ page }) => {
    await ready(page, { jobs: [job(1, "saved")], today: todayBody(1), gmail: "off" });
    await page.goto(PATH.today);
    const tool = page.getByTestId("tool-email");
    await expect(tool).toContainText("Connect Gmail");
    await expect(page.getByText("Check my email")).toHaveCount(0);
    await expect(tool).toHaveAttribute("href", /\/me\/email$/);
    await expectNoA11yViolations(page);
    await tool.click();
    await expect(page).toHaveURL(/\/me\/email/);
  });

  test("Check my email runs the check in place; a failure says why and Retry runs it again", async ({ page }) => {
    const calls = await ready(page, { jobs: [job(1, "saved")], today: todayBody(1), check: "fail" });
    await page.goto(PATH.today);
    await page.getByTestId("tool-email").click();
    const status = page.getByRole("group", { name: "Start something" }).locator("xpath=following-sibling::*[@role='status']");
    await expect(status.getByRole("button", { name: "Retry" })).toBeVisible();
    await expect(page.getByTestId("tool-email")).toContainText("Not checked");
    await expectNoA11yViolations(page);
    await status.getByRole("button", { name: "Retry" }).click();
    await expect(page.getByTestId("tool-email")).toContainText("Checked just now");
    await expect(status).toContainText("1 new job email found");
    await expect(page).toHaveURL(new RegExp(`${PATH.today}$`));
    expect(calls.mailCalls).toEqual(["POST", "POST"]);
    await expect(page.getByRole("main").locator(".btn-primary")).toHaveCount(1);
  });

  test("Tailor a resume and Search jobs open the tailor start and the search", async ({ page }) => {
    await ready(page, { jobs: [job(1, "saved")], today: todayBody(1) });
    await page.goto(PATH.today);
    await page.getByTestId("tool-tailor").click();
    await expect(page).toHaveURL(/\/jobs#tailor$/);
    await page.goBack();
    await page.getByTestId("tool-search").click();
    await expect(page).toHaveURL(new RegExp(`${PATH.findJobs}$`));
  });

  for (const scheme of ["light", "dark"] as const) {
    for (const [name, size] of [["desktop", { width: 1360, height: 900 }], ["phone", { width: 390, height: 844 }]] as const) {
      test(`axe: Today with the tool row filled on an empty Today, ${scheme}, ${name}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize(size);
        await ready(page, { jobs: [job(3, "applied")], today: todayBody(0) });
        await page.goto(PATH.today);
        await expect(page.getByTestId("tool-search")).toHaveClass(/btn-primary/);
        await expect(page.getByRole("main").locator(".btn-primary")).toHaveCount(1);
        await expect(page.getByTestId("tool-search")).toBeInViewport({ ratio: 1 });
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/today-tools-empty-${scheme}-${name}.png` });
        await expectNoA11yViolations(page);
      });
    }
  }

  for (const scheme of ["light", "dark"] as const) {
    for (const [name, size] of [["desktop", { width: 1360, height: 900 }], ["phone", { width: 390, height: 844 }]] as const) {
      test(`axe and the fold: Today, ${scheme}, ${name}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize(size);
        await ready(page, { jobs: [job(1, "saved"), job(4, "interviewing"), job(3, "applied")], leads: [lead(1)], listings: [listing("l1", "Backend Engineer 1")], today: todayBody(2, 1, 1) });
        await page.goto(PATH.today);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(page.getByRole("list", { name: "Things that need you" }).getByRole("listitem").first()).toBeVisible();
        await expect(page.getByRole("main").locator(".btn-primary")).toHaveCount(1);
        // The one filled button is in the first screen, above the bar on a phone.
        const box = (await page.getByRole("main").locator(".btn-primary").boundingBox())!;
        expect(box.y + box.height).toBeLessThan(size.height - (size.width < 761 ? 70 : 0));
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/today-${scheme}-${name}.png` });
        await expectNoA11yViolations(page);
        if (name === "phone") {
          await page.getByRole("tab", { name: /^New for you/ }).click();
          await expect(page.getByRole("tabpanel", { name: /^New for you/ })).toBeVisible();
          if (SHOTS) await page.screenshot({ path: `${SHOTS}/today-new-${scheme}-${name}.png` });
          await expectNoA11yViolations(page);
        }
      });
    }
  }
});

test.describe("Phone cuts above the fold", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("Jobs > Search folds to one line after a search; every field is behind Change, the kind of job is one select", async ({ page }) => {
    await page.route("**/api/v1/job-search/defaults", (route) => route.fulfill({ json: { configured: true, keywords: "Backend Engineer", location: "Chicago, IL", skillWords: "C#, Azure", searchesLeftToday: 15, skills: 6 } }));
    await page.route("**/api/v1/job-search?*", (route) =>
      route.fulfill({ json: { configured: true, items: [listing("f1", "Platform engineer"), listing("f2", "Another role")], fromKept: false, fetchedAt: new Date().toISOString(), searchesLeftToday: 14, page: 1, hasMore: false, skillsCompared: 4, type: "all", typeCounts: { all: 2, fulltime: 2, contract: 0, parttime: 0, internship: 0 } } }),
    );
    await page.goto(PATH.findJobs);
    const summary = page.locator(".find-summary");
    await expect(summary).toContainText("Backend Engineer · Chicago, IL · 24 hours");
    await expect(page.getByLabel("Job title")).toBeHidden();
    // The first result's own action is in the first screen. (Changed on purpose, Sprint 04b last UX round: sort, kind of job and the count of
    // searches are folded into one "Sort and filter" control so the first listing's buttons fit the first screen; opening it shows all of them.)
    await expect(page.getByRole("button", { name: /^Tailor my resume/ }).first()).toBeInViewport();
    await expect(page.getByRole("combobox", { name: "Kind of job" })).toBeHidden();
    await page.getByTestId("find-refine").getByText("Sort and filter").click();
    await expect(page.getByText("14 new searches left today.")).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Kind of job" })).toBeVisible();
    await expect(page.getByRole("group", { name: "Kind of job" })).toHaveCount(0);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/search-folded-phone.png` });
    await expectNoA11yViolations(page);
    // Nothing is lost: Change opens every field, with the skills one behind its own link.
    await summary.getByRole("button", { name: "Change the search" }).click();
    await expect(page.getByLabel("Job title")).toBeFocused();
    await expect(page.getByLabel("Location")).toBeVisible();
    await expect(page.getByLabel("Posted")).toBeVisible();
    await expect(page.getByLabel("Remote only")).toBeVisible();
    await expect(page.getByLabel(/^Skills or keywords/)).toBeHidden();
    await page.getByRole("button", { name: /^Skills and keywords/ }).click();
    await expect(page.getByLabel(/^Skills or keywords/)).toHaveValue("C#, Azure");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(summary).toBeVisible();
  });

  test("People: recruiter results lead with Save, and the search is below with a link back to it", async ({ page }) => {
    const published = (id: string, name: string) => ({ id, name, title: "Recruiter", company: "Fabrikam Robotics", kind: "job_contact", email: null, phone: null, profileUrl: null, location: "Austin, TX", industry: "Manufacturing", specialization: "Engineering", source: "posting", sourceUrl: "https://careers.example/fabrikam/1", firstSeenAt: new Date().toISOString(), lastVerifiedAt: new Date().toISOString(), openJobs: 2, savedId: null });
    await page.route("**/api/v1/network/search?**", (route) =>
      route.fulfill({ json: { contacts: [published("c1", "Dana Lee"), published("c2", "Sam Ortiz")], total: 2, fromEmail: [], search: [{ label: "Recruiters on LinkedIn", url: "https://www.linkedin.com/search/results/people/?keywords=recruiter" }], industries: ["Manufacturing"] } }),
    );
    await page.goto(PATH.peopleAt("find"));
    const find = page.getByRole("tabpanel", { name: "Find recruiters" });
    await find.getByLabel("Company").fill("Fabrikam");
    await find.getByRole("button", { name: "Search" }).click();
    await expect(find.getByRole("list", { name: "Recruiters named by employers" }).getByRole("listitem")).toHaveCount(2);
    await expect(page.getByRole("button", { name: "Save Dana Lee" })).toBeInViewport();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/people-results-phone.png` });
    await expectNoA11yViolations(page);
    // The search is still there, below, and the link goes to it.
    await expect(find.getByLabel("Company")).toHaveValue("Fabrikam");
    await find.getByRole("link", { name: "Change the search" }).click();
    await expect(find.getByLabel("Company")).toBeInViewport();
  });

  test("People: a contact opens with Write it in the first screen, and the written message is there too", async ({ page, request }) => {
    const created = (await (await request.post("/api/v1/network/contacts", { headers, data: { name: "Dana Lee", title: "Recruiter", company: "Fabrikam Robotics", kind: "job_contact", email: "dana@fabrikam.example" } })).json()) as { id: string };
    try {
      await page.goto(PATH.peopleAt(`contact=${created.id}`));
      const card = page.getByRole("region", { name: "Dana Lee" });
      await expect(card).toBeVisible();
      const compose = card.getByRole("group", { name: "Write a message to Dana Lee" });
      await expect(compose.getByRole("button", { name: "Write it" })).toBeInViewport();
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/people-contact-phone.png` });
      await expectNoA11yViolations(page);
      await compose.getByRole("button", { name: "Write it" }).click();
      await expect(card.getByRole("article").first()).toBeVisible();
      await expect(card.getByRole("article").first()).toBeInViewport();
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/people-message-phone.png` });
      await expectNoA11yViolations(page);
    } finally {
      await request.delete(`/api/v1/network/contacts/${created.id}`, { headers });
    }
  });
});
