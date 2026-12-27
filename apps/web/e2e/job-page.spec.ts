import { expect, test, type APIRequestContext, type Page } from "./fixtures";
import { expectNoA11yViolations, unique } from "./helpers";
import { PATH, AT, jobTab, jobPanel } from "./routes";

// Sprint 04, story 2: one job page for every job. The next step with its one filled button, the stage track (the only manual status),
// five tabs (Job, Resume, Reply or Note, People, Prep) with a side column on a wide screen, the folded Tailor set-up, and the unsaved listing.
// (Sprint 03's blocks and Overview tab are gone.) Calls the test setup cannot make (the AI, the inbox, the job listing service) are stood in
// for; everything else is the real API.
const headers = { "X-CareerStudio-Client": "web" };
const DESCRIPTION = "Senior Backend Engineer for a banking client.\nRequirements: C#, ASP.NET Core and SQL Server.\nNice to have: Kubernetes, Terraform.";
const created: string[] = [];

async function makeJob(request: APIRequestContext, title: string, extra: object = {}) {
  const r = await request.post("/api/v1/positions", { headers, data: { title, clientName: "Contoso Bank", description: DESCRIPTION, ...extra } });
  expect(r.status()).toBe(201);
  const id = ((await r.json()) as { id: string }).id;
  created.push(id);
  return id;
}
test.afterEach(async ({ request }) => {
  for (const id of created.splice(0)) await request.delete(`/api/v1/positions/${id}`, { headers });
});

const json = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
const TAILORED = { id: "00000000-0000-7000-8000-00000000f001", name: "Avery Example, tailored for Contoso" };
const change = (n: number, decision: "accepted" | "rejected") => ({ id: `chg_${n}`, type: "rewrite_bullet", where: "Northwind", before: `Old ${n}`, after: `New ${n}`, reason: "The job asks for it.", decision });
const tailoring = (status: "applied" | "proposed", decisions: ("accepted" | "rejected")[] = ["accepted", "accepted", "rejected"]) => ({
  id: "00000000-0000-7000-8000-00000000f100", status, method: "basic", model: null, createdAt: new Date().toISOString(),
  changes: decisions.map((d, i) => change(i + 1, d)), droppedCount: 0, tailoredResume: status === "applied" ? TAILORED : null, warnings: [],
});
async function standInTailoring(page: Page, id: string, t: object | null) {
  await page.route(`**/api/v1/positions/${id}/tailoring`, (route) => (route.request().method() === "GET" ? route.fulfill(json({ tailoring: t, aiEnabled: false })) : route.continue()));
}

const EMAIL = (over: object = {}) => ({
  leadId: "00000000-0000-7000-8000-00000000e001", fromName: "Dana Lee", fromAddress: "dana@fabrikam.example", replyTo: null,
  subject: "Backend Engineer at Fabrikam", receivedAt: new Date().toISOString(),
  body: "Hi Avery, we have a Backend Engineer role. Are you available for a call this week? What is your expected rate?", hasDraft: true, preparedAt: new Date().toISOString(), ...over,
});
const REPLY = {
  subject: "Re: Backend Engineer at Fabrikam", body: "Hello Dana,\n\nThank you. I am available this week. My expected rate is [your expected rate].\n\nBest regards,\nAvery", to: "dana@fabrikam.example",
  toFill: ["your expected rate"], warnings: [], method: "basic", model: null, createdAt: new Date().toISOString(), resumeId: TAILORED.id, resumeName: TAILORED.name,
};
/** The job as the API gives it when it came from an email (the position and its reply both carry the email). */
async function standInEmailJob(page: Page, id: string, email: object, reply: object | null) {
  await page.route(new RegExp(`/api/v1/positions/${id}$`), async (route) => {
    const real = await route.fetch();
    await route.fulfill({ response: real, json: { ...(await real.json()), sourceEmail: email } });
  });
  await page.route(`**/api/v1/positions/${id}/reply`, (route) => (route.request().method() === "GET" ? route.fulfill(json({ recruiterEmail: null, reply, sourceEmail: email })) : route.fallback()));
}
const primaries = (page: Page) => page.getByRole("main").locator(".btn-primary:visible");


const isoDaysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
const setStage = (request: APIRequestContext, id: string, stage: string, on?: string) => request.put(`/api/v1/positions/${id}/stage`, { headers, data: on ? { stage, on } : { stage } });
const card = (page: Page) => page.getByTestId("next-card");
const step = (page: Page) => page.getByTestId("next-step");

test.describe("One job page", () => {
  test.beforeEach(() => test.slow()); // the database is on another machine

  test("five tabs, a track, the next step and a side column; Note for a job that is not from an email", async ({ page, request }) => {
    const id = await makeJob(request, unique("Page role"));
    await standInTailoring(page, id, null);
    await page.goto(PATH.job(id));
    await expect(page.getByRole("tablist", { name: "This job" }).getByRole("tab")).toHaveText(["Job", "Resume", "Note", "People", "Prep"]);
    await expect(jobTab(page, "job")).toHaveAttribute("aria-selected", "true"); // a saved job opens on the posting
    await expect(page.getByRole("list", { name: "Where this job stands" }).getByRole("listitem")).toHaveText(["Saved", "Tailored", "Applied", "Interview", "Offer"]);
    await expect(page.getByTestId("stage-saved")).toHaveAttribute("aria-current", "step");
    await expect(page.getByRole("complementary", { name: "About this job" })).toContainText("Where it stands"); // the side column, wide
    // No separate Status control any more: the track is the only one.
    await expect(page.getByLabel("Status")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Yes, I applied/ })).toHaveCount(0);
    // Keyboard: arrows move along the tabs.
    await jobTab(page, "job").focus();
    await page.keyboard.press("ArrowRight");
    await expect(jobTab(page, "resume")).toHaveAttribute("aria-selected", "true");
    // A tab change adds no step to the address history, only the part.
    await expect(page).toHaveURL(new RegExp(`${PATH.job(id)}#resume$`));
  });

  test("a job from an email says so, opens on its Reply, and the Reply tab has the draft, the resume to download and nothing to paste", async ({ page, request }) => {
    const id = await makeJob(request, unique("Email role"));
    await standInTailoring(page, id, tailoring("applied"));
    await standInEmailJob(page, id, EMAIL(), REPLY);
    await page.goto(PATH.job(id));
    await expect(page.locator(".job-meta")).toContainText("Came from email (Dana Lee, today)");
    await expect(page.getByRole("tablist", { name: "This job" }).getByRole("tab")).toHaveText(["Job", "Resume", "Reply", "People", "Prep"]);
    await expect(jobTab(page, "reply")).toHaveAttribute("aria-selected", "true");
    const reply = page.getByRole("region", { name: "Reply to Dana Lee" });
    await expect(page.getByLabel(/^The recruiter's email/)).toHaveCount(0); // no paste box
    await expect(reply.getByTestId("reply-draft")).toContainText("A draft is waiting in your Gmail");
    await expect(reply.getByRole("link", { name: /^Open Gmail draft/ })).toHaveAttribute("href", /mail\.google\.com/);
    await expect(reply.getByTestId("reply-attached")).toContainText(`Resume attached: ${TAILORED.name}`);
    await expect(reply.getByTestId("reply-download")).toHaveAttribute("href", `/api/v1/resumes/${TAILORED.id}/download?format=docx`);
    await expect(reply.getByTestId("before-you-send")).toContainText("[your expected rate]");
    await expect(reply.getByLabel("Message")).toHaveValue(/Thank you\. I am available this week/);
    // The next step is the draft in Gmail (a link that opens their service), the one filled button.
    await expect(step(page)).toHaveText(/Open the draft in Gmail/);
    await expect(step(page)).toHaveAttribute("target", "_blank");
    await expect(primaries(page)).toHaveCount(1);
    await expect(page.getByRole("list", { name: "Where this job stands" })).toBeVisible();
    for (const part of [step(page), reply.getByTestId("reply-draft"), reply.getByRole("button", { name: "Copy reply" })]) await expect(part).toBeInViewport();
  });

  test("a job from an email with no reply yet: the card writes it, with nothing pasted", async ({ page, request }) => {
    const id = await makeJob(request, unique("Email no reply"));
    await standInTailoring(page, id, null);
    await standInEmailJob(page, id, EMAIL({ hasDraft: false, preparedAt: null }), null);
    let sent: { recruiterEmail?: string } = {};
    await page.route(`**/api/v1/positions/${id}/reply`, (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      sent = route.request().postDataJSON();
      return route.fulfill(json(REPLY));
    });
    await page.goto(PATH.job(id));
    const reply = page.getByRole("region", { name: "Reply to Dana Lee" });
    await expect(reply.getByTestId("reply-source")).toContainText("Are you available for a call this week?");
    await expect(step(page)).toHaveText("Tailor & draft reply"); // changed on purpose (Sprint 04b story 3): one action tailors and drafts the reply
    await expect(primaries(page)).toHaveCount(1);
    await expect(reply.getByRole("button", { name: "Write reply" })).not.toHaveClass(/btn-primary/);
    // Changed on purpose (Sprint 04b story 3): the next step now tailors and drafts in one action (own test in jobs-list.spec.ts); the Reply tab still writes just the reply.
    await reply.getByRole("button", { name: "Write reply" }).click();
    await expect(reply.getByLabel("Subject")).toHaveValue("Re: Backend Engineer at Fabrikam");
    expect(sent.recruiterEmail).toContain("From: Dana Lee <dana@fabrikam.example>");
    expect(sent.recruiterEmail).toContain("What is your expected rate?");
  });

  test("an email that can no longer be read says so, with the paste box as the way out", async ({ page, request }) => {
    const id = await makeJob(request, unique("Email gone"));
    await standInTailoring(page, id, null);
    await standInEmailJob(page, id, EMAIL({ body: "   ", hasDraft: false }), null);
    await page.goto(PATH.job(id, "reply"));
    await expect(page.getByTestId("reply-source-gone")).toContainText("can no longer be read");
    await expect(page.getByLabel(/^The recruiter's email/)).toBeVisible();
  });

  test("a pasted job keeps its Note with the paste box", async ({ page, request }) => {
    const id = await makeJob(request, unique("Pasted role"));
    await standInTailoring(page, id, null);
    let sent = "";
    await page.route(`**/api/v1/positions/${id}/reply`, (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      sent = route.request().postDataJSON().recruiterEmail;
      return route.fulfill(json(REPLY));
    });
    await page.goto(PATH.job(id, "reply"));
    await expect(jobTab(page, "reply")).toHaveText(/^Note/);
    const reply = jobPanel(page, "reply").getByRole("region", { name: "Reply to the recruiter" });
    await reply.getByLabel(/^The recruiter's email/).fill("From: Priya <p@agency.example>\nSubject: Role\n\nAre you free?");
    await reply.getByRole("button", { name: "Write reply" }).click();
    await expect(reply.getByLabel("Subject")).toHaveValue("Re: Backend Engineer at Fabrikam");
    expect(sent).toContain("Are you free?");
  });

  test("Saved: Tailor my resume proposes at once; the set-up is folded and the changes show first", async ({ page, request }) => {
    const id = await makeJob(request, unique("Tailor role"));
    let proposed = false;
    await page.route(`**/api/v1/positions/${id}/tailoring`, (route) => {
      if (route.request().method() === "GET") return route.fulfill(json({ tailoring: proposed ? tailoring("proposed") : null, aiEnabled: false }));
      proposed = true;
      return route.fulfill(json(tailoring("proposed")));
    });
    await page.goto(PATH.job(id));
    await expect(step(page)).toHaveText("Tailor my resume");
    await expect(primaries(page)).toHaveCount(1);
    await step(page).click();
    // One click: the Resume tab opens with the proposed changes listed, and the set-up (which resume, length, extra positions) is folded.
    await expect(jobTab(page, "resume")).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("group", { name: "Proposed changes" })).toBeVisible();
    await expect(page.getByTestId("tailor-setup")).not.toHaveAttribute("open", "");
    await page.getByTestId("tailor-setup").locator("summary").click();
    await expect(page.getByLabel("Length of the tailored resume")).toBeVisible();
    // The page has one filled button now: Create and preview. The next step is drawn plain beside it.
    await expect(primaries(page)).toHaveCount(1);
    await expect(primaries(page)).toHaveText("Create and preview");
    await expect(step(page)).not.toHaveClass(/btn-primary/);
  });

  test("Tailored: Apply on their site opens in a new tab; the resume downloads; 'I applied another way' moves it to Applied", async ({ page, request }) => {
    const id = await makeJob(request, unique("Apply role"), { applyUrl: "https://jobs.example/apply/9", source: "LinkedIn" });
    await standInTailoring(page, id, tailoring("applied"));
    await page.goto(PATH.job(id));
    await expect(page.getByTestId("stage-tailored")).toHaveAttribute("aria-current", "step");
    await expect(step(page)).toHaveText(/Apply on LinkedIn/);
    await expect(step(page)).toHaveAttribute("href", "https://jobs.example/apply/9");
    await expect(step(page)).toHaveAttribute("target", "_blank");
    await expect(step(page)).toHaveAttribute("rel", /noopener/);
    await expect(card(page)).toContainText("nothing is applied for you");
    await expect(page.getByTestId("next-download")).toHaveAttribute("href", `/api/v1/resumes/${TAILORED.id}/download?format=docx`);
    await expect(primaries(page)).toHaveCount(1);
    await page.getByTestId("next-applied-elsewhere").click();
    await expect(page.getByTestId("stage-applied")).toHaveAttribute("aria-current", "step");
    await expect(step(page)).toHaveText("Start interview prep"); // applied less than a week ago: preparing, not a follow-up
    expect(((await (await request.get(`/api/v1/positions/${id}`)).json()) as { stage: string }).stage).toBe("applied");
  });

  test("Applied a week ago: Write a follow-up; Interview asks the date; Offer writes a reply", async ({ page, request }) => {
    const id = await makeJob(request, unique("Stage role"));
    await standInTailoring(page, id, tailoring("applied"));
    expect((await setStage(request, id, "applied", isoDaysAgo(8))).ok()).toBeTruthy();
    await page.goto(PATH.job(id));
    await expect(jobTab(page, "people")).toHaveAttribute("aria-selected", "true"); // applied opens on the people
    await expect(step(page)).toHaveText("Write a follow-up");
    // Interview: the track asks for the date (it may be left empty), then the card practises.
    await page.getByTestId("stage-interviewing").click();
    await page.getByLabel(/^Interview date/).fill(new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10));
    await page.getByTestId("stage-interview-set").click();
    await expect(page.getByTestId("stage-interviewing")).toHaveAttribute("aria-current", "step");
    await expect(step(page)).toHaveText(/^(Start interview prep|Practise the next question)$/);
    await expect(page.getByRole("complementary", { name: "About this job" })).toContainText("Interview");
    // Offer.
    await page.getByTestId("stage-offer").click();
    await expect(page.getByTestId("stage-offer")).toHaveAttribute("aria-current", "step");
    await expect(step(page)).toHaveText("Write a reply");
    expect(((await (await request.get(`/api/v1/positions/${id}`)).json()) as { stage: string }).stage).toBe("offer");
    // Tailored cannot be set by hand: it follows from the resume.
    await expect(page.getByTestId("stage-tailored")).toHaveAttribute("aria-disabled", "true");
  });

  test("Not going ahead is in the menu, leaves no filled button, and Undo brings it back", async ({ page, request }) => {
    const id = await makeJob(request, unique("Closed role"));
    await standInTailoring(page, id, null);
    await page.goto(PATH.job(id));
    await page.getByRole("button", { name: "More: not going ahead, delete" }).click();
    await page.getByRole("menuitem", { name: "Not going ahead" }).click();
    await expect(page.getByText("Not going ahead with this job.").first()).toBeVisible();
    await expect(primaries(page)).toHaveCount(0);
    await page.getByTestId("next-reopen").click();
    await expect(page.getByTestId("stage-saved")).toHaveAttribute("aria-current", "step");
    await expect(step(page)).toHaveText("Tailor my resume");
  });

  test("Undo of Not going ahead brings back the stage it was at, with its dates, also after a reload; Undo asks the server to reopen", async ({ page, request }) => {
    const id = await makeJob(request, unique("Reopen role"));
    await standInTailoring(page, id, null);
    const interview = new Date(Date.now() + 5 * 86_400_000).toISOString();
    expect((await setStage(request, id, "applied", isoDaysAgo(3))).ok()).toBeTruthy();
    expect((await setStage(request, id, "interviewing", interview)).ok()).toBeTruthy();
    const before = (await (await request.get(`/api/v1/positions/${id}`)).json()) as { track: { appliedAt: string; interviewAt: string } };
    const bodies: unknown[] = [];
    page.on("request", (r) => {
      if (r.method() === "PUT" && r.url().endsWith(`/positions/${id}/stage`)) bodies.push(r.postDataJSON());
    });
    await page.goto(PATH.job(id));
    await page.getByRole("button", { name: "More: not going ahead, delete" }).click();
    await page.getByRole("menuitem", { name: "Not going ahead" }).click();
    await expect(page.getByText("Not going ahead with this job.").first()).toBeVisible();
    await page.reload(); // nothing is remembered in the page: the server knows where it was
    await page.getByTestId("next-reopen").click();
    await expect(page.getByTestId("stage-interviewing")).toHaveAttribute("aria-current", "step");
    expect(bodies.at(-1)).toEqual({ stage: "reopen" });
    const after = (await (await request.get(`/api/v1/positions/${id}`)).json()) as { stage: string; track: { appliedAt: string; interviewAt: string } };
    expect(after.stage).toBe("interviewing");
    expect(after.track.appliedAt).toBe(before.track.appliedAt);
    expect(after.track.interviewAt).toBe(before.track.interviewAt);
    await page.reload();
    await expect(page.getByTestId("stage-interviewing")).toHaveAttribute("aria-current", "step");
  });

  test("the stage track: reached stages are said, the date box takes focus and Cancel gives it back, Saved asks first, a stage that cannot be pressed says why", async ({ page, request }) => {
    const id = await makeJob(request, unique("Track role"));
    await standInTailoring(page, id, tailoring("applied"));
    expect((await setStage(request, id, "applied", isoDaysAgo(2))).ok()).toBeTruthy();
    await page.goto(PATH.job(id));
    await expect(page.getByTestId("stage-saved")).toContainText("(reached)");
    await expect(page.getByTestId("stage-tailored")).toContainText("(reached)");
    await expect(page.getByTestId("stage-applied")).not.toContainText("(reached)"); // the one it is at is "current", not "reached"
    // Interview: the date box takes the focus; Cancel gives it back to Interview.
    await page.getByTestId("stage-interviewing").click();
    await expect(page.getByLabel(/^Interview date/)).toBeFocused();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByTestId("stage-interviewing")).toBeFocused();
    // A stage that follows from the resume says why it does nothing.
    await page.getByTestId("stage-tailored").click({ force: true }); // aria-disabled: the tool will not press it by itself, a person can
    await expect(page.getByTestId("track-why")).toContainText("follows from having a tailored resume");
    // Back to Saved clears dates: it asks first, and Cancel leaves everything.
    await page.getByTestId("stage-saved").click();
    const dialog = page.getByRole("dialog", { name: "Move back to Saved?" });
    await expect(dialog).toContainText("This clears the dates you gave");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByTestId("stage-applied")).toHaveAttribute("aria-current", "step");
    await page.getByTestId("stage-saved").click();
    await dialog.getByRole("button", { name: "Move back to Saved" }).click();
    // Saved with a tailored resume is shown as Tailored (that follows from the resume); the stored stage is Saved.
    await expect(page.getByTestId("stage-tailored")).toHaveAttribute("aria-current", "step");
    expect(((await (await request.get(`/api/v1/positions/${id}`)).json()) as { stage: string }).stage).toBe("saved");
  });

  test("the bar's count is asked for again at once after a stage change", async ({ page, request }) => {
    const id = await makeJob(request, unique("Count role"));
    await standInTailoring(page, id, null);
    let asked = 0;
    await page.route(/\/api\/v1\/today(\?.*)?$/, (route) => {
      if (route.request().method() === "GET") asked++;
      return route.fallback();
    });
    await page.goto(PATH.job(id));
    await expect.poll(() => asked).toBeGreaterThan(0);
    const before = asked;
    await page.getByTestId("stage-applied").click();
    await expect(page.getByTestId("stage-applied")).toHaveAttribute("aria-current", "step");
    await expect.poll(() => asked).toBeGreaterThan(before);
  });

  test("People and Prep tabs hold what they did: contacts for the job, and the preparation", async ({ page, request }) => {
    const id = await makeJob(request, unique("People role"));
    await standInTailoring(page, id, null);
    await page.route(`**/api/v1/positions/${id}/recruiters`, (route) =>
      route.fulfill(json({ confirmed: [], fromEmail: [], atCompany: [], search: [], company: "Contoso Bank", saved: [{ id: "0190a000-0000-7000-8000-0000000000c1", name: "Dana Lee", title: "Recruiter", company: "Contoso Bank", kind: "job_contact", stage: "saved", messages: 0 }] })),
    );
    await page.goto(PATH.job(id, "people"));
    const people = jobPanel(page, "people");
    await expect(people.getByRole("list", { name: "Your contacts for this job" })).toContainText("Dana Lee");
    await expect(people.getByRole("button", { name: /^Write to Dana Lee/ })).toBeVisible();
    await people.getByTestId("people-find").click();
    await expect(page.getByRole("heading", { name: "Named on this job" })).toBeVisible();
    await page.getByTestId("side-people").click(); // the side column leads here too
    await expect(jobTab(page, "people")).toHaveAttribute("aria-selected", "true");
    await jobTab(page, "prep").click();
    await expect(jobPanel(page, "prep").getByRole("heading", { name: "Prepare for the interview" })).toBeVisible();
  });

  test("on a phone: no side column, the next step is above the fold, tabs fit", async ({ page, request }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const id = await makeJob(request, unique("Phone role"));
    await standInTailoring(page, id, null);
    await page.goto(PATH.job(id));
    await expect(page.getByRole("complementary", { name: "About this job" })).toHaveCount(0);
    await expect(step(page)).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    for (const key of ["resume", "reply", "people", "prep"] as const) {
      await jobTab(page, key).click();
      await expect(jobTab(page, key)).toHaveAttribute("aria-selected", "true");
    }
    await expect(primaries(page)).toHaveCount(1);
  });

  for (const mode of ["light", "dark"] as const) {
    for (const [label, size] of [["desktop", { width: 1360, height: 900 }], ["phone", { width: 390, height: 844 }]] as const) {
      test(`axe: a job's page, ${mode}, ${label}`, async ({ page, request }) => {
        await page.setViewportSize(size);
        await page.addInitScript((m) => localStorage.setItem("careerstudio:theme", JSON.stringify({ mode: m })), mode);
        const id = await makeJob(request, unique(`Axe ${mode} ${label}`), { applyUrl: "https://jobs.example/apply/3", source: "LinkedIn" });
        await standInTailoring(page, id, tailoring("applied"));
        await standInEmailJob(page, id, EMAIL(), REPLY);
        await page.route(`**/api/v1/positions/${id}/prep`, (route) => route.fulfill(json({ prep: null })));
        await page.goto(PATH.job(id));
        await expect(page.getByRole("heading", { name: "Reply to Dana Lee" })).toBeVisible();
        if (mode === "dark") await expect(page.locator("html")).toHaveAttribute("data-mode", "dark");
        await expectNoA11yViolations(page);
        if (process.env.LOOK_SHOTS) {
          await page.waitForTimeout(1200);
          await page.screenshot({ path: `${process.env.LOOK_SHOTS}/job-v2-${label}-${mode}.png`, fullPage: label === "phone" });
        }
        for (const key of ["resume", "people", "prep", "job"] as const) {
          await jobTab(page, key).click();
          await expectNoA11yViolations(page);
        }
      });
    }
  }
});

test.describe("A listing is the same page, not in the list yet", () => {
  test.beforeEach(() => test.slow());
  const l = { id: "lj1", title: "Listing Page Engineer", company: "Fabrikam", location: "Austin, TX", remote: false, postedAt: new Date().toISOString(), source: "LinkedIn", applyUrl: "https://jobs.example/apply/lj1", description: "Build services in C# and run them on Azure. ".repeat(6), employmentType: "FULLTIME", salary: "$150k to $170k", matchedSkills: ["C#"], matchedTopStrengths: 0, sources: ["LinkedIn"], categories: [] };
  async function standInListing(page: Page, view: object = {}) {
    await page.route("**/api/v1/job-search/latest", (route) => route.fulfill(json({ configured: true, canSearch: true, items: [l], fetchedAt: new Date().toISOString(), searchesLeftToday: 14, total: 1 })));
    await page.route("**/api/v1/job-search/listings/lj1/open", (route) => route.fulfill(json({ listing: l, capturedAt: new Date().toISOString(), mayBeClosed: false, positionId: null, dismissedAt: null, ...view })));
  }

  test("the track says it is not in the list yet; Tailor is the one filled button; Save for later keeps it", async ({ page, request }) => {
    await standInListing(page);
    await page.goto(PATH.listing("lj1"));
    await expect(page.getByRole("heading", { level: 1, name: "Listing Page Engineer" })).toBeVisible();
    await expect(page.getByText("Not in your list yet", { exact: false }).first()).toBeVisible();
    await expect(page.getByRole("tablist", { name: "This job" }).getByRole("tab")).toHaveText(["Job", "Resume", "Note", "People", "Prep"]);
    await expect(step(page)).toHaveText("Tailor my resume");
    await expect(primaries(page)).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Not for me" })).toBeVisible();
    await page.getByTestId("save-for-later").click();
    await expect(page).toHaveURL(AT.anyJob());
    const id = new URL(page.url()).pathname.split("/").pop()!;
    created.push(id);
    await expect(page.getByRole("heading", { level: 1, name: "Listing Page Engineer" })).toBeVisible();
    await expect(page.getByTestId("stage-saved")).toHaveAttribute("aria-current", "step");
  });

  test("a listing that may be closed says so; Not for me hides it and can be undone", async ({ page }) => {
    await standInListing(page, { mayBeClosed: true });
    const calls: string[] = [];
    await page.route("**/api/v1/job-search/listings/lj1/dismiss", (route) => {
      calls.push(route.request().method());
      return route.fulfill(json({ listing: l, capturedAt: new Date().toISOString(), mayBeClosed: false, positionId: null, dismissedAt: route.request().method() === "POST" ? new Date().toISOString() : null }));
    });
    await page.goto(PATH.listing("lj1"));
    await expect(page.getByTestId("may-be-closed")).toHaveText("This listing may be closed");
    await page.getByTestId("not-for-me").click();
    await expect(page.getByText("Hidden: you will not see this one under what is new.")).toBeVisible();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByText("Hidden: you will not see this one")).toHaveCount(0);
    expect(calls).toEqual(["POST", "DELETE"]);
  });

  test("a listing that became a job opens that job's page", async ({ page, request }) => {
    const id = await makeJob(request, unique("Became a job"));
    await standInListing(page, { positionId: id });
    await standInTailoring(page, id, null);
    await page.goto(PATH.listing("lj1"));
    await expect(page).toHaveURL(new RegExp(`${PATH.job(id)}`));
  });
});

test.describe("Asked too often: a calm message, not a broken page", () => {
  test.beforeEach(() => test.slow());
  const tooMany = { status: 429, contentType: "application/problem+json", headers: { "Retry-After": "60" }, body: JSON.stringify({ status: 429, code: "rate_limited", title: "Too many requests", detail: "Slow down." }) };
  const l = { id: "lr1", title: "Rate Limited Engineer", company: "Fabrikam", location: "Austin, TX", remote: false, postedAt: new Date().toISOString(), source: "LinkedIn", applyUrl: null, description: "Build services in C# and run them on Azure. ".repeat(6), employmentType: null, salary: null, matchedSkills: [], matchedTopStrengths: 0, sources: ["LinkedIn"], categories: [] };

  test("a listing that cannot be opened because of the limit says so, with a way to try again", async ({ page }) => {
    await page.route("**/api/v1/job-search/latest", (route) => route.fulfill(json({ configured: true, canSearch: true, items: [], fetchedAt: new Date().toISOString(), searchesLeftToday: 14, total: 0 })));
    await page.route("**/api/v1/job-search/listings/lr1/open", (route) => route.fulfill(tooMany));
    await page.goto(PATH.listing("lr1"));
    await expect(page.getByTestId("slow-down")).toContainText("Too many at once. Try again in a minute.");
    await expect(page.getByText("This listing is not here any more")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
    await expectNoA11yViolations(page);
  });

  test("a listing the page already has is still shown, with the same calm note, and Not for me says it too", async ({ page }) => {
    await page.route("**/api/v1/job-search/latest", (route) => route.fulfill(json({ configured: true, canSearch: true, items: [l], fetchedAt: new Date().toISOString(), searchesLeftToday: 14, total: 1 })));
    await page.route("**/api/v1/job-search/listings/lr1/open", (route) => route.fulfill(tooMany));
    await page.route("**/api/v1/job-search/listings/lr1/dismiss", (route) => route.fulfill(tooMany));
    await page.goto(PATH.listing("lr1"));
    await expect(page.getByRole("heading", { level: 1, name: "Rate Limited Engineer" })).toBeVisible();
    await expect(page.getByTestId("slow-down-note")).toContainText("Too many at once. Try again in a minute.");
    await page.getByTestId("not-for-me").click();
    await expect(page.getByRole("alert").filter({ hasText: "Too many at once. Try again in a minute." })).toBeVisible();
    await expect(page.getByText("Hidden: you will not see this one")).toHaveCount(0);
  });

  test("Not for me on Today's New for you puts the row back and says so calmly", async ({ page }) => {
    await page.route("**/api/v1/profile", async (route) => {
      const real = await route.fetch();
      const body = (await real.json()) as Record<string, unknown>;
      await route.fulfill({ response: real, json: { ...body, fullName: "Avery Example", currentTitle: "Backend engineer", baseResume: { id: "00000000-0000-7000-8000-00000000d001", name: "Avery base", updatedAt: new Date().toISOString() } } });
    });
    await page.route("**/api/v1/positions", (route) => (route.request().method() === "GET" ? route.fulfill(json({ items: [{ id: "00000000-0000-7000-8000-0000000000a1", title: "Existing role", clientName: "Contoso", stage: "applied", tailoredCount: 1, hasPrep: false, hasReply: false, createdAt: new Date().toISOString(), analysis: null }], aiEnabled: false })) : route.fallback()));
    await page.route("**/api/v1/network/reminders**", (route) => route.fulfill(json({ items: [] })));
    await page.route("**/api/v1/job-search/latest", (route) => route.fulfill(json({ configured: true, canSearch: true, items: [l], fetchedAt: new Date().toISOString(), searchesLeftToday: 14, total: 1 })));
    await page.route("**/api/v1/job-search/listings/lr1/dismiss", (route) => route.fulfill(tooMany));
    await page.goto(PATH.today);
    const row = page.getByRole("link", { name: "Rate Limited Engineer" }).first();
    await expect(row).toBeVisible();
    await page.getByRole("button", { name: "Not for me: Rate Limited Engineer" }).first().click();
    await expect(page.getByText("Too many at once. Try again in a minute.").first()).toBeVisible();
    await expect(row).toBeVisible(); // the row is back: nothing was hidden
  });
});

