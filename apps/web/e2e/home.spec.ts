import { expect, test } from "./fixtures";
import { expectNoA11yViolations, pageReady } from "./helpers";
import { PATH, AT, BACK, bar, barLink, backLink, meIndex, accountMenu } from "./routes";

// Seven jobs across the stages: 1 saved and not tailored, 2 saved and tailored, 3 applied, 4 interviewing without
// notes, 5 interviewing with notes, 6 offer, 7 closed.
const STAGE_OF = ["saved", "saved", "applied", "interviewing", "interviewing", "offer", "closed"];
const job = (n: number, score: number | null) => ({
  stage: STAGE_OF[n - 1] ?? "saved",
  tailoredCount: n === 1 ? 0 : 1,
  hasPrep: n === 5,
  hasReply: false,
  id: `00000000-0000-7000-8000-0000000000${n.toString().padStart(2, "0")}`,
  title: `Example role ${n}`,
  clientName: n % 2 ? "Contoso Bank" : null,
  createdAt: new Date().toISOString(),
  analysis: score === null ? null : { matchScore: score },
});

test.describe("Home and navigation", () => {
  test("the app opens on a start page with what needs you, the latest jobs and where applications stand", async ({ page }) => {
    await page.route("**/api/v1/profile", async (route) => {
      const real = await route.fetch();
      const body = (await real.json()) as Record<string, unknown>;
      await route.fulfill({ response: real, json: { ...body, fullName: "AVERY Example", currentTitle: "Backend engineer", baseResume: { id: "00000000-0000-7000-8000-00000000d001", name: "Avery base", updatedAt: new Date().toISOString() } } });
    });
    await page.route("**/api/v1/positions", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ items: [1, 2, 3, 4, 5, 6, 7].map((n) => job(n, n === 2 ? null : 80 + n)), aiEnabled: false }) }),
    );
    // New jobs: nothing checked today at first; the search is offered, made once on request, and then shown.
    const listing = (n: number) => ({
      id: `l${n}`, title: `Backend Engineer ${n}`, company: "Fabrikam", location: "Austin, TX", remote: n === 2, postedAt: new Date().toISOString(), source: "LinkedIn", applyUrl: null,
      description: "Build services in C# and run them on Azure. ".repeat(4), employmentType: null, salary: null, matchedSkills: n === 1 ? ["C#", "Azure"] : [], matchedTopStrengths: 0, sources: ["LinkedIn"], categories: [],
    });
    let checked = false;
    const searches: string[] = [];
    await page.route("**/api/v1/job-search/latest", (route) =>
      route.fulfill({ json: checked ? { configured: true, canSearch: true, items: [listing(1), listing(2)], fetchedAt: new Date().toISOString(), searchesLeftToday: 14, total: 9 } : { configured: true, canSearch: true, items: [], fetchedAt: null, searchesLeftToday: 15, total: 0 } }),
    );
    await page.route("**/api/v1/job-search/defaults", (route) => route.fulfill({ json: { configured: true, keywords: "Backend Engineer", skillWords: "C#, Azure", location: "Austin, TX", searchesLeftToday: 15, skills: 4 } }));
    await page.route("**/api/v1/job-search?**", (route) => {
      searches.push(new URL(route.request().url()).search);
      checked = true;
      return route.fulfill({ json: { configured: true, items: [], fromKept: false, fetchedAt: new Date().toISOString(), searchesLeftToday: 14, page: 1, hasMore: false, skillsCompared: 4 } });
    });

    // A follow-up that is due today, kept for a contact.
    const contactId = "00000000-0000-7000-8000-00000000c001";
    await page.route("**/api/v1/network/reminders**", (route) =>
      route.fulfill({ json: { items: [{ id: "00000000-0000-7000-8000-00000000e001", contactId, contactName: "Sam Okafor", dueAt: new Date().toISOString(), note: "You applied last week and set this reminder.", doneAt: null }] } }),
    );

    // (Changed on purpose, Sprint 04 story 3: the count comes from the server's own `/today`, which the bar and the page share. This test's jobs
    // are stand-ins the server does not hold, so the server's answer is a stand-in too, agreeing with them: 4 interviews, reminders and saved jobs.)
    await page.route("**/api/v1/today**", (route) => route.fulfill({ json: { needsYou: { total: 4, interviews: 2, followUps: 1, toTailor: 1, repliesToWrite: 0 }, newJobs: { total: 0, listings: 0, emails: 0 } } }));

    await page.goto("/");
    await expect(page).toHaveURL(AT.today);
    // (Changed with the new Home: "Welcome back, Avery" became a greeting with the time of day and the first name.)
    await expect(page.getByRole("heading", { level: 1, name: /^Good (morning|afternoon|evening), Avery$/ })).toBeVisible();

    // (Changed on purpose, Sprint 04 flow v2: four places, and the person's own things are under Me.)
    // The places, in working order: Today carries the one count (what needs the person, four here); Me is the person's menu on a wide screen.
    const nav = bar(page);
    await expect(nav.getByRole("link")).toHaveText([/^Today/, "Jobs", "Prepare"]);
    await expect(barLink(page, "today")).toHaveAccessibleName("Today, 4 need you");
    await expect(barLink(page, "today")).toHaveAttribute("data-count", "4");

    // The four places have no back arrow; every page one step below Me has one, back to Me.
    await expect(page.getByRole("link", { name: /^Back to / })).toHaveCount(0);
    // (Changed on purpose, Sprint 04b: on a wide screen the Me index beside the page replaces the arrow, so there the arrow is hidden and the
    // index marks the page; the arrow back to Me is as strict as ever on a phone.)
    const pages = [[PATH.profile, "Profile"], [PATH.people, "People"], [PATH.resumes, "Resumes"], [PATH.portfolio, "Portfolio"], [PATH.settingsEmail, "Email settings"], [PATH.appearance, "Appearance"], [PATH.settings, "Account"]] as const;
    for (const [path, name] of pages) {
      await page.goto(path);
      await expect(backLink(page, BACK.me)).toBeHidden();
      await expect(meIndex(page).getByRole("link", { name, exact: true })).toHaveAttribute("aria-current", "page");
    }
    await page.setViewportSize({ width: 390, height: 844 });
    for (const [path] of pages) {
      await page.goto(path);
      await backLink(page, BACK.me).click();
      await expect(page).toHaveURL(AT.me);
    }
    await page.setViewportSize({ width: 1360, height: 900 });
    // (The logo leads to Today from anywhere too: kept as a check of its own, below.)
    await page.goto(PATH.today);
    // There is no "Home" among the places: the logo goes there, as a site's logo does.
    const home = page.getByRole("banner").getByRole("link", { name: /Career Studio.*go to the start page/i });
    await expect(home).toHaveAttribute("aria-current", "page");
    await page.goto(PATH.learn);
    await expect(home).not.toHaveAttribute("aria-current", "page");
    await home.click();
    await expect(page).toHaveURL(AT.today);
    // It looks like a logo: a mark and the name, with no underline, no border and no surface of its own, and a pointer over it.
    await expect(home).toContainText("CAREER STUDIO");
    await expect(home.locator(".logo-mark")).toBeVisible();
    // Read the styles once Home has settled: read mid-navigation, the logo can be the one being replaced (empty styles).
    await pageReady(page);
    await expect(home).toHaveAttribute("aria-current", "page");
    expect(await home.evaluate((el) => { const c = getComputedStyle(el); return [c.textDecorationLine, c.borderTopStyle, c.backgroundColor, c.cursor]; })).toEqual(["none", "none", "rgba(0, 0, 0, 0)", "pointer"]);
    await expect(page.getByRole("button", { name: "Settings" })).toHaveCount(0); // the theme switch is Me > Appearance now
    // The person's own menu, under the icon at the right of the bar: who is signed in, what Me holds (the names of Me's index), and the way out.
    const side = page.getByRole("banner");
    const account = side.getByRole("button", { name: "Your account" });
    await expect(account).toHaveAttribute("aria-expanded", "false");
    await expect(side.getByRole("button", { name: "Sign out" })).toHaveCount(0); // not until it is opened
    await account.click();
    await expect(page).toHaveURL(AT.today); // pressing the icon never navigates
    await expect(account).toHaveAttribute("aria-expanded", "true");
    await expect(side.getByText("Signed in as")).toBeVisible();
    await expect(side.getByText(/^[^@\s]+@[^@\s]+$/)).toBeVisible();
    const menu = accountMenu(page);
    await expect(menu.getByRole("link")).toHaveText(["Profile", "Resumes", "People", "Portfolio", "Job emails", "Email settings", "Appearance", "Account", "All of Me"]);
    await expect(menu.getByRole("link", { name: "Profile", exact: true })).toHaveAttribute("href", PATH.profile);
    // Resumes are one click away from the same menu (owner's request, Sprint 01).
    await expect(menu.getByRole("link", { name: "Resumes", exact: true })).toHaveAttribute("href", PATH.resumes);
    await expect(menu.getByRole("link", { name: "People", exact: true })).toHaveAttribute("href", PATH.people);
    await expect(menu.getByRole("link", { name: "Portfolio", exact: true })).toHaveAttribute("href", PATH.portfolio);
    await expect(menu.getByRole("link", { name: "Job emails", exact: true })).toHaveAttribute("href", "/jobs#email");
    await expect(menu.getByRole("link", { name: "Email settings", exact: true })).toHaveAttribute("href", PATH.settingsEmail);
    await expect(menu.getByRole("link", { name: "Appearance", exact: true })).toHaveAttribute("href", PATH.appearance);
    await expect(menu.getByRole("link", { name: "Account", exact: true })).toHaveAttribute("href", PATH.settings);
    await expect(menu.getByRole("link", { name: "All of Me" })).toHaveAttribute("href", PATH.me);
    await expect(side.getByRole("button", { name: "Sign out" })).toBeVisible();
    await expectNoA11yViolations(page); // the menu is open
    // It stays inside the window.
    const panel = (await menu.boundingBox())!;
    expect(panel.x).toBeGreaterThanOrEqual(0);
    expect(panel.x + panel.width).toBeLessThanOrEqual(1360);
    expect(panel.y + panel.height).toBeLessThanOrEqual(900);
    // Escape closes it and gives the keyboard back to the button.
    await page.keyboard.press("Escape");
    await expect(account).toBeFocused();
    await expect(account).toHaveAttribute("aria-expanded", "false");
    await expect(side.getByRole("link", { name: "Profile", exact: true })).toHaveCount(0);
    // A press outside closes it too, and the page does not change.
    await account.click();
    await expect(menu).toBeVisible();
    await page.getByRole("heading", { level: 1 }).click();
    await expect(menu).toHaveCount(0);
    await expect(page).toHaveURL(AT.today);
    // Keyboard: the button opens it, a link in it is reached and chosen, and the menu closes on that page, which shows the current item.
    await account.focus();
    await page.keyboard.press("Enter");
    await menu.getByRole("link", { name: "People", exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(AT.people);
    await expect(menu).toHaveCount(0);
    await account.click();
    await expect(menu.getByRole("link", { name: "People", exact: true })).toHaveAttribute("aria-current", "page");
    await page.keyboard.press("Escape");
    await page.goto(PATH.today);
    // (Changed with the new Home: the four tiles repeated the top navigation and are gone; so is the base resume card, which
    // is on Profile and Resumes.)
    await expect(page.getByRole("navigation", { name: "Where to go" })).toHaveCount(0);

    // Applications: how many jobs are at each stage, in the order an application moves through them.
    // (Changed: the Closed count and the list of open jobs with a next step each are gone; what is next for a job now
    // shows under "Needs you".)
    const stages = page.getByRole("navigation", { name: /^Your applications/ }).getByRole("link");
    // (Changed on purpose, Sprint 04 story 3: Tailored is a step of its own, as on the job's track, so five steps; "1 not tailored yet" is the Tailored count.)
    await expect(stages).toHaveCount(5);
    await expect(stages.nth(0)).toContainText(/1\s*Saved/);
    await expect(stages.nth(1)).toContainText(/1\s*Tailored/);
    await expect(stages.nth(2)).toContainText(/1\s*Applied/);
    await expect(stages.nth(3)).toContainText(/2\s*Interviewing\s*1 with prep ready/);
    await expect(stages.nth(4)).toContainText(/1\s*Offer/);
    // The counters themselves lead to My jobs (the "All in My jobs" link above them was cut to keep Home under 120 words).
    for (let i = 0; i < 5; i++) await expect(stages.nth(i)).toHaveAttribute("href", PATH.jobs);

    // What needs the person, soonest first: interviews, then follow-ups that are due, then saved jobs without a resume.
    const needs = page.getByRole("list", { name: "Things that need you" }).getByRole("listitem");
    await expect(needs).toHaveCount(4);
    await expect(page.getByRole("heading", { level: 2, name: "Needs you" })).toBeVisible();
    await expect(needs.nth(0).getByRole("link", { name: "Interviewing: Example role 4", exact: true })).toHaveAttribute("href", /\/jobs\/.+04#prepare$/);
    await expect(needs.nth(0)).toContainText("Prep not started");
    await expect(needs.nth(1).getByRole("link", { name: "Interviewing: Example role 5, Contoso Bank", exact: true })).toHaveAttribute("href", /\/jobs\/.+05#prepare$/);
    await expect(needs.nth(1)).toContainText("Prep ready");
    await expect(needs.nth(2).getByRole("link", { name: "Follow up with Sam Okafor", exact: true })).toHaveAttribute("href", PATH.peopleAt(`contact=${contactId}`));
    await expect(needs.nth(2)).toContainText("Due today");
    await expect(needs.nth(3).getByRole("link", { name: "Example role 1, Contoso Bank", exact: true })).toHaveAttribute("href", /\/jobs\/.+01#tailor$/); // Sprint 02 fix: "Tailor my resume" opens the Tailor tab (flow audit)
    // Each row has one link (its title); the action drawn as a button is not a second link.
    for (let i = 0; i < 4; i++) await expect(needs.nth(i).getByRole("link")).toHaveCount(1);
    // One filled button on the page, and it is the first thing that needs the person.
    const filled = page.getByRole("main").locator(".btn-primary");
    await expect(filled).toHaveCount(1);
    await expect(needs.nth(0).locator(".btn-primary")).toHaveText(/Prepare for it/);

    // New jobs: the page does not search by itself. Asked to, it makes the search Find jobs opens with, once.
    // (Visiting Find jobs earlier in this test made its own opening search; start again from a day with none.)
    checked = false;
    searches.length = 0;
    await page.reload();
    const fresh = page.getByRole("region", { name: "New for you" });
    await expect(fresh.getByText("Today's jobs for your role have not been checked yet.")).toBeVisible();
    await expect(fresh.getByText("Uses one of your 15 job searches left today.")).toBeVisible();
    expect(searches).toEqual([]);
    await fresh.getByRole("button", { name: "Check today's jobs" }).click();
    const found = fresh.getByRole("list", { name: "New jobs for you" }).getByRole("listitem");
    await expect(found).toHaveCount(2);
    expect(searches).toEqual(["?keywords=Backend+Engineer&skills=C%23%2C+Azure&location=Austin%2C+TX&posted=today"]);
    await expect(found.nth(0)).toContainText("Fabrikam · Austin, TX · Posted today");
    await expect(found.nth(0)).toContainText("Names your skills: C#, Azure");
    await expect(found.nth(1)).toContainText("Fabrikam · Remote");
    await expect(fresh.getByRole("link", { name: "See all 9 in Search jobs" })).toHaveAttribute("href", PATH.findJobs);
    await expect(fresh.getByRole("button", { name: "Check today's jobs" })).toHaveCount(0);
    await expect(filled).toHaveCount(1); // still the one: other buttons here are plain while something waits for the person
    if (process.env.LOOK_SHOTS) {
      await page.waitForTimeout(1500); // let the entrance animations finish
      await stages.first().scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${process.env.LOOK_SHOTS}/home-signed-in.png` });
      await fresh.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${process.env.LOOK_SHOTS}/home-signed-in-2.png` });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${process.env.LOOK_SHOTS}/home-full.png`, fullPage: true });
    }
    await expectNoA11yViolations(page);

    // The application's name is on the page at every width, once, and nothing in the bar overlaps or runs off the edge.
    const nameShown = () => page.locator(".brand").evaluateAll((els) => els.filter((e) => e.getClientRects().length > 0).map((e) => e.textContent));
    const barFits = () =>
      page.evaluate(() => {
        const parts = [...document.querySelectorAll(".sidebar .brand, .sidebar .shell-nav a, .sidebar .menu-wrap > .btn")].filter((e) => e.getClientRects().length > 0).map((e) => e.getBoundingClientRect());
        const inOrder = parts.slice().sort((a, b) => a.left - b.left);
        const sameRow = inOrder.every((r) => Math.abs(r.top + r.height / 2 - (inOrder[0]!.top + inOrder[0]!.height / 2)) < 30);
        return sameRow && inOrder.every((r, i) => i === 0 || r.left >= inOrder[i - 1]!.right - 1) && Math.max(...parts.map((r) => r.right)) <= window.innerWidth;
      });
    expect(await nameShown()).toEqual(["CAREER STUDIO"]);
    for (const width of [761, 820, 960, 1100, 1199, 1200, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      expect({ width, name: await nameShown(), fits: await barFits() }).toEqual({ width, name: ["CAREER STUDIO"], fits: true });
    }

    // On a phone the four places sit along the bottom, with no strip for the name at the top, and nothing scrolls sideways.
    await page.setViewportSize({ width: 390, height: 800 });
    await expect(page.locator(".phone-brand")).toHaveCount(0);
    await expect(nav.getByRole("link")).toHaveText([/^Today/, "Jobs", "Prepare", "Me"]);
    await expect(barLink(page, "jobs")).toBeInViewport();
    for (const link of await nav.getByRole("link").all()) expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    // Me is the fourth place; the person's menu is for a wide screen, and Me has the way out.
    await expect(barLink(page, "me")).toBeVisible();
    await expect(side.getByRole("button", { name: "Your account" })).toBeHidden();
    await barLink(page, "me").click();
    await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
    await page.goBack();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    await expectNoA11yViolations(page);
    await page.setViewportSize({ width: 1280, height: 800 });

    // A new job goes straight into the form for tailoring to it.
    await page.unroute("**/api/v1/positions");
    // Changed on purpose (Sprint 03, story 4): "Tailor my resume" is one step through the same call as Find jobs, landing on the job page.
    const wanted: { title?: string }[] = [];
    await page.route("**/api/v1/positions/from-listing", (route) => {
      wanted.push(route.request().postDataJSON());
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ positionId: "00000000-0000-7000-8000-00000000d0d0", created: true, position: {}, tailoring: { id: "t" }, tailoringError: null }) });
    });
    await page.getByRole("button", { name: "Tailor my resume for Backend Engineer 1 at Fabrikam" }).click();
    await expect(page).toHaveURL(/\/jobs\/00000000-0000-7000-8000-00000000d0d0#tailor$/);
    expect(wanted[0]?.title).toBe("Backend Engineer 1");
  });

  test("when nothing waits for the person, the one filled button moves to the first new job", async ({ page }) => {
    await page.route("**/api/v1/profile", async (route) => {
      const real = await route.fetch();
      const body = (await real.json()) as Record<string, unknown>;
      await route.fulfill({ response: real, json: { ...body, fullName: "Avery Example", currentTitle: "Backend engineer", baseResume: { id: "00000000-0000-7000-8000-00000000d001", name: "Avery base", updatedAt: new Date().toISOString() } } });
    });
    // One job, already applied for: nothing to prepare or tailor, and no follow-up is due.
    await page.route("**/api/v1/positions", (route) => route.fulfill({ json: { items: [job(3, 80)], aiEnabled: false } }));
    await page.route("**/api/v1/network/reminders**", (route) => route.fulfill({ json: { items: [] } }));
    // The server's count of what needs the person, for the same stood-in jobs (the worker's real account may hold others).
    await page.route("**/api/v1/today**", (route) => route.fulfill({ json: { needsYou: { total: 0, interviews: 0, followUps: 0, toTailor: 0, repliesToWrite: 0 }, newJobs: { total: 1, listings: 1, emails: 0 } } }));
    const listing = { id: "l1", title: "Backend Engineer 1", company: "Fabrikam", location: "Austin, TX", remote: false, postedAt: new Date().toISOString(), source: "LinkedIn", applyUrl: null, description: "Build services in C#. ".repeat(6), employmentType: null, salary: null, matchedSkills: ["C#"], matchedTopStrengths: 0, sources: ["LinkedIn"], categories: [] };
    await page.route("**/api/v1/job-search/latest", (route) => route.fulfill({ json: { configured: true, canSearch: true, items: [listing], fetchedAt: new Date().toISOString(), searchesLeftToday: 14, total: 1 } }));

    await page.goto(PATH.today);
    await expect(page.getByRole("heading", { level: 1, name: /^Good (morning|afternoon|evening), Avery$/ })).toBeVisible();
    await expect(page.getByText("Nothing waits for you today")).toHaveCount(2); // the greeting's line and the column's own words
    const filled = page.getByRole("main").locator(".btn-primary");
    await expect(filled).toHaveCount(1);
    await expect(filled).toHaveText(/Tailor my resume/);
    await expect(page.getByRole("region", { name: "New for you" }).getByRole("button", { name: "Tailor my resume for Backend Engineer 1 at Fabrikam" })).toHaveClass(/btn-primary/);
    await expectNoA11yViolations(page);
    await page.route("**/api/v1/positions/from-listing", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ positionId: "00000000-0000-7000-8000-00000000d0d1", created: true, position: {}, tailoring: { id: "t" }, tailoringError: null }) }),
    );
    await filled.click(); // (Changed on purpose, Sprint 03 story 4: one step, to the job page.)
    await expect(page).toHaveURL(/\/jobs\/00000000-0000-7000-8000-00000000d0d1#tailor$/);
  });

  test("a phone shows Needs you and New for you as two tabs, one at a time", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route("**/api/v1/profile", async (route) => {
      const real = await route.fetch();
      const body = (await real.json()) as Record<string, unknown>;
      await route.fulfill({ response: real, json: { ...body, fullName: "Avery Example", currentTitle: "Backend engineer", baseResume: { id: "00000000-0000-7000-8000-00000000d001", name: "Avery base", updatedAt: new Date().toISOString() } } });
    });
    await page.route("**/api/v1/positions", (route) => route.fulfill({ json: { items: [job(4, 80)], aiEnabled: false } }));
    await page.route("**/api/v1/network/reminders**", (route) => route.fulfill({ json: { items: [] } }));
    const listing = { id: "l1", title: "Backend Engineer 1", company: "Fabrikam", location: "Austin, TX", remote: false, postedAt: new Date().toISOString(), source: "LinkedIn", applyUrl: null, description: "Build services in C#. ".repeat(6), employmentType: null, salary: null, matchedSkills: [], matchedTopStrengths: 0, sources: ["LinkedIn"], categories: [] };
    await page.route("**/api/v1/job-search/latest", (route) => route.fulfill({ json: { configured: true, canSearch: true, items: [listing], fetchedAt: new Date().toISOString(), searchesLeftToday: 14, total: 1 } }));
    await page.goto(PATH.today);
    const needsTab = page.getByRole("tab", { name: /^Needs you/ });
    const newTab = page.getByRole("tab", { name: /^New for you/ });
    await expect(needsTab).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("list", { name: "Things that need you" })).toBeVisible();
    await expect(page.getByRole("list", { name: "New jobs for you" })).toBeHidden();
    await newTab.click();
    await expect(page.getByRole("list", { name: "New jobs for you" })).toBeVisible();
    await expect(page.getByRole("list", { name: "Things that need you" })).toBeHidden();
    await newTab.focus();
    await page.keyboard.press("ArrowRight"); // wraps round to the first
    await expect(needsTab).toBeFocused();
    await expect(needsTab).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("list", { name: "Things that need you" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    await expectNoA11yViolations(page);
  });

  test("without a base resume the start page asks for one, and a failure can be retried", async ({ page }) => {
    let fail = true;
    await page.route("**/api/v1/profile", async (route) => {
      if (fail) return route.fulfill({ status: 500, contentType: "application/problem+json", body: JSON.stringify({ title: "Server error", status: 500 }) });
      const real = await route.fetch();
      const body = (await real.json()) as Record<string, unknown>;
      await route.fulfill({ response: real, json: { ...body, fullName: null, baseResume: null, currentTitle: null, targetRole: null, skills: [] } });
    });
    await page.route("**/api/v1/positions", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ items: [], aiEnabled: false }) }));

    await page.goto(PATH.today);
    await expect(page.locator(".notice.error")).toContainText("Your resume and jobs could not be loaded.");
    fail = false;
    await page.getByRole("button", { name: "Try again" }).click();

    // (Changed with the new Home: "Welcome" and the Upload button in a hero became a greeting and one card whose only filled
    // button is the next unfinished step; the steps, now three in the order they depend on each other, sit beside it.)
    await expect(page.getByRole("heading", { level: 1, name: /^Good (morning|afternoon|evening)$/ })).toBeVisible();
    const next = page.getByRole("region", { name: "Say what you do" });
    await expect(next.getByText("Step 1 of 3")).toBeVisible();
    await expect(next.getByRole("link", { name: "Open your profile", exact: true })).toHaveAttribute("href", PATH.profile);
    await expect(page.getByRole("main").locator(".btn-primary")).toHaveCount(1);

    const steps = page.getByRole("region", { name: "Getting set up" });
    await expect(steps.getByText("0 of 3 done")).toBeVisible();
    const items = steps.getByRole("listitem");
    await expect(items.locator("strong")).toHaveText([/^Say what you do \(next\)$/, /^Add your resume \(to do\)$/, /^Add your first job \(to do\)$/]);
    await expect(items.first()).toHaveAttribute("aria-current", "step");
    if (process.env.LOOK_SHOTS) await page.screenshot({ path: `${process.env.LOOK_SHOTS}/home-new-account.png`, fullPage: true });
    await expectNoA11yViolations(page);
  });

  test("with a role said, the next step is the resume, and the first job is the step after", async ({ page }) => {
    await page.route("**/api/v1/profile", async (route) => {
      const real = await route.fetch();
      const body = (await real.json()) as Record<string, unknown>;
      await route.fulfill({ response: real, json: { ...body, fullName: "Avery Example", baseResume: null, currentTitle: "Backend engineer", skills: [] } });
    });
    await page.route("**/api/v1/positions", (route) => route.fulfill({ json: { items: [], aiEnabled: false } }));
    await page.goto(PATH.today);
    const next = page.getByRole("region", { name: "Add your resume" });
    await expect(next.getByText("Step 2 of 3")).toBeVisible();
    await expect(next.getByRole("link", { name: "Upload your resume", exact: true })).toHaveAttribute("href", PATH.profile);
    await expect(page.getByRole("main").locator(".btn-primary")).toHaveCount(1);
    const steps = page.getByRole("region", { name: "Getting set up" });
    await expect(steps.getByText("1 of 3 done")).toBeVisible();
    await expect(steps.getByRole("listitem").first()).toContainText("(done)");
    await expect(steps.getByRole("link", { name: "Edit say what you do" })).toHaveAttribute("href", PATH.profile);
    await expectNoA11yViolations(page);
  });

  test("when follow-ups cannot be checked the page does not say that nothing waits", async ({ page }) => {
    await page.route("**/api/v1/profile", async (route) => {
      const real = await route.fetch();
      const body = (await real.json()) as Record<string, unknown>;
      await route.fulfill({ response: real, json: { ...body, fullName: "Avery Example", currentTitle: "Backend engineer", baseResume: { id: "00000000-0000-7000-8000-00000000d001", name: "Avery base", updatedAt: new Date().toISOString() } } });
    });
    await page.route("**/api/v1/positions", (route) => route.fulfill({ json: { items: [job(3, 80)], aiEnabled: false } }));
    await page.route("**/api/v1/network/reminders**", (route) => route.fulfill({ status: 500, contentType: "application/problem+json", body: JSON.stringify({ title: "Server error", status: 500 }) }));
    await page.route("**/api/v1/job-search/latest", (route) => route.fulfill({ json: { configured: false, canSearch: false, items: [], fetchedAt: null, searchesLeftToday: 0, total: 0 } }));
    await page.goto(PATH.today);
    await expect(page.getByText("Follow-ups could not be checked", { exact: false }).first()).toBeVisible();
    await expect(page.getByText("Nothing waits for you today")).toHaveCount(0);
    await expect(page.getByRole("main").locator(".btn-primary")).toHaveCount(0);
    await expectNoA11yViolations(page);
    // With no new-jobs section there is nothing to switch to: no tabs are offered on a phone either.
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole("tablist", { name: "Today" })).toHaveCount(0);
  });

  test("more than six things that need you are linked per place", async ({ page }) => {
    await page.route("**/api/v1/profile", async (route) => {
      const real = await route.fetch();
      const body = (await real.json()) as Record<string, unknown>;
      await route.fulfill({ response: real, json: { ...body, fullName: "Avery Example", currentTitle: "Backend engineer", baseResume: { id: "00000000-0000-7000-8000-00000000d001", name: "Avery base", updatedAt: new Date().toISOString() } } });
    });
    const interviewing = [1, 2, 3, 4].map((n) => ({ ...job(4, 80), id: `00000000-0000-7000-8000-0000000001${n}0`, title: `Interview ${n}` }));
    await page.route("**/api/v1/positions", (route) => route.fulfill({ json: { items: interviewing, aiEnabled: false } }));
    const due = [1, 2, 3, 4].map((n) => ({ id: `00000000-0000-7000-8000-0000000002${n}0`, contactId: `00000000-0000-7000-8000-0000000003${n}0`, contactName: `Contact ${n}`, dueAt: new Date().toISOString(), note: "", doneAt: null }));
    await page.route("**/api/v1/network/reminders**", (route) => route.fulfill({ json: { items: due } }));
    await page.goto(PATH.today);
    await expect(page.getByRole("list", { name: "Things that need you" }).getByRole("listitem")).toHaveCount(6);
    // Six shown (4 interviews, 2 follow-ups); the two follow-ups left over are in Network, not My jobs.
    await expect(page.getByRole("link", { name: "2 more in Network" })).toHaveAttribute("href", PATH.peopleAt("reminders"));
    await expect(page.getByRole("link", { name: /more in My jobs/ })).toHaveCount(0);
  });
});
