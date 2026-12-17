import { expect, test, type APIRequestContext, type Page } from "./fixtures";
import { expectNoA11yViolations, unique } from "./helpers";

// Sprint 03, story 3: one job, one page. The blocks (Resume, Reply, People, Interview prep), the email landing, the one-step tailor
// from a listing and the one filled button. Calls the test setup cannot make (the AI, the inbox, the job listing service) are stood in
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

test.describe("One job, one page", () => {
  test.beforeEach(() => test.slow()); // the database is on another machine

  test("the blocks stand side by side on a wide screen, and the deep views are tabs", async ({ page, request }) => {
    const id = await makeJob(request, unique("Blocks role"));
    await standInTailoring(page, id, null);
    await page.goto(`/jobs/${id}`);
    const tabs = page.getByRole("tablist", { name: "Parts of this job" }).getByRole("tab");
    await expect(tabs).toHaveText(["Overview", "Match", "Tailor", "Interview prep", "Job description"]);
    if (process.env.LOOK_SHOTS) {
      await page.waitForTimeout(1200);
      await page.screenshot({ path: `${process.env.LOOK_SHOTS}/job-page-overview-desktop.png` });
    }
    await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "true");
    for (const name of ["Resume", "Reply to the recruiter", "People", "Interview prep"]) await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
    // Two columns: Resume and Reply are on the same row, Resume to the left.
    const resume = (await page.getByTestId("block-resume").boundingBox())!;
    const reply = (await page.getByRole("region", { name: "Reply to the recruiter" }).boundingBox())!;
    expect(reply.x).toBeGreaterThan(resume.x + resume.width - 2);
    expect(Math.abs(reply.y - resume.y)).toBeLessThan(4);
    // A deep tab replaces the blocks; Overview brings them back.
    await tabs.nth(1).click();
    await expect(page.getByTestId("block-resume")).toBeHidden();
    await tabs.nth(0).click();
    await expect(page.getByTestId("block-resume")).toBeVisible();
    // Keyboard order follows the blocks: the Resume block's heading comes before the Reply block's.
    const order = await page.getByRole("main").getByRole("heading", { level: 2 }).allTextContents();
    expect(order.indexOf("Resume")).toBeLessThan(order.indexOf("Reply to the recruiter"));
  });

  test("a job from an email lands on its reply: the email, the draft, the resume to download, and nothing to paste", async ({ page, request }) => {
    const id = await makeJob(request, unique("Email role"));
    await standInTailoring(page, id, tailoring("applied"));
    await standInEmailJob(page, id, EMAIL(), REPLY);
    await page.goto(`/jobs/${id}#reply`);
    await expect(page.getByText("Came from email (Dana Lee, today)")).toBeVisible();
    const reply = page.getByRole("region", { name: "Reply to Dana Lee" });
    await expect(reply).toBeVisible();
    await expect(page.getByLabel(/^The recruiter's email/)).toHaveCount(0); // no paste box
    await expect(reply.getByTestId("reply-draft")).toContainText("A draft is waiting in your Gmail");
    await expect(reply.getByRole("link", { name: /^Open Gmail draft/ })).toHaveAttribute("href", /mail\.google\.com/);
    await expect(reply.getByTestId("reply-attached")).toContainText(`Resume attached: ${TAILORED.name}`);
    await expect(reply.getByTestId("reply-download")).toHaveAttribute("href", `/api/v1/resumes/${TAILORED.id}/download?format=docx`);
    await expect(reply.getByTestId("before-you-send")).toContainText("[your expected rate]");
    await expect(reply.getByLabel("Message")).toHaveValue(/Thank you\. I am available this week/);
    // The stored reply is the first thing on the page, with the download: all of it on the first screen of a desktop.
    for (const part of [reply.getByTestId("reply-draft"), reply.getByTestId("reply-download"), reply.getByTestId("before-you-send"), reply.getByRole("button", { name: "Copy reply" })])
      await expect(part).toBeInViewport();
    // The email stays one tab away.
    await page.getByRole("tab", { name: "Email" }).click();
    await expect(page.getByRole("tabpanel", { name: "Email" })).toContainText("What is your expected rate?");
    await expect(page.getByRole("tabpanel", { name: "Email" })).toContainText("dana@fabrikam.example");
    // Without a header from the address, a job from an email still opens on its reply.
    await page.goto(`/jobs/${id}`);
    await expect(page.getByRole("region", { name: "Reply to Dana Lee" })).toBeVisible();
  });

  test("a job from an email with no reply yet shows the email and one prefilled 'Write reply'", async ({ page, request }) => {
    const id = await makeJob(request, unique("Email no reply"));
    await standInTailoring(page, id, tailoring("applied"));
    await standInEmailJob(page, id, EMAIL({ hasDraft: false, preparedAt: null }), null);
    let sent: { recruiterEmail?: string } = {};
    await page.route(`**/api/v1/positions/${id}/reply`, (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      sent = route.request().postDataJSON();
      return route.fulfill(json(REPLY));
    });
    await page.goto(`/jobs/${id}#reply`);
    const reply = page.getByRole("region", { name: "Reply to Dana Lee" });
    await expect(reply.getByTestId("reply-source")).toContainText("Are you available for a call this week?");
    await expect(page.getByLabel(/^The recruiter's email/)).toHaveCount(0);
    const write = reply.getByRole("button", { name: "Write reply" });
    await expect(write).toHaveClass(/btn-primary/);
    await expect(primaries(page)).toHaveCount(1); // the one filled button on the page
    await write.click();
    await expect(reply.getByRole("heading", { name: "Your reply" })).toBeFocused();
    // Written from the email the job came from, with its sender and subject: nothing was typed.
    expect(sent.recruiterEmail).toContain("From: Dana Lee <dana@fabrikam.example>");
    expect(sent.recruiterEmail).toContain("Subject: Backend Engineer at Fabrikam");
    expect(sent.recruiterEmail).toContain("What is your expected rate?");
    await expect(reply.getByRole("button", { name: "Write it again" })).not.toHaveClass(/btn-primary/);
  });

  test("an email that can no longer be read says so, with the paste box as the way out", async ({ page, request }) => {
    const id = await makeJob(request, unique("Email gone"));
    await standInTailoring(page, id, null);
    await standInEmailJob(page, id, EMAIL({ body: "   ", hasDraft: false }), null);
    await page.goto(`/jobs/${id}#reply`);
    await expect(page.getByTestId("reply-source-gone")).toContainText("can no longer be read");
    await expect(page.getByLabel(/^The recruiter's email/)).toBeVisible();
  });

  test("a pasted job keeps the paste box and writes the reply from it", async ({ page, request }) => {
    const id = await makeJob(request, unique("Pasted role"));
    await standInTailoring(page, id, null);
    let sent = "";
    await page.route(`**/api/v1/positions/${id}/reply`, (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      sent = route.request().postDataJSON().recruiterEmail;
      return route.fulfill(json(REPLY));
    });
    await page.goto(`/jobs/${id}`);
    await expect(page.getByText(/^Came from email/)).toHaveCount(0);
    const reply = page.getByRole("region", { name: "Reply to the recruiter" });
    await reply.getByLabel(/^The recruiter's email/).fill("From: Priya <p@agency.example>\nSubject: Role\n\nAre you free?");
    await reply.getByRole("button", { name: "Write reply" }).click();
    await expect(reply.getByLabel("Subject")).toHaveValue("Re: Backend Engineer at Fabrikam");
    expect(sent).toContain("Are you free?");
  });

  test("the Resume block: download, preview, edit, 'N of M changes used' and Adjust", async ({ page, request }) => {
    const id = await makeJob(request, unique("Resume block"));
    await standInTailoring(page, id, tailoring("applied"));
    await page.goto(`/jobs/${id}`);
    const block = page.getByTestId("block-resume");
    await expect(block).toContainText(TAILORED.name);
    await expect(block.getByTestId("resume-download")).toHaveAttribute("href", `/api/v1/resumes/${TAILORED.id}/download?format=docx`);
    await expect(block.getByTestId("resume-edit")).toHaveAttribute("href", `/resumes/${TAILORED.id}/edit`);
    await expect(block.getByTestId("resume-changes")).toContainText("2 of 3 changes used");
    // Adjust leads to the Tailor tab (the adjust list itself is the next story's); Preview opens the preview there.
    await block.getByTestId("resume-adjust").click();
    await expect(page.getByRole("tab", { name: "Tailor" })).toHaveAttribute("aria-selected", "true");
    await expect(page).toHaveURL(/#tailor$/);
    await page.getByRole("tab", { name: "Overview" }).click();
    await block.getByTestId("resume-preview").click();
    await expect(page.getByRole("tab", { name: "Tailor" })).toHaveAttribute("aria-selected", "true");
  });

  test("the Resume block with nothing tailored yet leads to Tailor; with changes waiting it says so", async ({ page, request }) => {
    const id = await makeJob(request, unique("Resume none"));
    await standInTailoring(page, id, null);
    await page.goto(`/jobs/${id}`);
    await expect(page.getByTestId("resume-none")).toContainText("No tailored resume yet");
    await page.getByTestId("resume-open-tailor").click();
    await expect(page.getByRole("tab", { name: "Tailor" })).toHaveAttribute("aria-selected", "true");
    // Waiting proposal.
    const other = await makeJob(request, unique("Resume waiting"));
    await standInTailoring(page, other, tailoring("proposed"));
    await page.goto(`/jobs/${other}`);
    // Changes waiting for a yes open the job on its Tailor tab; the Resume block says so too.
    await expect(page.getByRole("tab", { name: "Tailor" })).toHaveAttribute("aria-selected", "true");
    await page.getByRole("tab", { name: "Overview" }).click();
    await expect(page.getByTestId("resume-none")).toContainText("3 changes are proposed");
    await expect(page.getByTestId("block-resume").getByRole("button", { name: "Review changes" })).toBeVisible();
  });

  test("the People block lists the contacts for the job, with Write, Add someone and Find recruiters", async ({ page, request }) => {
    const id = await makeJob(request, unique("People role"));
    await standInTailoring(page, id, null);
    await page.route(`**/api/v1/positions/${id}/recruiters`, (route) =>
      route.fulfill(json({ confirmed: [], fromEmail: [], atCompany: [], search: [], company: "Contoso Bank", saved: [{ id: "0190a000-0000-7000-8000-0000000000c1", name: "Dana Lee", title: "Recruiter", company: "Contoso Bank", kind: "job_contact", stage: "saved", messages: 0 }] })),
    );
    await page.goto(`/jobs/${id}`);
    const people = page.getByTestId("people-find").locator("xpath=ancestor::div[contains(@class,'job-block')]");
    await expect(people.getByRole("list", { name: "Your contacts for this job" })).toContainText("Dana Lee");
    await expect(people.getByRole("button", { name: /^Write to Dana Lee/ })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Named on this job" })).toBeHidden();
    await people.getByTestId("people-find").click();
    await expect(page.getByRole("heading", { name: "Named on this job" })).toBeVisible();
    await people.getByTestId("people-add").click();
    await expect(people.getByRole("button", { name: "Add someone" })).toHaveAttribute("aria-expanded", "true");
  });

  test("the Interview prep block: ready count and Open, or Prepare", async ({ page, request }) => {
    const id = await makeJob(request, unique("Prep role"));
    await standInTailoring(page, id, null);
    const prep = {
      roleFocus: "Build the payments platform.", expectations: [{ area: "C#", why: "The job names it.", evidence: "Requirements: C#" }],
      topics: [{ topic: "SQL", priority: "high", status: "refresh", profileSkill: "SQL Server", whatToKnow: ["Index seeks"], evidence: "" }],
      questions: [
        { question: "Tell me about a hard bug.", kind: "behavioral", topic: "", goodAnswer: [] },
        { question: "How does async free a thread?", kind: "technical", topic: "C#", goodAnswer: ["No thread waits"] },
      ],
      stories: [], method: "basic", model: null, createdAt: new Date().toISOString(), warnings: [],
    };
    await page.route(`**/api/v1/positions/${id}/prep`, (route) => route.fulfill(json({ prep })));
    await page.goto(`/jobs/${id}`);
    const block = page.getByTestId("block-prep");
    await expect(block).toContainText("Ready: 2 questions, 1 topic");
    await block.getByTestId("prep-open").click();
    await expect(page.getByRole("tab", { name: "Interview prep" })).toHaveAttribute("aria-selected", "true");
    // None yet: Prepare opens the preparation and starts it.
    const bare = await makeJob(request, unique("Prep none"));
    await standInTailoring(page, bare, null);
    await page.route(`**/api/v1/positions/${bare}/prep`, (route) => (route.request().method() === "GET" ? route.fulfill(json({ prep: null })) : route.fulfill(json(prep))));
    await page.goto(`/jobs/${bare}`);
    await expect(page.getByTestId("block-prep")).toContainText("Not prepared yet");
    await page.getByTestId("prep-prepare").click();
    await expect(page.getByRole("tab", { name: "Interview prep" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("heading", { name: "Your preparation" })).toBeVisible();
  });

  test("one filled button at a time: the next step by where the job stands", async ({ page, request }) => {
    const id = await makeJob(request, unique("Next role"), { applyUrl: "https://jobs.example/apply/1", source: "LinkedIn" });
    // Nothing tailored: tailor first.
    await standInTailoring(page, id, null);
    await page.goto(`/jobs/${id}`);
    await expect(page.getByTestId("next-step")).toHaveText("Tailor my resume");
    await expect(primaries(page)).toHaveCount(1);
    await expect(page.getByRole("link", { name: /^Apply on LinkedIn/ })).not.toHaveClass(/btn-primary/);
    await page.getByTestId("next-step").click();
    await expect(page.getByRole("tab", { name: "Tailor" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("next-step")).toHaveCount(0); // a deep tab has its own button
    // Tailoring done: the filled button is Apply, not Apply and Prepare together.
    await page.unroute(`**/api/v1/positions/${id}/tailoring`);
    await standInTailoring(page, id, tailoring("applied"));
    await page.route(`**/api/v1/positions/${id}/prep`, (route) => route.fulfill(json({ prep: null })));
    await page.goto(`/jobs/${id}`);
    await expect(page.getByRole("link", { name: /^Apply on LinkedIn/ })).toHaveClass(/btn-primary/);
    await expect(primaries(page)).toHaveCount(1);
    // Applied: the next step is the preparation.
    await page.getByLabel("Status").selectOption("applied");
    await expect(page.getByTestId("next-step")).toHaveText("Prepare for the interview");
    await expect(primaries(page)).toHaveCount(1);
  });

  test("on a phone each block is a tab and one shows at a time", async ({ page, request }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const id = await makeJob(request, unique("Phone role"));
    await standInTailoring(page, id, null);
    await page.goto(`/jobs/${id}`);
    const tabs = page.getByRole("tablist", { name: "Parts of this job" }).getByRole("tab");
    await expect(tabs).toHaveText(["Resume", "Reply", "People", "Interview prep", "Match", "Tailor", "Job description"]);
    await expect(page.getByTestId("block-resume")).toBeVisible();
    await expect(page.getByRole("region", { name: "Reply to the recruiter" })).toBeHidden();
    await page.getByRole("tab", { name: "Reply" }).click();
    await expect(page.getByRole("region", { name: "Reply to the recruiter" })).toBeVisible();
    await expect(page.getByTestId("block-resume")).toBeHidden();
    await expect(page.getByRole("tabpanel", { name: "Reply" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  });

  for (const mode of ["light", "dark"] as const) {
    for (const [label, size] of [["desktop", { width: 1360, height: 900 }], ["phone", { width: 390, height: 844 }]] as const) {
      test(`axe: an email job's page, ${mode}, ${label}`, async ({ page, request }) => {
        await page.setViewportSize(size);
        await page.addInitScript((m) => localStorage.setItem("careerstudio:theme", JSON.stringify({ mode: m })), mode);
        const id = await makeJob(request, unique(`Axe ${mode} ${label}`));
        await standInTailoring(page, id, tailoring("applied"));
        await standInEmailJob(page, id, EMAIL(), REPLY);
        await page.route(`**/api/v1/positions/${id}/prep`, (route) => route.fulfill(json({ prep: null })));
        await page.goto(`/jobs/${id}`);
        await expect(page.getByRole("heading", { name: "Reply to Dana Lee" })).toBeVisible();
        if (mode === "dark") await expect(page.locator("html")).toHaveAttribute("data-mode", "dark");
        await expectNoA11yViolations(page);
        if (process.env.LOOK_SHOTS) {
          await page.waitForTimeout(1200);
          await page.screenshot({ path: `${process.env.LOOK_SHOTS}/job-page-email-${label}-${mode}.png`, fullPage: label === "phone" });
        }
        if (label === "phone") {
          await page.getByRole("tab", { name: "Resume" }).click();
          await expectNoA11yViolations(page);
          await page.getByRole("tab", { name: "People" }).click();
        } else {
          await page.getByRole("tab", { name: "Tailor" }).click();
        }
        await expectNoA11yViolations(page);
      });
    }
  }
});
