import { expect, test, type Locator, type Page } from "@playwright/test";
import { expectNoA11yViolations } from "./helpers";

// The owner's rule: a tile that opens one thing opens it wherever it is pressed, not only on its link or button.
/** What a press at this place in the tile would reach: true when it is the tile's one main link or button. */
const reaches = (tile: Locator, x: number, y: number) =>
  tile.evaluate(
    (el, [fx, fy]) => {
      el.scrollIntoView({ block: "center" });
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width * fx!, r.top + r.height * fy!);
      return Boolean(hit && hit.closest(".row-main") && el.contains(hit));
    },
    [x, y],
  );
async function wholeTile(tile: Locator) {
  await expect(tile).toBeVisible();
  for (const [x, y] of [[0.02, 0.5], [0.5, 0.06], [0.98, 0.5], [0.5, 0.94]] as const) expect(await reaches(tile, x, y), `a press at ${x}, ${y}`).toBe(true);
}
const json = (page: Page, url: string, body: unknown) => page.route(url, (route) => (route.request().method() === "GET" ? route.fulfill({ json: body }) : route.continue()));

test.describe("A tile opens wherever it is pressed", () => {
  for (const width of [1280, 390]) {
    test(`Today: the next step, each step and the lesson, ${width} wide`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await json(page, "**/api/v1/positions", { items: [] });
      await page.goto("/today");
      await wholeTile(page.locator(".hm-next"));
      const steps = page.locator(".hm-list > li");
      await expect(steps).toHaveCount(3);
      for (const step of await steps.all()) await wholeTile(step);
      await wholeTile(page.getByRole("region", { name: "Learn next" }));
      await expectNoA11yViolations(page);

      // A real press on the words of the last step, away from any link text.
      const last = steps.last();
      const box = (await last.boundingBox())!;
      await page.mouse.click(box.x + box.width - 8, box.y + box.height - 8);
      await expect(page).toHaveURL(/\/jobs/);
    });
  }

  // Every place in the tile that is not a control of its own (Tailor, the cross, "+1 more") opens it: checked on a grid, words included.
  const deadSpots = (tile: Locator) =>
    tile.evaluate((el) => {
      el.scrollIntoView({ block: "center" });
      const r = el.getBoundingClientRect();
      const dead: string[] = [];
      for (let y = 4; y < r.height - 2; y += 8)
        for (let x = 4; x < r.width - 2; x += 12) {
          const hit = document.elementFromPoint(r.left + x, r.top + y);
          const control = hit?.closest("a, button, input, select, textarea, label, summary, .description-text, .menu-wrap");
          // A rounded corner is not part of the tile: what is under it there belongs to the page.
          const corner = Math.min(x, r.width - x) < 32 && Math.min(y, r.height - y) < 32;
          if (corner && hit && !el.contains(hit)) continue;
          if (!hit || !el.contains(hit) || !control) dead.push(`${Math.round(x)},${Math.round(y)} on ${hit?.className || hit?.tagName}`);
        }
      return dead;
    });
  const now = new Date().toISOString();
  const listing = (n: number) => ({ id: `tile-${n}`, title: `Backend engineer ${n}`, company: "Fabrikam", location: "Austin, TX", remote: false, postedAt: now, source: "LinkedIn", applyUrl: null, description: "Build things.", employmentType: null, salary: null, matchedSkills: ["C#", "SQL", "Azure", "Docker", "React"], matchedTopStrengths: 1, sources: [], categories: [] });
  const lead = { id: "00000000-0000-7000-8000-00000000000a", source: "gmail", fromName: "Dana Reyes", fromAddress: "dana@example.test", subject: "A role", receivedAt: now, title: "Platform engineer", company: "Contoso", location: "Remote", terms: null, status: "new", positionId: null, method: "rules", matchedSkills: [] };

  for (const width of [1280, 390]) {
    test(`New for you: a press on the words of a tile opens the job, ${width} wide`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await json(page, "**/api/v1/job-search/latest", { configured: true, canSearch: true, items: [1, 2, 3].map(listing), fetchedAt: now, searchesLeftToday: 5, total: 3 });
      await json(page, "**/api/v1/mail/leads", { items: [lead] });
      // Someone who is set up (a role, a resume, a job): before that, Today is about getting set up and lists no emails.
      await page.route("**/api/v1/profile", async (route) => {
        const real = await route.fetch();
        await route.fulfill({ response: real, json: { ...((await real.json()) as object), currentTitle: "Backend engineer", baseResume: { id: "00000000-0000-7000-8000-00000000d001", name: "A resume" } } });
      });
      await json(page, "**/api/v1/positions", { items: [{ id: "00000000-0000-7000-8000-00000000000c", title: "A kept job", clientName: "Fabrikam", createdAt: now, updatedAt: now, tailoredCount: 1, stage: "applied" }], aiEnabled: false });
      await page.goto("/today");
      const tab = page.getByRole("tab", { name: /^New for you/ });
      const tiles = page.locator("#home-col-new .is-row");
      await expect(tiles).toHaveCount(4);
      if (width < 761) await tab.click(); // on a phone the two lists are tabs
      for (const tile of await tiles.all()) expect(await deadSpots(tile)).toEqual([]);

      // (force: the press lands on the tile's own link, which lies over the words. That is the point, and Playwright would wait for it to go.)
      // An email job: the tile does what its button does, it keeps the job and opens it.
      let added = 0;
      await page.route(`**/api/v1/mail/leads/${lead.id}/add`, (route) => {
        added++;
        return route.fulfill({ json: { ...lead, status: "added", positionId: "00000000-0000-7000-8000-00000000000b" } });
      });
      await tiles.filter({ hasText: lead.title }).getByText("Contoso").click({ force: true });
      await expect(page).toHaveURL(/\/jobs\/00000000-0000-7000-8000-00000000000b$/);
      expect(added).toBe(1);

      await page.goto("/today");
      if (width < 761) await tab.click(); // on a phone the two lists are tabs
      await tiles.filter({ hasText: "Backend engineer 2" }).getByText(/Names your skills/).click({ position: { x: 12, y: 8 }, force: true });
      await expect(page).toHaveURL(/\/jobs\/search\/tile-2$/);
    });
  }

  for (const width of [1280, 390]) {
    test(`Search, the emails, saved preparations and reminders have no dead spots, ${width} wide`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const found = [listing(1), { ...listing(2), salary: "$120,000 a year", contacts: 1, fromEmployer: true, applyUrl: "https://jobs.example/apply/2" }, { ...listing(3), matchedSkills: [], foundByMeaning: true }];
      await json(page, "**/api/v1/job-search/defaults", { configured: true, keywords: "Backend Engineer", skillWords: "C#", location: "Austin, TX", searchesLeftToday: 15, skills: 5 });
      await json(page, "**/api/v1/job-search?**", { configured: true, items: found, fromKept: false, fetchedAt: now, searchesLeftToday: 14, page: 1, hasMore: false, skillsCompared: 5 });
      await json(page, "**/api/v1/mail/leads", { items: [lead] });
      await json(page, "**/api/v1/positions", { items: [{ id: "00000000-0000-7000-8000-00000000000c", title: "A prepared job", clientName: "Fabrikam", createdAt: now, updatedAt: now, tailoredCount: 1, stage: "interviewing", hasPrep: true }], aiEnabled: false });
      await json(page, "**/api/v1/network/reminders**", { items: [{ id: "00000000-0000-7000-8000-00000000e001", contactId: "00000000-0000-7000-8000-00000000c001", contactName: "Sam Okafor", dueAt: now, note: "Write again after the interview.", doneAt: null }] });
      for (const [path, tile, count] of [["/jobs/search", ".find-job.is-row", 3], ["/jobs#email", ".lead.is-row", 1], ["/prepare#mine", ".resume-row.is-row", 1], ["/me/people#reminders", ".net-reminders .is-row", 1]] as const) {
        await page.goto("about:blank"); // so that a change of only the part after # is a visit too
        await page.goto(path);
        const tiles = page.locator(`${tile}:visible`);
        await expect(tiles, path).toHaveCount(count);
        for (const t of await tiles.all()) expect.soft(await deadSpots(t), `${path}: ${(await t.innerText()).slice(0, 60)}`).toEqual([]);
      }
      await page.goto("/jobs/search");
      await page.locator(".find-job.is-row").nth(1).getByText("Fabrikam", { exact: true }).click({ force: true });
      await expect(page).toHaveURL(/\/jobs\/search\/tile-2$/);
    });
  }

  test("no tile on Today, Jobs, Resumes, Profile and Learn has a dead spot", async ({ page }) => {
    for (const path of ["/today", "/jobs", "/me/resumes", "/me/profile", "/prepare/learn"]) {
      await page.goto(path);
      await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
      for (const tile of await page.locator(".is-row:not(.is-coming):visible").all()) expect(await deadSpots(tile), `${path}: ${(await tile.innerText()).slice(0, 60)}`).toEqual([]);
    }
  });
});
