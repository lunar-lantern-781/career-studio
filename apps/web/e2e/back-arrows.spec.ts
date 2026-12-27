import { expect, test } from "./fixtures";
import { pageReady, unique } from "./helpers";
import { PATH, AT, placeLink, openPlace, BACK, at, jobTab } from "./routes";

// Sprint 03, story 2: the back arrow returns to the in-app page the person came from; a typed address, a reload or a new tab
// has no such page, and then the arrow shows its fixed parent.
const headers = { "X-CareerStudio-Client": "web" };
const arrow = (page: import("@playwright/test").Page) => page.getByTestId("back-link");

async function makeJob(request: import("@playwright/test").APIRequestContext, title: string) {
  const r = await request.post("/api/v1/positions", { headers, data: { title, clientName: "Fabrikam Robotics", description: "Build robot software in C++ for the arms that move parts across the line, and keep them safe." } });
  expect(r.ok()).toBeTruthy();
  return ((await r.json()) as { id: string }).id;
}

const listing = (id: string, title: string) => ({
  id, title, company: "Fabrikam", location: "Austin, TX", remote: false, postedAt: new Date().toISOString(), source: "LinkedIn", applyUrl: null,
  description: "Build services in C# and run them on Azure. ".repeat(6), employmentType: null, salary: null, matchedSkills: ["C#"], matchedTopStrengths: 0, sources: ["LinkedIn"], categories: [],
});

test.describe("Back arrows return to where you came from", () => {
  test.beforeEach(async ({ page }) => {
    test.slow(); // the database is on another machine (about 30 ms a query)
    // A profile with a name and role: Home then shows the signed-in start page, and Profile opens as a view with Edit profile.
    const got = await page.request.get("/api/v1/profile");
    const put = await page.request.put("/api/v1/profile", {
      headers: { ...headers, "If-Match": got.headers()["etag"]! },
      data: { skills: [], links: { linkedin: "", github: "", portfolio: "", website: "" }, fullName: "Avery Example", currentTitle: "Backend engineer", currentClient: null, targetRole: "Backend Engineer" },
    });
    expect(put.ok(), `PUT /profile ${put.status()}`).toBeTruthy();
  });

  test("a job opened from My jobs, from Home, and by a typed address", async ({ page, request }) => {
    const title = unique("Back Engineer");
    const id = await makeJob(request, title);
    try {
      // Typed address: no origin, so the fixed parent.
      await page.goto(PATH.job(id));
      await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
      await expect(arrow(page)).toHaveAttribute("href", PATH.jobs);
      await expect(page.getByRole("link", { name: `Back to ${BACK.jobs}` })).toBeVisible();

      // From My jobs.
      await page.goto(PATH.jobs);
      await page.getByRole("link", { name: new RegExp(title) }).first().click();
      await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
      await expect(page.getByRole("link", { name: `Back to ${BACK.jobs}` })).toHaveAttribute("href", PATH.jobs);

      // From Home "Needs you" (a saved job with no tailored resume is listed there).
      await page.goto(PATH.today);
      await page.getByRole("list", { name: "Things that need you" }).getByRole("link", { name: new RegExp(title) }).click();
      await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
      await expect(page.getByRole("link", { name: `Back to ${BACK.today}` })).toHaveAttribute("href", PATH.today);
      // Tabs on the job page add no arrow step.
      await jobTab(page, "job").click();
      await expect(page.getByRole("link", { name: `Back to ${BACK.today}` })).toBeVisible();
      await page.getByRole("link", { name: `Back to ${BACK.today}` }).click();
      await expect(page).toHaveURL(AT.today);

      // A reload forgets the origin: the fixed parent.
      await page.goBack();
      await page.reload();
      await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
      await expect(page.getByRole("link", { name: `Back to ${BACK.jobs}` })).toBeVisible();
    } finally {
      await request.delete(`/api/v1/positions/${id}`, { headers });
    }
  });

  test("a resume opened from a job goes back to that job, and the job's own arrow goes to where the job was opened from", async ({ page, request }) => {
    const title = unique("Resume Engineer");
    const id = await makeJob(request, title);
    const resume = await request.post("/api/v1/resumes", { headers, data: { name: unique("Back resume") } });
    const resumeId = ((await resume.json()) as { id: string }).id;
    // A resume with a name in it opens as a read-only view (an empty one opens straight in the editor, which has no page arrow).
    const got = await request.get(`/api/v1/resumes/${resumeId}`);
    const body = (await got.json()) as { name: string; content: { contact: Record<string, string> }; design: unknown };
    body.content.contact.fullName = "Avery Example";
    const saved = await request.put(`/api/v1/resumes/${resumeId}`, { headers: { ...headers, "If-Match": got.headers()["etag"]! }, data: { name: body.name, content: body.content, design: body.design } });
    expect(saved.ok(), `PUT resume ${saved.status()}`).toBeTruthy();
    try {
      await page.goto(PATH.today);
      await page.getByRole("list", { name: "Things that need you" }).getByRole("link", { name: new RegExp(title) }).click();
      await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
      // The job page has no link to an arbitrary resume without a tailoring (needs AI), so go the way its links do: a client-side push.
      await page.evaluate((to) => (window as unknown as { next: { router: { push: (p: string) => void } } }).next.router.push(to), `/resumes/${resumeId}/edit`);
      await expect(page).toHaveURL(new RegExp(`/resumes/${resumeId}/edit`));
      await expect(page.getByRole("link", { name: `Back to ${title}` })).toHaveAttribute("href", PATH.job(id));
      await page.getByRole("link", { name: `Back to ${title}` }).click();
      await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
      // Loop: the job was reached from Home, not from the resume.
      await expect(page.getByRole("link", { name: `Back to ${BACK.today}` })).toHaveAttribute("href", PATH.today);
      // A resume opened directly (in a new tab): Resumes.
      const tab = await page.context().newPage();
      await tab.goto(PATH.resumeEdit(resumeId));
      await expect(tab.getByRole("link", { name: "Back to Resumes" })).toHaveAttribute("href", PATH.resumes);
      // The Resumes list and a new resume keep their fixed parents.
      await tab.goto(PATH.resumes);
      // (Changed on purpose, Sprint 04: resumes are under Me, so the list leads back to Me.)
      // (Sprint 04b: on a wide screen the Me index replaces the arrow to Me; a phone keeps the arrow.)
      await expect(tab.getByRole("link", { name: `Back to ${BACK.me}` })).toBeHidden();
      await tab.setViewportSize({ width: 390, height: 844 });
      await expect(tab.getByRole("link", { name: `Back to ${BACK.me}` })).toHaveAttribute("href", PATH.me);
      await tab.setViewportSize({ width: 1360, height: 900 });
      await tab.getByRole("link", { name: /New resume/ }).first().click();
      await expect(tab).toHaveURL(AT.resumeNew);
      await expect(tab.getByRole("link", { name: "Back to Resumes" })).toHaveAttribute("href", PATH.resumes);
    } finally {
      await request.delete(`/api/v1/positions/${id}`, { headers });
      await request.delete(`/api/v1/resumes/${resumeId}?active=true`, { headers });
    }
  });

  test("Network opened from a job's Recruiters tab goes back to the job", async ({ page, request }) => {
    const title = unique("Network Engineer");
    const id = await makeJob(request, title);
    const cid = "0190a000-0000-7000-8000-0000000000b2";
    try {
      await page.route(`**/api/v1/positions/${id}/recruiters`, (route) =>
        route.fulfill({ json: { confirmed: [], fromEmail: [], atCompany: [], search: [], company: "Fabrikam Robotics", saved: [{ id: cid, name: "Dana Lee", title: "Recruiter", company: "Fabrikam Robotics", kind: "job_contact", stage: "saved", messages: 0 }] } }),
      );
      await page.goto(PATH.job(id, "people"));
      await page.getByRole("list", { name: "Your contacts for this job" }).getByRole("listitem").click({ position: { x: 4, y: 4 } });
      await expect(page).toHaveURL(at(PATH.peopleAt(`contact=${cid}`), ""));
      await expect(page.getByRole("link", { name: `Back to ${title}` })).toHaveAttribute("href", PATH.job(id));
      await page.getByRole("link", { name: `Back to ${title}` }).click();
      await expect(page).toHaveURL(new RegExp(`/jobs/${id}`));
      // People (Network) by its own address: back to Me, where it lives now.
      await page.goto(PATH.people);
      await expect(page.getByRole("link", { name: `Back to ${BACK.me}` })).toBeHidden(); // (wide screen: the Me index replaces it)
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(page.getByRole("link", { name: `Back to ${BACK.me}` })).toHaveAttribute("href", PATH.me);
    } finally {
      await request.delete(`/api/v1/positions/${id}`, { headers });
    }
  });

  test("a listing opened from Home goes back to Home; from Find jobs, to Find jobs; typed, to Find jobs", async ({ page }) => {
    const l = listing("lb1", "Back Listing Engineer");
    await page.route("**/api/v1/job-search/latest", (route) => route.fulfill({ json: { configured: true, canSearch: true, items: [l], fetchedAt: new Date().toISOString(), searchesLeftToday: 14, total: 1 } }));
    await page.route("**/api/v1/job-search/defaults", (route) => route.fulfill({ json: { configured: true, keywords: "Backend Engineer", skillWords: "C#", location: "Austin, TX", searchesLeftToday: 15, skills: 4 } }));
    await page.route("**/api/v1/job-search?**", (route) => route.fulfill({ json: { configured: true, items: [l], fromKept: false, fetchedAt: new Date().toISOString(), searchesLeftToday: 14, page: 1, hasMore: false, skillsCompared: 4 } }));

    await page.goto(PATH.today);
    await page.getByRole("list", { name: "New jobs for you" }).getByRole("link", { name: /Back Listing Engineer/ }).first().click();
    await expect(page).toHaveURL(at(PATH.listing("lb1"), ""));
    await expect(page.getByRole("link", { name: `Back to ${BACK.today}` })).toHaveAttribute("href", PATH.today);

    await page.goto(PATH.findJobs);
    await page.getByRole("list", { name: "Jobs found" }).getByRole("link", { name: /Back Listing Engineer/ }).first().click();
    await expect(page).toHaveURL(at(PATH.listing("lb1"), ""));
    await expect(page.getByRole("link", { name: "Back to Search jobs" }).first()).toHaveAttribute("href", PATH.findJobs);

    await page.goto(PATH.listing("lb1"));
    await expect(page.getByRole("link", { name: "Back to Search jobs" }).first()).toHaveAttribute("href", PATH.findJobs);
  });

  test("A to B to A: back from A goes to A's own origin, not B", async ({ page, request }) => {
    const title = unique("Loop Engineer");
    const id = await makeJob(request, title);
    try {
      await page.goto(PATH.today);
      await page.getByRole("list", { name: "Things that need you" }).getByRole("link", { name: new RegExp(title) }).click();
      await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
      await page.getByRole("link", { name: `Back to ${BACK.today}` }).click();
      await expect(page).toHaveURL(AT.today);
      // Home to the job to Home to the job again: still Home, and Home's arrow does not exist.
      await page.getByRole("list", { name: "Things that need you" }).getByRole("link", { name: new RegExp(title) }).click();
      await expect(page.getByRole("link", { name: `Back to ${BACK.today}` })).toHaveAttribute("href", PATH.today);
      // Via Jobs and back to the job: Jobs is a place and has no arrow to lead to the job just left, and the job, being A again, keeps A's origin.
      await openPlace(page, "myJobs");
      await expect(page).toHaveURL(AT.jobs);
      await expect(page.getByRole("link", { name: /^Back to / })).toHaveCount(0);
      await page.getByRole("link", { name: new RegExp(title) }).first().click();
      await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
      await expect(page.getByRole("link", { name: `Back to ${BACK.today}` })).toHaveAttribute("href", PATH.today);
    } finally {
      await request.delete(`/api/v1/positions/${id}`, { headers });
    }
  });

  test("the From your email tab of Jobs has no back arrow, like Jobs itself (a place)", async ({ page }) => {
    await page.goto(PATH.jobsEmail);
    await expect(page.getByRole("tab", { name: /^From your email/ })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("link", { name: /^Back to / })).toHaveCount(0);
  });

  test("a profile record form shows one exit, the form's own", async ({ page }) => {
    await page.goto(PATH.profile);
    await expect(async () => {
      await page.getByRole("button", { name: "Edit profile" }).click();
      await expect(page.getByRole("button", { name: "Back to your profile" })).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 20_000 });
    await page.getByRole("tablist", { name: "Parts of your profile" }).getByRole("tab", { name: "Projects" }).click();
    await expect(async () => {
      await page.getByRole("button", { name: "Add project" }).click();
      await expect(page.getByRole("heading", { name: "Add project" })).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 20_000 });
    // One exit: the page-level arrow is gone while the form is open (the form has its own exit), and there is no arrow to Home either.
    await expect(page.getByRole("button", { name: "Back to your profile" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: /^Back to / })).toHaveCount(0);
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("button", { name: "Back to your profile" })).toBeVisible();
  });

  test("one exit on the Tailor panel", async ({ page }) => {
    await page.goto(PATH.jobs);
    await pageReady(page);
    // (Clicked again until the page, still starting up, takes it.)
    await expect(async () => {
      await page.getByRole("button", { name: "Tailor a resume" }).first().click();
      await expect(page.getByRole("heading", { name: "Tailor a resume to a job" })).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 20_000 });
    await expect(page.getByRole("button", { name: "Back to history" })).toHaveCount(1);
  });
});
