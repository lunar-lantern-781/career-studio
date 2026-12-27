import { expect, test, type Page } from "./fixtures";
import { DESKTOP, PHONE, expectFoldAndWords, expectNoA11yViolations, unique } from "./helpers";
import { listing, standInJobSearch } from "./journeys/ux";
import { PATH, barLink, jobTab, meLink } from "./routes";

// Sprint 04b, last UX round: what the UX test found, as checks that use the gate's own counting rules (see helpers.ts: words in the first screen,
// the main action fully inside it and not covered by the bar along the bottom, filled buttons in the page's main area).
const headers = { "X-CareerStudio-Client": "web" };
const filledButtons = (page: Page) => page.getByRole("main").locator(".btn-primary:visible");
const created: string[] = [];
test.afterEach(async ({ request }) => {
  for (const id of created.splice(0)) await request.delete(`/api/v1/positions/${id}`, { headers });
});
const makeJob = async (request: import("@playwright/test").APIRequestContext, extra: object = {}) => {
  const r = await request.post("/api/v1/positions", { headers, data: { title: unique("Fold role"), clientName: "Adatum Corp", description: "Senior Backend Engineer.\nRequirements: C# and SQL Server.", ...extra } });
  expect(r.status()).toBe(201);
  const id = ((await r.json()) as { id: string }).id;
  created.push(id);
  return id;
};

test.describe("B10: the page frame", () => {
  test.use({ viewport: DESKTOP });
  test("the logo does not move sideways between Today, Jobs, Prepare and Me", async ({ page }) => {
    const xs: number[] = [];
    for (const path of [PATH.today, PATH.jobs, PATH.profile, PATH.prepare]) {
      await page.goto(path);
      const logo = page.getByRole("banner").getByRole("link", { name: /go to the start page/ });
      await expect(logo).toBeVisible();
      xs.push(Math.round((await logo.boundingBox())!.x));
    }
    expect(new Set(xs).size, `logo x by page: ${xs.join(", ")}`).toBe(1);
  });
});

test.describe("B9: opening Me on a wide screen", () => {
  test.use({ viewport: DESKTOP });
  test("the index keeps its size, and the pane is never empty, from the first frame (4x slower CPU)", async ({ page }) => {
    await page.addInitScript(() => {
      const frames: { nav: number; pane: number }[] = [];
      (window as unknown as { __frames: typeof frames }).__frames = frames;
      const tick = () => {
        const nav = document.querySelector(".me-nav")?.getBoundingClientRect().height ?? 0;
        const pane = document.querySelector(".me-content")?.getBoundingClientRect().height ?? 0;
        if (nav > 0) frames.push({ nav: Math.round(nav), pane: Math.round(pane) });
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await page.goto(PATH.today);
    await meLink(page).click();
    await page.getByRole("banner").locator(".account-panel").getByRole("link", { name: "All of Me" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Profile" })).toBeVisible();
    await expect(page.getByText(/^Signed in as /)).toBeVisible();
    await page.waitForTimeout(800);
    const frames = await page.evaluate(() => (window as unknown as { __frames: { nav: number; pane: number }[] }).__frames);
    expect(frames.length).toBeGreaterThan(5);
    const last = frames.at(-1)!;
    const navs = new Set(frames.map((f) => f.nav));
    expect(Math.max(...navs) - Math.min(...navs), `index height over the frames: ${[...navs].join(", ")}`).toBeLessThanOrEqual(2);
    expect(Math.min(...frames.map((f) => f.pane)), "smallest pane height while Me opened").toBeGreaterThan(100);
    expect(last.nav).toBeGreaterThan(300);
  });
});

test.describe("B7: names", () => {
  test("desktop: no 'Find jobs'; the first Jobs tab is My jobs; the menu says Email settings", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto(PATH.jobs);
    await expect(page.getByRole("main")).not.toContainText("Find jobs");
    await expect(page.getByRole("main")).toContainText("use Search jobs");
    await expect(page.getByRole("tab", { name: "My jobs" })).toBeVisible();
    await meLink(page).click();
    const menu = page.getByRole("banner").locator(".account-panel");
    await expect(menu.getByRole("link", { name: "Email settings", exact: true })).toBeVisible();
    await expect(menu.getByRole("link", { name: "Email", exact: true })).toHaveCount(0);
  });
  test("phone: the first place-nav link on the search page is My jobs, the same name", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await standInJobSearch(page, [listing("n1")]);
    await page.goto(PATH.findJobs);
    await expect(page.getByRole("navigation", { name: "Jobs" }).getByRole("link", { name: "My jobs" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Jobs" }).getByRole("link", { name: "Mine" })).toHaveCount(0);
  });
  test("Me > Email shows the 'not switched on yet' sentence once in view (phone and desktop)", async ({ page }) => {
    await page.route("**/api/v1/mail", (route) =>
      route.request().method() === "GET"
        ? route.fulfill({ json: { forwardAddress: "abcdefghijklmnop@in.example.test", forwardConfirm: null, gmail: { available: true, connected: false, address: null, checkedAt: null, problem: null, canDraft: false }, auto: { on: false, minTopStrengths: 1 }, digest: { on: false, hour: 8, timeZone: "UTC" }, canEmail: false, readByAi: false } })
        : route.fallback(),
    );
    for (const size of [PHONE, DESKTOP]) {
      await page.setViewportSize(size);
      await page.goto(PATH.settingsEmail);
      await expect(page.getByRole("button", { name: "Connect Gmail" })).toBeVisible();
      const seen = await page.getByText("Sending from Career Studio is not switched on yet.", { exact: false }).evaluateAll((all) => all.filter((e) => e.getBoundingClientRect().height > 0 && getComputedStyle(e).visibility !== "hidden").length);
      expect(seen, `visible copies at ${size.width}`).toBe(1);
    }
  });
});

test.describe("A1 and C: search results on a phone", () => {
  test.use({ viewport: PHONE });
  test("the first listing's main buttons are in the first screen within 120 words, with one filled button, and every filter is still there", async ({ page }) => {
    await standInJobSearch(page, [listing("f1"), listing("f2", { title: "Platform Engineer", company: "Fabrikam" })]);
    await page.goto(PATH.findJobs);
    await expect(page.getByRole("list", { name: "Jobs found" }).getByRole("listitem").first()).toBeVisible();
    await expectFoldAndWords(page, "Find jobs results", page.getByRole("button", { name: /^Tailor my resume/ }));
    await expectFoldAndWords(page, "Find jobs results (the listing)", page.getByRole("list", { name: "Jobs found" }).getByRole("link").first());
    await expect(filledButtons(page)).toHaveCount(1);
    await page.getByTestId("find-refine").getByText("Sort and filter").click();
    await expect(page.getByLabel("Sort by")).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Kind of job" })).toBeVisible();
    await expect(page.getByRole("group", { name: "Show jobs from" })).toBeVisible();
    await expect(page.getByText(/new searches? left today/)).toBeVisible();
    await expectNoA11yViolations(page);
  });
  test("the listing page: Tailor my resume in the first screen within 120 words", async ({ page }) => {
    await standInJobSearch(page, [listing("f1")]);
    await page.goto(PATH.findJobs);
    await page.getByRole("list", { name: "Jobs found" }).getByRole("link").first().click();
    await expect(page).toHaveURL(/\/jobs\/search\/[^/]+$/);
    await expectFoldAndWords(page, "Listing page", page.getByRole("button", { name: "Tailor my resume", exact: true }));
  });
  test("the Tailor panel on My jobs: one filled button, in the first screen, within 120 words", async ({ page }) => {
    await page.goto(`${PATH.jobs}#tailor`);
    await expect(page.getByLabel("Job title")).toBeVisible();
    await expectFoldAndWords(page, "My jobs with the Tailor panel open", page.getByRole("button", { name: "Tailor my resume", exact: true }));
    await expect(filledButtons(page)).toHaveCount(1);
  });
});

test.describe("A4, B1: the profile and its tab strips on a phone", () => {
  test.use({ viewport: PHONE });
  test("Profile (view): every tab can be seen, Projects in the first screen", async ({ page }) => {
    const got = await page.request.get("/api/v1/profile");
    const put = await page.request.put("/api/v1/profile", { headers: { ...headers, "If-Match": got.headers()["etag"]! }, data: { skills: [], links: { linkedin: "", github: "", portfolio: "", website: "" }, fullName: "Avery Example", currentTitle: "Backend engineer", currentClient: null, targetRole: "Backend Engineer" } });
    expect(put.ok()).toBeTruthy();
    await page.goto(PATH.profile);
    const tabs = page.getByRole("tablist").first().getByRole("tab");
    await expect(tabs.first()).toBeVisible();
    await expectFoldAndWords(page, "Profile (view)", page.getByRole("tab", { name: /^Projects/ }));
    await noClippedTabs(page);
  });
  test("the profile's tab strip stays wrapped when only the height changes (a phone's address bar), and re-wraps at a new width", async ({ page }) => {
    await page.goto(PATH.profile);
    const list = page.getByRole("tablist").first();
    await expect(list.getByRole("tab", { name: /^Projects/ })).toBeVisible();
    await noClippedTabs(page);
    // Two frames after each change, so what is read is what the person sees, not a state between two draws.
    const height = async () => {
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      return Math.round((await list.boundingBox())!.height);
    };
    const start = await height();
    const seen: number[] = [];
    for (const h of [700, 844, 600, 844]) {
      await page.setViewportSize({ width: PHONE.width, height: h });
      seen.push(await height());
      await noClippedTabs(page);
    }
    expect(seen, "strip height after each height-only change").toEqual([start, start, start, start]);
    // A strip that fits on a wide screen is one row there, and wraps again on the way back.
    await page.setViewportSize(DESKTOP);
    await expect.poll(height).toBeLessThan(start);
    await page.setViewportSize(PHONE);
    await expect.poll(height).toBe(start);
    await noClippedTabs(page);
  });
  test("Jobs and a job page: no tab label is cut off", async ({ page, request }) => {
    const id = await makeJob(request);
    await page.goto(PATH.jobs);
    await expect(page.getByRole("tablist", { name: "My jobs" }).getByRole("tab").first()).toBeVisible();
    await noClippedTabs(page);
    await page.goto(PATH.job(id));
    await expect(page.getByRole("tablist", { name: "This job" })).toBeVisible();
    await noClippedTabs(page);
  });
});

/** Every tab of every tab strip is whole inside its strip (nothing cut off at the edge) and the strip does not slide sideways. */
async function noClippedTabs(page: Page) {
  const bad = await page.evaluate(() =>
    [...document.querySelectorAll('[role="tablist"]')].flatMap((list) => {
      const box = list.getBoundingClientRect();
      if (box.width === 0) return [];
      return [...list.querySelectorAll('[role="tab"]')]
        .filter((t) => {
          const r = t.getBoundingClientRect();
          return r.width > 0 && (r.left < box.left - 1 || r.right > box.right + 1 || r.right > window.innerWidth + 1);
        })
        .map((t) => `${list.getAttribute("aria-label")}: ${t.textContent}`);
    }),
  );
  expect(bad, "tabs cut off or out of view").toEqual([]);
}

test.describe("A5: a contact on a phone", () => {
  test.use({ viewport: PHONE });
  test("Contact open: Write it is in the first screen", async ({ page, request }) => {
    const items = ((await (await request.get("/api/v1/network/contacts", { headers })).json()) as { items: { id: string }[] }).items;
    for (const c of items) await request.delete(`/api/v1/network/contacts/${c.id}`, { headers });
    const made = await request.post("/api/v1/network/contacts", { headers, data: { name: "Dana Lee", title: "Recruiter", company: "Fabrikam Robotics", kind: "job_contact", email: "dana@fabrikam.example" } });
    expect(made.ok()).toBeTruthy();
    try {
      await page.goto(PATH.people);
      const card = page.getByRole("region", { name: "Dana Lee" });
      await expect(card).toBeVisible();
      await expectFoldAndWords(page, "Contact open", card.getByRole("group", { name: "Write a message to Dana Lee" }).getByRole("button", { name: "Write it" }));
    } finally {
      const id = ((await made.json()) as { id: string }).id;
      await request.delete(`/api/v1/network/contacts/${id}`, { headers });
    }
  });
});

test.describe("B2, B3, B8: visitor start, review bar, Jobs row", () => {
  test.describe("a visitor on a phone", () => {
    test.use({ viewport: PHONE, storageState: { cookies: [], origins: [] } });
    test("the start page and the look at real jobs do not scroll sideways, and a step has one number", async ({ page }) => {
      await standInJobSearch(page, [listing("v1")]);
      await page.goto(PATH.today);
      const steps = page.getByRole("region", { name: "How it works" });
      await expect(steps).toBeVisible();
      await expect(steps.locator(".landing-step-number")).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), "sideways scroll on the start page").toBeLessThanOrEqual(0);
      await page.goto(PATH.findJobs);
      await page.getByLabel("Job title or skill").fill("Backend Engineer");
      await page.getByRole("button", { name: "Show me jobs" }).click();
      await expect(page.getByRole("list", { name: "Jobs found" })).toBeVisible();
      const over = await page.evaluate(() => [...document.querySelectorAll("main *")].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1).map((e) => `${e.tagName.toLowerCase()}.${(e as HTMLElement).className}`).slice(0, 6));
      expect(over, "elements wider than the screen").toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), "sideways scroll with the jobs found").toBeLessThanOrEqual(0);
    });
  });
  test("the jobs row on a phone: status lined up with the text, Delete not louder than the status", async ({ page, request }) => {
    await page.setViewportSize(PHONE);
    const id = await makeJob(request);
    await page.goto(PATH.jobs);
    const row = page.getByRole("listitem").filter({ has: page.getByTestId("job-remove") }).first();
    await expect(row).toBeVisible();
    const info = await row.locator(".info, .job-open, .row-main").first().boundingBox();
    const select = await row.locator("select.stage-select").boundingBox();
    expect(Math.abs(select!.x - info!.x), "status select's left edge against the title's").toBeLessThanOrEqual(1);
    const del = row.getByTestId("job-remove");
    expect(await del.evaluate((e) => getComputedStyle(e).backgroundColor), "Delete has no fill").toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
    await expectFoldAndWords(page, "Jobs list, a row", page.getByTestId("job-remove").first().or(page.getByRole("link", { name: /Fold role/ }).first()));
    void id;
  });
});

test.describe("C: the job page on a phone", () => {
  test.use({ viewport: PHONE });
  test("the Note tab (no reply yet) and the posting's Apply on step stay within 120 words", async ({ page, request }) => {
    const id = await makeJob(request, { applyUrl: "https://jobs.example/apply/p1", source: "LinkedIn" });
    await page.goto(PATH.job(id, "reply"));
    await expect(page.getByRole("tabpanel", { name: /Reply|Note/ })).toBeVisible();
    await expectFoldAndWords(page, "Note tab", page.getByRole("tabpanel").getByRole("textbox").first());
    // "Apply on ..." is the next step once a tailored resume exists (stood in for, as in the journey and e2e/jobs-list.spec.ts).
    await page.route(`**/api/v1/positions/${id}/tailoring`, (route) =>
      route.request().method() === "GET"
        ? route.fulfill({ json: { tailoring: { id: "00000000-0000-7000-8000-000000000060", status: "tailored", method: "basic", model: null, createdAt: new Date().toISOString(), changes: [], droppedCount: 0, tailoredResume: { id: "00000000-0000-7000-8000-000000000061", name: "Tailored" }, warnings: [] }, aiEnabled: false } })
        : route.fallback(),
    );
    await page.goto(PATH.job(id));
    await expectFoldAndWords(page, "Job page, Apply on", page.getByTestId("next-step"));
  });
});

// The coordinator's follow-up round (written before the fixes, run on the old code first).
test.describe("Follow-up: Fill review, Sort and filter, Search jobs name", () => {
  test.use({ viewport: PHONE });
  test("Fill review (phone): Add what was found is in the first screen", async ({ page, context }) => {
    const entry = (id: string, fields: Record<string, string>, bullets: string[]) => ({ id, fields, bullets: bullets.map((text, i) => ({ id: `${id}_b${i}`, text })) });
    const content = {
      schemaVersion: 1,
      contact: { fullName: "Avery Example", email: "avery@example.test", phone: "", location: "Chicago, IL", linkedin: "", portfolio: "" },
      sections: [
        { id: "sec_sk", type: "skills", title: "Skills", visible: true, entries: [entry("ent_sk", { name: "Technologies" }, ["Docker", "C#"])] },
        { id: "sec_exp", type: "experience", title: "Experience", visible: true, entries: [entry("ent_1", { employer: "Northwind", title: "Lead Engineer" }, ["Rebuilt the payments ledger."])] },
      ],
    };
    expect((await context.request.post("/api/v1/profile/base-resume", { headers, data: { content } })).status()).toBe(200);
    const prof = await context.request.get("/api/v1/profile", { headers });
    const put = await context.request.put("/api/v1/profile", { headers: { ...headers, "If-Match": prof.headers()["etag"] ?? "" }, data: { fullName: "Avery Example", currentTitle: "Lead Engineer", targetRole: "Senior Backend Engineer", skills: [], links: { linkedin: "", github: "", portfolio: "", website: "" } } });
    expect(put.ok(), await put.text()).toBeTruthy();
    await page.goto(PATH.profile);
    await page.getByTestId("profile-fill").click();
    await expect(page.getByTestId("records-review")).toBeVisible();
    // The words budget of this screen is the gate's recorded exception (167); the fold is held to the gate's rule.
    await expectFoldAndWords(page, "Fill review (what the resume holds)", page.getByTestId("fill-apply"), 167);
  });

  test("on a wide screen the results have one filled button: Search is outlined while there are results, filled when there are none", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await standInJobSearch(page, [listing("w1")]);
    await page.goto(PATH.findJobs);
    const filled = page.getByRole("main").locator(".btn-primary:visible, .btn-ink:visible");
    const search = page.getByRole("main").getByRole("button", { name: "Search", exact: true });
    await expect(page.getByRole("list", { name: "Jobs found" }).getByRole("listitem").first()).toBeVisible();
    await expect(search).toBeVisible();
    await expect(filled).toHaveCount(1);
    await expect(filled).toHaveText(/Tailor/);
    // Nothing found: searching again is the thing to do, so Search is the filled one.
    await page.unroute("**/api/v1/job-search?*");
    await standInJobSearch(page, []);
    await search.click();
    await expect(page.getByRole("list", { name: "Jobs found" })).toHaveCount(0);
    await expect(filled).toHaveText(["Search"]);
  });

  test("Sort and filter says what is on while it is closed", async ({ page }) => {
    await standInJobSearch(page, [listing("s1"), listing("s2", { title: "Platform Engineer", company: "Fabrikam" })]);
    await page.goto(PATH.findJobs);
    const summary = page.getByTestId("find-refine").locator("summary");
    await expect(summary).toBeVisible();
    await expect(summary).toHaveText("Sort and filter");
    await summary.click();
    await page.getByRole("button", { name: /^Employers' own sites/ }).click();
    await summary.click(); // closed again
    await expect(page.getByTestId("find-refine")).not.toHaveAttribute("open", "");
    await expect(summary).toHaveText("Sort and filter: Employers' own sites");
    await summary.click();
    await page.getByLabel("Sort by").selectOption("skills");
    await summary.click();
    await expect(summary).toContainText("Best match for my skills");
  });

  test("one place, one name: the page title, the heading and the back link say Search jobs", async ({ page }) => {
    await standInJobSearch(page, [listing("n1")]);
    await page.goto(PATH.findJobs);
    await expect(page).toHaveTitle("Search jobs · Career Studio");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Search jobs");
    await page.getByRole("list", { name: "Jobs found" }).getByRole("link").first().click();
    await expect(page.getByRole("link", { name: "Back to Search jobs" }).first()).toBeAttached();
    await expect(page.getByRole("link", { name: "Back to Find jobs" })).toHaveCount(0);
    await expect(page.getByRole("main")).not.toContainText("Find jobs");
  });
});
