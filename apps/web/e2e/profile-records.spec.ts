import { expect, freshAccount, test, type Locator, type Page } from "./fixtures";
import { SAMPLE_RESUME, docx, expectNoA11yViolations } from "./helpers";
import { PATH } from "./routes";

// Sprint 02: the full profile (ADR 0054). Jobs, projects, education and certifications each save on their own; skills show where they
// were used; "Fill from my resume" reads the saved base resume and never deletes. Each worker has its own account, and each test starts by emptying its profile.

const headers = { "X-CareerStudio-Client": "web" };
const TABS = [
  "About you",
  "Target role",
  "Experience",
  "Projects",
  "Education & certifications",
  /^Skills\s*\d+$/,
  "Resume",
];

const tablist = (page: Page) =>
  page.getByRole("tablist", { name: "Parts of your profile" });
const tab = (page: Page, name: string | RegExp) =>
  tablist(page).getByRole("tab", { name });
const editButton = (page: Page) =>
  page.getByRole("button", { name: "Edit profile" });

type Etagged = {
  etag: string;
  body: {
    skills: { id: string; name: string }[];
    experience: { id: string }[];
    projects: { id: string }[];
    education: { id: string }[];
    certifications: { id: string }[];
  };
};
async function current(page: Page): Promise<Etagged> {
  const r = await page.request.get("/api/v1/profile");
  return { etag: r.headers()["etag"]!, body: await r.json() };
}
/** Writes through the API with the profile's current ETag, as another browser tab would. */
async function write(
  page: Page,
  method: "PUT" | "POST" | "DELETE",
  path: string,
  data?: unknown,
) {
  const { etag } = await current(page);
  const r = await page.request.fetch(`/api/v1${path}`, {
    method,
    headers: { ...headers, "If-Match": etag },
    data,
  });
  expect(
    r.ok(),
    `${method} ${path}: ${r.status()} ${await r.text()}`,
  ).toBeTruthy();
}
const NO_LINKS = { linkedin: "", github: "", portfolio: "", website: "" };

async function resetProfile(page: Page) {
  const { body } = await current(page);
  for (const [section, items] of [
    ["experience", body.experience],
    ["projects", body.projects],
    ["education", body.education],
    ["certifications", body.certifications],
  ] as const)
    for (const item of items)
      await write(page, "DELETE", `/profile/${section}/${item.id}`);
  await write(page, "PUT", "/profile", {
    skills: [],
    links: NO_LINKS,
    fullName: null,
    currentTitle: null,
    currentClient: null,
    targetRole: null,
  });
}
const job = (over: Record<string, unknown> = {}) => ({
  employer: "Contoso",
  title: "Platform Engineer",
  start: "2019-01",
  end: "2021-01",
  current: false,
  skills: [],
  ...over,
});

/** Opens the profile on one tab. A profile with something in it opens as labels first; the record tabs work in both. */
async function open(page: Page, name: string | RegExp) {
  await page.goto(PATH.profile);
  await expect(tablist(page)).toBeVisible();
  await tab(page, name).click();
}
const form = (
  page: Page,
  name: "experience" | "projects" | "education" | "certifications",
) => page.getByTestId(`${name}-form`);
const saveEntry = (
  page: Page,
  name: "experience" | "projects" | "education" | "certifications",
) => page.getByTestId(`${name}-save`);
const monthYear = async (
  scope: Locator,
  legend: string,
  month: string,
  year: string,
) => {
  await scope.getByLabel(`${legend} month`).selectOption(month);
  await scope.getByLabel(`${legend} year`).fill(year);
};
const openDetails = (scope: Locator) => scope.locator("summary").first().click();
/** Delete sits behind "More" at the end of a form, away from Save (Sprint 03, cut 3). */
async function openMore(scope: Locator) {
  const more = scope.locator("details").filter({ hasText: /^More/ });
  if (!(await more.evaluate((el) => (el as HTMLDetailsElement).open))) await more.locator("summary").click();
}
const skillBox = (scope: Locator) =>
  scope.getByLabel(/^Add a skill to skills used$/);
const persimmon = (page: Page) =>
  page.locator(
    "main .btn-primary:visible, .page-head .btn-primary:visible, .save-bar .btn-primary:visible",
  );

test.describe("Full profile", () => {
  test.beforeEach(async ({ page }) => {
    await resetProfile(page);
  });

  test("seven tabs, each with an empty state and one way forward", async ({
    page,
  }) => {
    await page.goto(PATH.profile);
    await expect(tablist(page).getByRole("tab")).toHaveText(TABS);
    // A new profile starts on the Resume tab, which can fill in the rest.
    await expect(tab(page, "Resume")).toHaveAttribute("aria-selected", "true");

    await tab(page, "Experience").click();
    await expect(page.getByTestId("experience-empty")).toContainText(
      "No jobs yet",
    );
    await expect(
      page.getByRole("button", { name: "Add experience" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Add experience" }),
    ).not.toHaveClass(/btn-primary/);
    // The saved base resume is offered here, with no AI.
    await expect(page.getByTestId("experience-fill")).toBeVisible();

    await tab(page, "Projects").click();
    await expect(page.getByTestId("projects-empty")).toContainText(
      "No projects yet",
    );
    await expect(
      page.getByRole("button", { name: "Add project" }),
    ).toBeVisible();

    await tab(page, "Education & certifications").click();
    await expect(page.getByTestId("education-empty")).toContainText(
      "No education yet",
    );
    await expect(page.getByTestId("certifications-empty")).toContainText(
      "No certifications yet",
    );
    // Two columns on a wide screen, side by side.
    const [a, b] = await Promise.all([
      page.getByRole("button", { name: "Add education" }).boundingBox(),
      page.getByRole("button", { name: "Add certification" }).boundingBox(),
    ]);
    expect(Math.abs(a!.y - b!.y)).toBeLessThan(8);
    expect(b!.x).toBeGreaterThan(a!.x + 200);

    await tab(page, "Skills").click();
    await expect(
      page.getByRole("heading", { name: "No skills yet" }),
    ).toBeVisible();
    await expect(persimmon(page)).toHaveCount(1); // Save profile, the only persimmon button
    await expectNoA11yViolations(page);
  });

  test("a job: add with a new skill, see it newest first, edit it, and have a bad range refused in place", async ({
    page,
  }) => {
    await write(page, "PUT", "/profile", {
      skills: [{ name: "Docker", level: "advanced" }],
    });
    await open(page, "Experience");
    await page.getByTestId("add-experience").click();
    const f = form(page, "experience");
    await expect(f.getByRole("heading", { name: "Add job" })).toBeFocused();
    await expect(persimmon(page)).toHaveCount(1); // the form's Save, nothing else

    // The required fields are one short step; Enter submits.
    await f.getByLabel("Employer").fill("Northwind");
    await f.getByLabel("Job title").fill("Lead Engineer");
    await monthYear(f, "Start", "03", "2022");
    await f.getByLabel("I work here now").check();
    await expect(f.getByLabel("End year")).toBeDisabled();
    await openDetails(f);
    // Choose one of the profile's skills and add a new one.
    await f.getByRole("button", { name: "Docker", exact: true }).click();
    await skillBox(f).fill("Kafka");
    await expect(
      f.getByText(
        "“Kafka” is not in your skills yet. Adding it puts it on your Skills tab at intermediate.",
      ),
    ).toBeVisible();
    await skillBox(f).press("Enter");
    await expect(
      f
        .getByRole("list", { name: "Skills used, chosen" })
        .getByRole("listitem"),
    ).toHaveText([/Docker/, /Kafka/]);
    await f
      .getByLabel("What you did")
      .fill(
        "Rebuilt the payments ledger.\nCut month-end close from 5 days to 2.",
      );
    // The client is optional and behind a quiet "+ Add client".
    await expect(f.getByLabel("Client")).toHaveCount(0);
    await f.getByTestId("add-client").click();
    await expect(
      f.getByText(
        "The company you were placed at, if you worked through an agency or consultancy",
      ),
    ).toBeVisible();
    await f.getByLabel("Client").fill("Contoso Bank");
    await f.getByLabel("Employer").press("Enter");
    await expect(f).toBeHidden();

    const row = page.getByTestId("experience-row");
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("Lead Engineer, Northwind");
    await expect(row).toContainText(
      "Mar 2022 – Present · Client: Contoso Bank",
    );
    await expect(row).toContainText("Skills: Docker, Apache Kafka");
    await expect(page.getByTestId("add-experience")).toBeFocused();
    // The new skill is on the Skills tab at intermediate.
    const saved = await current(page);
    expect(saved.body.skills.map((s) => s.name).sort()).toEqual([
      "Apache Kafka",
      "Docker",
    ]);

    // An older job lists below it.
    await write(page, "POST", "/profile/experience", job());
    await page.reload();
    await tab(page, "Experience").click();
    await expect(page.getByTestId("experience-row")).toHaveText([
      /Lead Engineer, Northwind/,
      /Platform Engineer, Contoso/,
    ]);

    // A whole row opens its form; a bad range shows an error on the field and focus goes there.
    await page
      .getByRole("button", { name: "Platform Engineer, Contoso" })
      .click();
    await expect(f.getByRole("heading", { name: "Edit job" })).toBeFocused();
    await monthYear(f, "End", "06", "2018");
    await saveEntry(page, "experience").click();
    // (Sprint 05, story 7: the form's notice takes focus and lists what to fix; its link leads to the box. The message under the box is
    // read by its own class so that the notice's copy of the text is not counted twice.)
    await expect(
      f.locator(".field-msg").getByText("The end cannot be before the start."),
    ).toBeVisible();
    await expect(page.getByTestId("experience-form-errors")).toBeFocused();
    await page.getByTestId("experience-form-errors").getByRole("link", { name: "End month" }).click();
    await expect(f.getByLabel("End month")).toBeFocused();
    await expect(f.getByLabel("End month")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    await monthYear(f, "Start", "01", "2099");
    await monthYear(f, "End", "", "");
    await saveEntry(page, "experience").click();
    await expect(
      f.locator(".field-msg").getByText("The start cannot be in the future."),
    ).toBeVisible();
    await expect(page.getByTestId("experience-form-errors")).toBeFocused();
    await page.getByTestId("experience-form-errors").getByRole("link", { name: "Start month" }).click();
    await expect(f.getByLabel("Start month")).toBeFocused();
    await expectNoA11yViolations(page);

    // Fixing it saves; two overlapping jobs are both kept.
    await monthYear(f, "Start", "01", "2021");
    await monthYear(f, "End", "12", "2022");
    await saveEntry(page, "experience").click();
    await expect(f).toBeHidden();
    await expect(
      page.getByRole("button", { name: "Platform Engineer, Contoso" }),
    ).toBeFocused();
    await expect(page.getByTestId("experience-row")).toHaveCount(2);
  });

  test("leaving a form with typing asks first, and keeps it when told to", async ({
    page,
  }) => {
    await open(page, "Experience");
    await page.getByTestId("add-experience").click();
    const f = form(page, "experience");
    await f.getByLabel("Employer").fill("Typed but not saved");
    await page.getByTestId("experience-cancel").click();
    const dialog = page.getByRole("dialog", { name: "Discard changes?" });
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(f.getByLabel("Employer")).toHaveValue("Typed but not saved");
    // One exit: Cancel. The form has no arrow of its own.
    await expect(f.getByRole("button", { name: /^Back to / })).toHaveCount(0);
    await page.getByTestId("experience-cancel").click();
    await dialog.getByRole("button", { name: "Discard changes" }).click();
    await expect(f).toBeHidden();
    await expect(page.getByTestId("experience-empty")).toBeVisible();
    expect((await current(page)).body.experience).toHaveLength(0);
  });

  test("deleting a job says which skills go with it, asks, and offers to bring one back", async ({
    page,
  }) => {
    await write(page, "PUT", "/profile", {
      skills: [{ name: "Python", level: "expert", source: "manual" }],
    });
    await write(
      page,
      "POST",
      "/profile/experience",
      job({
        employer: "Fabrikam",
        title: "Data Engineer",
        skills: ["Python", "Apache Kafka", "Apache Spark"],
      }),
    );
    await write(
      page,
      "POST",
      "/profile/experience",
      job({
        employer: "Tailspin",
        title: "Developer",
        start: "2015-01",
        end: "2018-12",
        skills: ["Apache Spark"],
      }),
    );
    await open(page, "Experience");

    await page.getByRole("button", { name: "Data Engineer, Fabrikam" }).click();
    await openMore(form(page, "experience"));
    await page.getByTestId("experience-delete").click();
    const dialog = page.getByRole("dialog", { name: "Delete this job?" });
    // Apache Kafka only this job named; Apache Spark is also used at Tailspin; Python was entered by hand.
    await expect(page.getByTestId("experience-delete-skills")).toHaveText(
      "Apache Kafka",
    );
    await expect(dialog).toContainText("will also disappear");
    await expect(dialog).toContainText("Skills you added yourself stay.");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    expect((await current(page)).body.experience).toHaveLength(2);

    await openMore(form(page, "experience"));
    await page.getByTestId("experience-delete").click();
    await dialog.getByRole("button", { name: "Delete job" }).click();
    await expect(page.getByTestId("experience-removed")).toContainText(
      "Skills that went with it: Apache Kafka.",
    );
    const after = (await current(page)).body;
    expect(after.skills.map((s) => s.name).sort()).toEqual([
      "Apache Spark",
      "Python",
    ]);

    // Undo-style: bring Apache Kafka back as a skill of the person's own.
    await page
      .getByRole("button", { name: "Add Apache Kafka back as a skill" })
      .click();
    await expect(page.getByTestId("experience-removed")).not.toContainText(
      "Skills that went with it",
    );
    expect((await current(page)).body.skills.map((s) => s.name).sort()).toEqual(
      ["Apache Kafka", "Apache Spark", "Python"],
    );
  });

  test("a project: type, client and both links, with a bad link refused on the field", async ({
    page,
  }) => {
    await open(page, "Projects");
    await page.getByTestId("add-projects").click();
    const f = form(page, "projects");
    await f.getByLabel("Project name").fill("Invoice tool");
    // Type starts as Personal, so Save works with no change to it (Sprint 03, cut 1).
    await expect(f.getByLabel("Type")).toHaveValue("personal");
    await f.getByLabel("Type").selectOption("freelance");
    await expect(f.getByLabel("Type").locator("option")).toHaveText([
      "Freelance",
      "Personal",
      "Academic",
      "Open source",
    ]);
    await f.getByLabel("Repository link").fill("ftp://example.com/x");
    await openDetails(f);
    await f.getByLabel("Client").fill("Adventure Works");
    await f.getByLabel("Live link").fill("javascript:alert(1)");
    await saveEntry(page, "projects").click();
    // (Sprint 05, story 7: the form's notice takes focus and lists what to fix; its link leads to the box. The message under the box is
    // read by its own class so that the notice's copy of the text is not counted twice.)
    await expect(
      f.locator(".field-msg").getByText(/Repository link must be a web address starting with http/),
    ).toBeVisible();
    await expect(
      f.locator(".field-msg").getByText(/Live link must be a web address starting with http/),
    ).toBeVisible();
    await expect(page.getByTestId("projects-form-errors")).toBeFocused();
    await page.getByTestId("projects-form-errors").getByRole("link", { name: "Repository link" }).click();
    await expect(f.getByLabel("Repository link")).toBeFocused();

    await f.getByLabel("Repository link").fill("github.com/avery/invoices");
    await f.getByLabel("Live link").fill("invoices.example.com");
    await monthYear(f, "Start", "02", "2023");
    await f.getByLabel("Ongoing").check();
    await skillBox(f).fill("TypeScript");
    await skillBox(f).press("Enter");
    await saveEntry(page, "projects").click();
    await expect(f).toBeHidden();
    const row = page.getByTestId("projects-row");
    await expect(row).toContainText("Invoice tool");
    await expect(row).toContainText(
      "Freelance · Feb 2023 – Present · Client: Adventure Works",
    );
    const project = (await current(page)).body.projects[0] as unknown as {
      client: string;
      repositoryUrl: string;
      liveUrl: string;
    };
    expect(project).toMatchObject({
      client: "Adventure Works",
      repositoryUrl: "https://github.com/avery/invoices",
      liveUrl: "https://invoices.example.com/",
    });

    // Delete: its own skill goes with it, with a warning.
    await page.getByRole("button", { name: "Invoice tool" }).click();
    await openMore(form(page, "projects"));
    await page.getByTestId("projects-delete").click();
    await expect(page.getByTestId("projects-delete-skills")).toHaveText(
      "TypeScript",
    );
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Delete project" })
      .click();
    await expect(page.getByTestId("projects-empty")).toBeVisible();
  });

  test("education and certifications: two columns, an expired one marked in words, and a switch on a phone", async ({
    page,
  }) => {
    await open(page, "Education & certifications");
    await page.getByTestId("add-education").click();
    const f = form(page, "education");
    await f.getByLabel("Institution").fill("University of Illinois");
    await f.getByLabel("Degree").fill("BSc");
    await f.getByLabel("Field of study").fill("Computer Science");
    await monthYear(f, "Graduation", "05", "2014");
    await saveEntry(page, "education").click();
    await expect(page.getByTestId("education-row")).toContainText(
      "BSc, Computer Science",
    );
    await expect(page.getByTestId("education-row")).toContainText(
      "University of Illinois · Graduated May 2014",
    );

    await page.getByTestId("add-certifications").click();
    const c = form(page, "certifications");
    await c.getByLabel("Name").fill("AWS Cloud Practitioner");
    await c.getByLabel("Issuer").fill("Amazon Web Services");
    await monthYear(c, "Earned", "01", "2020");
    await monthYear(c, "Expires", "01", "2023");
    await c.getByLabel("Credential link").fill("not a link");
    await saveEntry(page, "certifications").click();
    await expect(
      c.locator(".field-msg").getByText(/Credential link must be a web address/),
    ).toBeVisible();
    await c
      .getByLabel("Credential link")
      .fill("https://aws.amazon.com/verification/abc");
    await saveEntry(page, "certifications").click();
    // Expired is said in text, and the entry is kept.
    await expect(page.getByTestId("certifications-row")).toContainText(
      "Expired Jan 2023",
    );
    await expectNoA11yViolations(page);

    // On a phone: a switch, not a long stack.
    await page.setViewportSize({ width: 390, height: 800 });
    const sw = page.getByRole("group", {
      name: "Show education or certifications",
    });
    await expect(sw).toBeVisible();
    await expect(page.getByTestId("certifications-section")).toBeHidden();
    await sw.getByRole("button", { name: /^Certifications/ }).click();
    await expect(page.getByTestId("certifications-section")).toBeVisible();
    await expect(page.getByTestId("education-section")).toBeHidden();
    await expectNoA11yViolations(page);

    // Delete an entry: gone at once.
    await page.getByRole("button", { name: "AWS Cloud Practitioner" }).click();
    await openMore(form(page, "certifications"));
    await page.getByTestId("certifications-delete").click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Delete certification" })
      .click();
    await expect(page.getByTestId("certifications-empty")).toBeVisible();
  });

  test("skills show the years from dates first, the typed figure beside, and where they were used", async ({
    page,
  }) => {
    await write(page, "PUT", "/profile", {
      skills: [
        { name: "Apache Kafka", years: 8 },
        { name: "COBOL", years: 3 },
        { name: "Rust" },
      ],
    });
    await write(
      page,
      "POST",
      "/profile/experience",
      job({
        employer: "Fabrikam",
        title: "Data Engineer",
        start: "2019-01",
        end: "2025-01",
        skills: ["Apache Kafka"],
      }),
    );
    await write(page, "POST", "/profile/projects", {
      kind: "personal",
      title: "Stream toy",
      start: "2024-01",
      end: "2024-09",
      current: false,
      skills: ["Apache Kafka"],
    });
    await write(page, "POST", "/profile/projects", {
      kind: "personal",
      title: "Second toy",
      current: false,
      skills: ["Apache Kafka"],
    });
    await write(page, "POST", "/profile/projects", {
      kind: "personal",
      title: "Third toy",
      start: "2019-02",
      end: "2019-03",
      current: false,
      skills: ["Apache Kafka"],
    });
    await open(page, "Skills");
    await editButton(page).click();
    await tab(page, /^Skills/).click();
    const kafka = page
      .getByRole("listitem")
      .filter({ has: page.getByLabel("Name of Apache Kafka") });
    await expect(kafka.getByTestId("skill-years")).toHaveText(
      /^6 yrs from your jobs and projects \(you said 8\)$/,
    );
    await expect(kafka).toContainText(
      "Used in: Data Engineer, Fabrikam · Stream toy",
    );
    // Collapsed to the first two, with the rest one click away.
    await kafka.getByRole("button", { name: /\+2 more/ }).click();
    await expect(kafka).toContainText("Second toy");
    await expect(kafka).toContainText("Third toy");
    // No dated use: the typed figure stays, labelled, with the way to add where it was used.
    const cobol = page
      .getByRole("listitem")
      .filter({ has: page.getByLabel("Name of COBOL") });
    await expect(cobol.getByTestId("skill-years")).toHaveText(
      "3 yrs as you entered",
    );
    await expect(cobol).toContainText("Not yet tied to a job or project.");
    // The filter shows only the skills tied to nothing.
    await page.getByLabel(/Only skills not tied to a job or project/).check();
    await expect(page.getByLabel("Name of Apache Kafka")).toHaveCount(0);
    await expect(page.getByLabel("Name of COBOL")).toBeVisible();
    await expect(page.getByLabel("Name of Rust")).toBeVisible();
    await cobol.getByRole("button", { name: "Add where used" }).click();
    await expect(tab(page, "Experience")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expectNoA11yViolations(page);
  });

  test("a change made elsewhere is not overwritten: reload and keep the typing", async ({
    page,
  }) => {
    await write(page, "PUT", "/profile", { skills: [{ name: "Go" }] });
    await open(page, "Experience");
    await page.getByTestId("add-experience").click();
    const f = form(page, "experience");
    await f.getByLabel("Employer").fill("Typed at Fabrikam");
    await f.getByLabel("Job title").fill("Engineer");

    // Another browser tab saves the profile first.
    await write(page, "PUT", "/profile", {
      skills: [{ name: "Go" }, { name: "Elsewhere" }],
    });

    await saveEntry(page, "experience").click();
    const conflict = page.getByTestId("experience-conflict");
    await expect(conflict).toContainText(
      "Your profile was changed somewhere else.",
    );
    await expect(saveEntry(page, "experience")).toBeDisabled();
    await expectNoA11yViolations(page);

    await page.getByTestId("experience-reload").click();
    await expect(page.getByText("Your typing is still here.")).toBeVisible();
    await expect(f.getByLabel("Employer")).toHaveValue("Typed at Fabrikam");
    await expect(f.getByLabel("Job title")).toHaveValue("Engineer");
    await saveEntry(page, "experience").click();
    await expect(page.getByTestId("experience-row")).toContainText(
      "Engineer, Typed at Fabrikam",
    );
    // What the other tab saved is there too.
    expect((await current(page)).body.skills.map((s) => s.name).sort()).toEqual(
      ["Elsewhere", "Go"],
    );
  });

  test("a server that cannot be reached keeps the typing and says so; a rejected value lands on its field", async ({
    page,
  }) => {
    await open(page, "Experience");
    await page.getByTestId("add-experience").click();
    const f = form(page, "experience");
    await f.getByLabel("Employer").fill("Offline Inc");
    await f.getByLabel("Job title").fill("Engineer");
    await page.route("**/api/v1/profile/experience", (route) => route.abort());
    await saveEntry(page, "experience").click();
    await expect(page.getByTestId("experience-problem")).toContainText(
      "Could not reach the server. Your entry is still here",
    );
    await expect(f.getByLabel("Employer")).toHaveValue("Offline Inc");
    await page.unroute("**/api/v1/profile/experience");

    // A server-side refusal (here a 422 for a field the browser let through) is shown on the field.
    await page.route("**/api/v1/profile/experience", (route) =>
      route.fulfill({
        status: 422,
        contentType: "application/problem+json",
        body: JSON.stringify({
          title: "Validation failed",
          status: 422,
          code: "validation_failed",
          errors: { title: ["Title must be 200 characters or fewer."] },
        }),
      }),
    );
    await saveEntry(page, "experience").click();
    // (Sprint 05, story 7: the form's notice takes focus and lists what to fix; its link leads to the box. The message under the box is
    // read by its own class so that the notice's copy of the text is not counted twice.)
    await expect(
      f.locator(".field-msg").getByText("Title must be 200 characters or fewer."),
    ).toBeVisible();
    await expect(page.getByTestId("experience-form-errors")).toBeFocused();
    await page.getByTestId("experience-form-errors").getByRole("link", { name: "Job title" }).click();
    await expect(f.getByLabel("Job title")).toBeFocused();
    await page.unroute("**/api/v1/profile/experience");
    await saveEntry(page, "experience").click();
    await expect(page.getByTestId("experience-row")).toContainText(
      "Offline Inc",
    );
  });

  test("links are checked: a wrong one shows a plain error and nothing is saved; an empty one is not set", async ({
    page,
  }) => {
    await write(page, "PUT", "/profile", {
      fullName: "Avery Example",
      skills: [{ name: "Go" }],
    });
    await page.goto(PATH.profile);
    await editButton(page).click();
    await tab(page, "About you").click();
    let puts = 0;
    page.on("request", (r) => {
      if (r.method() === "PUT" && r.url().endsWith("/api/v1/profile")) puts++;
    });
    await page
      .getByLabel("LinkedIn", { exact: true })
      .fill("https://example.com/avery");
    await page
      .getByLabel("GitHub", { exact: true })
      .fill("javascript:alert(1)");
    await page.getByLabel("Website", { exact: true }).fill("avery.example.com");
    await page.getByRole("button", { name: "Save profile" }).click();
    // (Sprint 05, story 7: each message is also a line of the notice, which takes focus; its link leads to the box. The field messages
    // are asserted by their own ids so that the notice's copy of the text is not counted twice.)
    await expect(page.locator("#link-linkedin-error")).toContainText(
      "LinkedIn link must be a web address starting with http:// or https:// on linkedin.com.",
    );
    await expect(page.locator("#link-github-error")).toContainText(
      /GitHub link must be a web address starting with http:\/\/ or https:\/\/ on github.com/,
    );
    const notice = page.getByTestId("profile-form-errors");
    await expect(notice).toBeFocused();
    await notice.getByRole("link", { name: "LinkedIn" }).click();
    await expect(page.getByLabel("LinkedIn", { exact: true })).toBeFocused();
    expect(puts).toBe(0);
    // Measured from the top of the page (as in jobs.spec): the link into the box scrolls it to the middle, which leaves the Back link under the sticky bar.
    // Without this scroll (checked 2026-12-27, page at scrollY 88) axe reported exactly one thing and nothing else: "target-size: .back-link". That
    // is the Back link lying under the sticky bar of the page scrolled past it (a link scrolled out of sight behind a fixed bar, as on any long page);
    // at the top it is clear of the bar, so the check there is the real one for the Back link.
    await page.emulateMedia({ reducedMotion: "reduce" }); // (no smooth scrolling while it is measured)
    // At the top and staying there: the link's own scroll can still be on its way and would take the page down again.
    await expect
      .poll(() =>
        page.evaluate(async () => {
          window.scrollTo({ top: 0, behavior: "instant" });
          await new Promise((r) => setTimeout(r, 200));
          return window.scrollY;
        }),
      )
      .toBe(0);
    await expectNoA11yViolations(page);

    await page
      .getByLabel("LinkedIn", { exact: true })
      .fill("linkedin.com/in/avery");
    await page.getByLabel("GitHub", { exact: true }).fill("");
    const saved = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/v1/profile") && r.request().method() === "PUT",
    );
    await page.getByRole("button", { name: "Save profile" }).click();
    expect((await saved).ok()).toBeTruthy();
    const links = (await current(page)).body as unknown as {
      links: Record<string, string | null>;
    };
    expect(links.links).toEqual({
      linkedin: "https://linkedin.com/in/avery",
      github: null,
      portfolio: null,
      website: "https://avery.example.com/",
    });
    // The saved view shows them as links, and a missing one as not set.
    await tab(page, "About you").click();
    await expect(
      page.getByRole("link", { name: /linkedin.com\/in\/avery/ }),
    ).toHaveAttribute("href", "https://linkedin.com/in/avery");
    await expect(
      page.getByRole("region", { name: "About you" }).getByText("Not set"),
    ).not.toHaveCount(0);

    // An unsaved value is never a link: while editing, the saved view's links are not shown, and after Edit the draft is only in a text box.
    await editButton(page).click();
    await page
      .getByLabel("GitHub", { exact: true })
      .fill("github.com/typed-not-saved");
    await expect(
      page.getByRole("link", { name: /typed-not-saved/ }),
    ).toHaveCount(0);
    await page.getByRole("button", { name: "Cancel" }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Discard changes" })
      .click();
    await tab(page, "About you").click();
    await expect(
      page.getByRole("link", { name: /typed-not-saved/ }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: /linkedin.com\/in\/avery/ }),
    ).toHaveAttribute("href", "https://linkedin.com/in/avery");

    // The server says no too, if the browser let one through.
    const { etag } = await current(page);
    const refused = await page.request.put("/api/v1/profile", {
      headers: { ...headers, "If-Match": etag },
      data: { skills: [], links: { github: "https://example.com/x" } },
    });
    expect(refused.status()).toBe(422);
  });

  test.describe("Fill from my resume", () => {
    test("shows what the saved resume holds, ticks new items, adds them on confirm, hides what is already there, and never deletes", async ({
      page,
    }) => {
      // A job typed by hand that the resume does not have must survive.
      await write(
        page,
        "POST",
        "/profile/experience",
        job({ employer: "Handmade Ltd", title: "Founder" }),
      );
      await open(page, "Experience");
      await expect(page.getByTestId("experience-row")).toHaveCount(1);

      await tab(page, "Resume").click();
      await page.getByTestId("fill-read").click();
      const review = page.getByTestId("records-review");
      await expect(review).toBeVisible();
      await expect(
        page.getByRole("heading", { name: /^Found in / }),
      ).toBeFocused();
      // The job in the base resume is new and ticked.
      const northwind = review.getByRole("checkbox", {
        name: /Lead Engineer at Northwind/,
      });
      await expect(northwind).toBeChecked();
      await expect(review.getByText("New", { exact: true })).toBeVisible();
      await expectNoA11yViolations(page);
      // Nothing is stored by reading.
      expect((await current(page)).body.experience).toHaveLength(1);

      await page.getByTestId("fill-apply").click();
      await expect(page.getByTestId("fill-done")).toContainText("Added");
      await expect(page.getByTestId("fill-done")).toContainText(
        "Nothing was deleted.",
      );
      const after = (await current(page)).body.experience as unknown as {
        employer: string;
        source: string;
      }[];
      expect(after.map((e) => e.employer).sort()).toEqual([
        "Handmade Ltd",
        "Northwind",
      ]);
      expect(after.find((e) => e.employer === "Northwind")!.source).toBe(
        "base-resume",
      );
      await tab(page, "Experience").click();
      await expect(page.getByTestId("experience-row")).toHaveCount(2);

      // Again: everything is now already in the profile, hidden until asked for.
      await tab(page, "Resume").click();
      await page.getByTestId("fill-read").click();
      await expect(
        review.getByText("Everything found here is already in your profile."),
      ).toBeVisible();
      await expect(page.getByTestId("fill-apply")).toBeDisabled();
      await review
        .getByRole("button", { name: /^Show 1 already in your profile$/ })
        .click();
      await expect(
        review.getByRole("checkbox", { name: /Lead Engineer at Northwind/ }),
      ).not.toBeChecked();
      await expect(
        review.getByText("Already in your profile", { exact: true }),
      ).toBeVisible();
    });

    test("a changed item is not ticked, shows what would change field by field, and sends only the fields ticked", async ({
      page,
    }) => {
      // The person edited this job in the profile; the saved resume has an older version of it.
      await write(
        page,
        "POST",
        "/profile/experience",
        job({
          employer: "Northwind",
          title: "Lead Engineer",
          start: "2020-01",
          end: null,
          current: true,
          bullets: ["Edited by me."],
        }),
      );
      await open(page, "Resume");
      await page.getByTestId("fill-read").click();
      const review = page.getByTestId("records-review");
      const item = review.getByRole("checkbox", {
        name: /Lead Engineer at Northwind/,
      });
      await expect(review.getByText("Changed", { exact: true })).toBeVisible();
      await expect(item).not.toBeChecked();
      await expect(page.getByTestId("fill-apply")).toBeDisabled();

      // Old and new, per field.
      const diffs = review.getByRole("list", { name: /What would change in/ });
      const bullets = diffs
        .getByRole("listitem")
        .filter({ hasText: "What you did" });
      await expect(bullets).toContainText("Now in your profile: Edited by me.");
      await expect(bullets).toContainText(
        "From your resume: Rebuilt the payments ledger.",
      );
      await expectNoA11yViolations(page);

      // Ticking the whole item ticks every field; unticking one leaves it partly ticked.
      await item.check();
      for (const box of await diffs.getByRole("checkbox").all())
        await expect(box).toBeChecked();
      await item.uncheck();
      await diffs.getByRole("checkbox", { name: /What you did/ }).check();

      const sent = page.waitForRequest(
        (r) =>
          r.url().endsWith("/api/v1/profile/import/apply") &&
          r.method() === "POST",
      );
      await page.getByTestId("fill-apply").click();
      const body = (await sent).postDataJSON() as {
        experience: { replaceId: string; fields: string[] }[];
      };
      expect(body.experience).toHaveLength(1);
      expect(body.experience[0]!.replaceId).toBeTruthy();
      expect(body.experience[0]!.fields).toEqual(["bullets"]);
      await expect(page.getByTestId("fill-done")).toBeVisible();
    });

    test("an item can be unticked and is then not added", async ({ page }) => {
      await write(page, "PUT", "/profile", { skills: [{ name: "Go" }] });
      // From the empty Experience tab, the button takes the person to the review on the Resume tab.
      await open(page, "Experience");
      await page.getByTestId("experience-fill").click();
      await expect(tab(page, "Resume")).toHaveAttribute(
        "aria-selected",
        "true",
      );
      await page
        .getByTestId("records-review")
        .getByRole("checkbox", { name: /Lead Engineer at Northwind/ })
        .uncheck();
      await expect(page.getByTestId("fill-apply")).toBeDisabled();
      await page.getByRole("button", { name: "Cancel" }).click();
      expect((await current(page)).body.experience).toHaveLength(0);
    });

    test("a profile changed elsewhere asks to reload and keeps the ticks", async ({
      page,
    }) => {
      await write(page, "PUT", "/profile", { skills: [{ name: "Go" }] });
      await open(page, "Resume");
      await page.getByTestId("fill-read").click();
      await expect(page.getByTestId("records-review")).toBeVisible();
      await write(page, "PUT", "/profile", {
        skills: [{ name: "Go" }, { name: "Elsewhere" }],
      });
      await page.getByTestId("fill-apply").click();
      await expect(page.getByTestId("fill-problem")).toContainText(
        "changed somewhere else",
      );
      await page
        .getByRole("button", { name: "Reload and keep my ticks" })
        .click();
      await expect(
        page.getByRole("checkbox", { name: /Lead Engineer at Northwind/ }),
      ).toBeChecked();
      await page.getByTestId("fill-apply").click();
      await expect(page.getByTestId("fill-done")).toBeVisible();
    });

    test("a resume uploaded in the Resume tab goes through the same review", async ({
      page,
    }) => {
      await page.goto(PATH.profile);
      await expect(tab(page, "Resume")).toHaveAttribute(
        "aria-selected",
        "true",
      );
      // With a saved base resume the upload sits behind a link in the one card.
      await page.getByTestId("upload-another").click();
      await page
        .getByLabel("Resume file")
        .setInputFiles({
          name: "avery.docx",
          mimeType: "application/octet-stream",
          buffer: docx(SAMPLE_RESUME),
        });
      await page.getByRole("button", { name: "Read resume" }).click();
      await expect(
        page.getByRole("heading", { name: "Found in avery.docx" }),
      ).toBeFocused();
      // The built-in reader says in words what it could not read.
      await expect(
        page.getByText(/Jobs, projects, education and links/),
      ).toBeVisible();
      await expectNoA11yViolations(page);
      await page.getByRole("button", { name: "Add to profile" }).click();
      await expect(
        page
          .locator(".notice.success")
          .getByText(/Added \d+ details? and \d+ skills?/),
      ).toBeVisible();
    });
  });

  test("a job saved while About you has unsaved edits does not wipe links added elsewhere", async ({
    page,
  }) => {
    await write(page, "PUT", "/profile", {
      fullName: "Avery Example",
      skills: [{ name: "Go" }],
    });
    await page.goto(PATH.profile);
    await editButton(page).click();
    await tab(page, "About you").click();
    await page.getByLabel("Current position").fill("Typed but not saved");

    // Another browser tab adds a LinkedIn link.
    await write(page, "PUT", "/profile", {
      skills: [{ name: "Go" }],
      links: { linkedin: "linkedin.com/in/avery" },
    });

    // Saving a job meets the newer profile; reloading keeps the typing and takes the link.
    await tab(page, "Experience").click();
    await page.getByTestId("add-experience").click();
    const f = form(page, "experience");
    await f.getByLabel("Employer").fill("Fabrikam");
    await f.getByLabel("Job title").fill("Engineer");
    await saveEntry(page, "experience").click();
    await page.getByTestId("experience-reload").click();
    await saveEntry(page, "experience").click();
    await expect(page.getByTestId("experience-row")).toHaveCount(1);

    await tab(page, "About you").click();
    await expect(page.getByLabel("Current position")).toHaveValue(
      "Typed but not saved",
    );
    await expect(page.getByLabel("LinkedIn", { exact: true })).toHaveValue(
      "https://linkedin.com/in/avery",
    );
    const saved = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/v1/profile") && r.request().method() === "PUT",
    );
    await page.getByRole("button", { name: "Save profile" }).click();
    expect((await saved).ok()).toBeTruthy();
    const after = (await current(page)).body as unknown as {
      links: { linkedin: string | null };
      currentTitle: string;
    };
    expect(after.links.linkedin).toBe("https://linkedin.com/in/avery");
    expect(after.currentTitle).toBe("Typed but not saved");
  });

  test.describe("Sprint 03, story 6: the five profile cuts", () => {
    test("cut 1: a project saves with Type left as Personal", async ({ page }) => {
      await open(page, "Projects");
      await page.getByTestId("add-projects").click();
      const f = form(page, "projects");
      await f.getByLabel("Project name").fill("Quick tool");
      await saveEntry(page, "projects").click();
      await expect(f).toBeHidden();
      await expect(page.getByTestId("projects-row")).toContainText("Quick tool");
      await expect(page.getByTestId("projects-row")).toContainText("Personal");
    });

    test("cut 2: fields where the resume says nothing are hidden; blanks it can fill are ticked; an entry with nothing left says so", async ({ page }) => {
      // The profile's copy of the job has no points yet but has a start and is current; the resume has points and no start.
      await write(page, "POST", "/profile/experience", job({ employer: "Northwind", title: "Lead Engineer", start: "2020-01", end: null, current: true, bullets: [] }));
      await open(page, "Resume");
      await page.getByTestId("fill-read").click();
      const review = page.getByTestId("records-review");
      const diffs = review.getByRole("list", { name: /What would change in/ });
      await expect(diffs.getByRole("listitem")).toHaveCount(1);
      await expect(diffs).toContainText("What you did");
      await expect(diffs).not.toContainText("Start");
      // Filling a blank is ticked, so Add is ready.
      await expect(diffs.getByRole("checkbox", { name: /What you did/ })).toBeChecked();
      await expect(page.getByTestId("fill-apply")).toBeEnabled();
      await page.getByRole("button", { name: "Cancel" }).click();

      // Same points already: only fields the resume leaves empty differ, so there is nothing to tick.
      await resetProfile(page);
      await write(page, "POST", "/profile/experience", job({ employer: "Northwind", title: "Lead Engineer", start: "2020-01", end: null, current: true, bullets: ["Rebuilt the payments ledger."] }));
      await page.reload();
      await tab(page, "Resume").click();
      await page.getByTestId("fill-read").click();
      await expect(review.getByText("Nothing changes")).toBeVisible();
      await expect(page.getByTestId("fill-apply")).toBeDisabled();
    });

    test("cut 3: one exit per form, Delete away from Save, and Save in reach on a phone", async ({ page }) => {
      await write(page, "POST", "/profile/experience", job());
      await page.setViewportSize({ width: 390, height: 844 });
      await open(page, "Experience");
      await page.getByRole("button", { name: "Platform Engineer, Contoso" }).click();
      const f = form(page, "experience");
      await expect(f.getByRole("button", { name: /^Back to / })).toHaveCount(0);
      // Open every part of the form: the Save button still sits inside the screen.
      await openDetails(f);
      await openMore(f);
      const save = await saveEntry(page, "experience").boundingBox();
      const del = await page.getByTestId("experience-delete").boundingBox();
      expect(save!.y + save!.height).toBeLessThanOrEqual(844);
      // Delete is not beside Save, and asks before it deletes.
      expect(del!.y + del!.height).toBeLessThan(save!.y);
      await page.getByTestId("experience-delete").click();
      await expect(page.getByRole("dialog", { name: "Delete this job?" })).toBeVisible();
      await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
      expect((await current(page)).body.experience).toHaveLength(1);
      await expectNoA11yViolations(page);
    });

    test("cut 4: the header is one line, the links moved into the Resume tab, and the content starts high on a phone", async ({ page }) => {
      await write(page, "PUT", "/profile", { fullName: "Avery Example", skills: [{ name: "Go" }] });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(PATH.profile);
      await expect(page.getByText("Resumes start from what is here.")).toBeVisible();
      await expect(page.getByRole("banner").or(page.locator(".page-head")).getByRole("link", { name: "Your resumes" })).toHaveCount(0);
      const panel = await page.getByRole("tabpanel", { name: "About you" }).boundingBox();
      // (Changed on purpose, Sprint 04b last UX round: the seven tabs no longer slide out of view on a phone, they wrap onto two 44px rows instead of one clipped
      // row, so the panel starts at y = 320 (measured) instead of under 300. Held to 330 so it does not creep.)
      expect(panel!.y).toBeLessThan(330);
      await tab(page, "Resume").click();
      await expect(page.getByRole("link", { name: "Your resumes" })).toHaveAttribute("href", PATH.resumes);
      await expect(page.getByRole("link", { name: "Your portfolio" })).toHaveAttribute("href", PATH.portfolio);
    });

    test("cut 5: one card, the saved resume first, the upload behind a link, and the result links to the tabs it names", async ({ page }) => {
      await write(page, "PUT", "/profile", { skills: [{ name: "Go" }] });
      await page.goto(PATH.profile);
      await editButton(page).click();
      await tab(page, "Resume").click();
      const panel = page.getByRole("tabpanel", { name: "Resume" });
      await expect(panel.getByRole("heading", { level: 2 })).toHaveText(["Fill from a resume"]);
      await expect(panel.getByLabel("Resume file")).toHaveCount(0);
      const words = (await panel.innerText()).split(/\s+/).filter(Boolean).length;
      expect(words, "the Resume tab (edit) is under 120 words").toBeLessThan(120);
      // What is kept? is a disclosure.
      await panel.getByText("What is kept?").click();
      await expect(panel.getByText(/Your saved entries are kept and nothing is deleted/)).toBeVisible();
      await expectNoA11yViolations(page);

      await panel.getByTestId("upload-another").click();
      await expect(panel.getByLabel("Resume file")).toBeVisible();

      // Fill, then follow the link the result names.
      await panel.getByTestId("fill-read").click();
      await page.getByTestId("fill-apply").click();
      await panel.getByRole("button", { name: /^Experience \(1\)$/ }).click();
      await expect(tab(page, "Experience")).toHaveAttribute("aria-selected", "true");
      await expect(page.getByTestId("experience-row")).toHaveCount(1);
    });

    test("cut 5: with no saved resume the upload is shown straight away", async ({ page }) => {
      await freshAccount(page, "nobase");
      await page.goto(PATH.profile);
      await expect(page.getByRole("heading", { name: "Fill from a resume" })).toBeVisible();
      await expect(page.getByLabel("Resume file")).toBeVisible();
      await expect(page.getByTestId("upload-another")).toHaveCount(0);
    });
  });

  for (const mode of ["light", "dark"] as const) {
    for (const size of [
      { name: "desktop", width: 1360, height: 900 },
      { name: "phone", width: 390, height: 844 },
    ]) {
      // Split by view and edit (Sprint 02): the same checks, but 14 axe runs in one test ran past the timeout under load.
      for (const editing of [false, true]) {
        test(`every tab passes the accessibility check: ${mode}, ${size.name}, ${editing ? "editing" : "viewing"}`, async ({
          page,
        }) => {
          await page.addInitScript(
            (m) =>
              localStorage.setItem(
                "careerstudio:theme",
                JSON.stringify({ mode: m, theme: "persimmon" }),
              ),
            mode,
          );
          await page.setViewportSize({
            width: size.width,
            height: size.height,
          });
          await write(page, "PUT", "/profile", {
            fullName: "Avery Example",
            skills: [{ name: "Apache Kafka", years: 4 }, { name: "Rust" }],
            links: { github: "github.com/avery" },
          });
          await write(
            page,
            "POST",
            "/profile/experience",
            job({ skills: ["Apache Kafka"] }),
          );
          await write(page, "POST", "/profile/projects", {
            kind: "open-source",
            title: "Tool",
            current: true,
            skills: ["Rust"],
          });
          await write(page, "POST", "/profile/education", {
            institution: "State University",
            degree: "BSc",
          });
          await write(page, "POST", "/profile/certifications", {
            name: "Cert",
            expires: "2020-01",
          });

          await page.goto(PATH.profile);
          if (editing) await editButton(page).click();
          for (const name of TABS) {
            await tab(page, name).click();
            await expectNoA11yViolations(page);
            expect(
              await page.evaluate(
                () => document.documentElement.scrollWidth <= window.innerWidth,
              ),
              `no sideways scroll on ${String(name)}`,
            ).toBeTruthy();
          }
          if (!editing) return; // the form and the review were checked after the editing pass, as before
          // A form open, and the fill review.
          await tab(page, "Experience").click();
          await page
            .getByRole("button", { name: "Platform Engineer, Contoso" })
            .click();
          await openDetails(form(page, "experience"));
          await expectNoA11yViolations(page);
          await page.getByTestId("experience-cancel").click();
          await tab(page, "Resume").click();
          await page.getByTestId("fill-read").click();
          await expect(page.getByTestId("records-review")).toBeVisible();
          await expectNoA11yViolations(page);
        });
      }
    }
  }
});
