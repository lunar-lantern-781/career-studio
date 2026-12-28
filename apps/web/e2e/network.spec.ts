import { expect, test, type APIRequestContext } from "@playwright/test";
import { expectNoA11yViolations, unique } from "./helpers";
import { PATH, jobPanel, AT, placeLink, openPlace, at } from "./routes";

const headers = { "X-CareerStudio-Client": "web" };

// The test account is shared: each test starts from no contacts, and leaves none.
async function clear(request: APIRequestContext) {
  const items = ((await (await request.get("/api/v1/network/contacts", { headers })).json()) as { items: { id: string }[] }).items;
  for (const c of items) await request.delete(`/api/v1/network/contacts/${c.id}`, { headers });
}
test.describe.configure({ mode: "serial" });
test.beforeEach(async ({ request }) => clear(request));
test.afterEach(async ({ request }) => clear(request));

test.describe("Network", () => {
  test("a contact is added, written to, followed up and kept track of, all from one place", async ({ page, request }) => {
    const job = (await (await request.post("/api/v1/positions", { headers, data: { title: unique("Backend Engineer"), clientName: "Contoso Bank", description: "Senior Backend Engineer for a banking client.\nRequirements: C#, ASP.NET Core and SQL Server." } })).json()) as { id: string; title: string };
    try {
      await page.goto(PATH.today);
      await openPlace(page, "people");
      await expect(page).toHaveURL(AT.people);
      // (Changed on purpose, Sprint 04b story 4: the page is called People, as Me's index calls it.)
      await expect(page.getByRole("heading", { level: 1, name: "People" })).toBeVisible();
      await expect(page.getByRole("tablist", { name: "People" }).getByRole("tab")).toHaveText([/^Contacts/, "Find recruiters", "Messages", "Reminders"]);
      // With no one yet, the page says what to do and the form waits for its button (changed on purpose, Sprint 04b: eight fields were open before
      // anyone asked for them); what is typed is checked where it is.
      const add = page.getByRole("region", { name: "Add someone" });
      await expect(page.getByText("No one yet.")).toBeVisible();
      await expect(add).toHaveCount(0);
      await page.getByRole("button", { name: "Add someone" }).click();
      await add.getByLabel("Email").fill("not an address");
      await add.getByRole("button", { name: "Add" }).click();
      // (Sprint 05, story 7: the notice at the top of the form takes focus and lists both; its link leads to the box. The messages under the
      // boxes are read by their own class so the notice's copy is not counted twice.)
      await expect(add.locator(".field-msg").getByText("Give the person's name.")).toBeVisible();
      await expect(add.locator(".field-msg").getByText("Enter an email address like name@example.com.")).toBeVisible();
      await expect(add.getByTestId("contact-form-errors")).toBeFocused();
      await expect(add.getByTestId("contact-form-errors")).toContainText("This person is not added yet. 2 things to fix:");
      await add.getByTestId("contact-form-errors").getByRole("link", { name: "Name" }).click();
      await expect(add.getByLabel("Name")).toBeFocused();
      await expectNoA11yViolations(page);
      await add.getByLabel("Name").fill("Priya Example");
      await add.getByLabel("Title").fill("Technical Recruiter");
      await add.getByLabel("Company").fill("Contoso Staffing");
      await add.getByLabel("They are").selectOption("agency");
      await add.getByLabel("Email").fill("priya@contoso.example");
      await add.getByRole("button", { name: "Add" }).click();

      // The list beside the one chosen.
      const contact = page.getByRole("region", { name: "Priya Example" });
      await expect(contact).toContainText("Technical Recruiter · Contoso Staffing");
      await expect(contact).toContainText("Staffing agency recruiter · added by you");
      await expect(page.getByRole("list", { name: "Your contacts" }).getByRole("button", { name: /Priya Example/ })).toHaveAttribute("aria-current", "true");

      // A connection note for the job, written plainly here (no AI key in tests), within LinkedIn's 300 characters.
      const compose = contact.getByRole("group", { name: "Write a message to Priya Example" });
      await compose.getByLabel("Message").selectOption("connection");
      await compose.getByLabel("About").selectOption(job.id);
      await compose.getByRole("button", { name: "Write it" }).click();
      const note = contact.getByRole("article").filter({ hasText: "LinkedIn connection note" });
      await expect(note).toContainText("Hi Priya,");
      await expect(note).toContainText(/\d+ of 300 characters\./);
      await expect(note.getByRole("link", { name: /Find them on LinkedIn/ })).toHaveAttribute("href", /^https:\/\/www\.linkedin\.com\/search\/results\/people\/\?keywords=/);
      // A follow-up email: to their address, never sent from here.
      await compose.getByLabel("Message").selectOption("follow_up");
      await compose.getByRole("button", { name: "Write it" }).click();
      const followUp = contact.getByRole("article").filter({ hasText: "Follow-up email" });
      await expect(followUp).toContainText("Subject: Following up:");
      await expect(followUp.getByRole("link", { name: "Open in your email" })).toHaveAttribute("href", /^mailto:priya%40contoso\.example\?subject=/);
    if (process.env.LOOK_SHOTS) { await page.waitForTimeout(1200); await page.screenshot({ path: `${process.env.LOOK_SHOTS}/net-contact.png`, fullPage: true }); }
      await expectNoA11yViolations(page);

      // Sent, and where it stands follows; their answer is kept.
      await followUp.getByRole("button", { name: "I sent it" }).click();
      await expect(followUp.getByRole("button", { name: "Sent ✓" })).toBeVisible();
      await expect(contact.getByLabel("Where it stands")).toHaveValue("contacted");
      await followUp.getByLabel("What they answered").fill("Call on Friday");
      await followUp.getByRole("button", { name: "They answered" }).click();
      await expect(contact.getByLabel("Where it stands")).toHaveValue("replied");
      // Tied to the job it was about; a reminder to come back to it.
      await expect(contact.getByRole("group", { name: "Jobs" }).getByRole("link", { name: job.title })).toBeVisible();
      await contact.getByRole("group", { name: "Reminder" }).getByRole("button", { name: "Remind me" }).click();
      await expect(contact.getByRole("group", { name: "Reminder" })).toContainText(/Follow up: in \d+ days/);

      // Every message, and every reminder, each on a tab of its own.
      await page.getByRole("tab", { name: "Messages" }).click();
      await expect(page.getByRole("tabpanel", { name: "Messages" }).getByRole("article")).toHaveCount(2);
      await page.getByRole("tab", { name: /^Reminders/ }).click();
      const reminders = page.getByRole("list", { name: "Reminders to do" });
      await expect(reminders.getByRole("listitem")).toHaveCount(1);
      await reminders.getByRole("checkbox", { name: /Follow up \(Priya Example\), done/ }).check();
      await expect(page.getByText("Nothing to do. Set a reminder from a contact.")).toBeVisible();
      await page.emulateMedia({ colorScheme: "dark" });
      await page.getByRole("tab", { name: /^Contacts/ }).click();
      await expectNoA11yViolations(page);
    } finally {
      await request.delete(`/api/v1/positions/${job.id}`, { headers });
    }
  });

  test("recruiters named by employers are found by company and role, with where they were published, and saved", async ({ page }) => {
    // Stand-in answers: the contacts an employer published, made up for this test.
    const published = (id: string, name: string | null, more: object = {}) => ({
      id, name, title: name ? "Recruiter" : "Recruiting team", company: "Fabrikam Robotics", kind: name ? "job_contact" : "company_recruiter", email: name ? null : "careers@fabrikam.example", phone: null,
      profileUrl: null, location: "Austin, TX", industry: "Manufacturing", specialization: "Engineering", source: "posting", sourceUrl: "https://careers.example/fabrikam/1",
      firstSeenAt: new Date().toISOString(), lastVerifiedAt: new Date().toISOString(), openJobs: 2, savedId: null, ...more,
    });
    let saved = false;
    const asked: string[] = [];
    await page.route("**/api/v1/network/search?**", (route) => {
      asked.push(new URL(route.request().url()).search);
      return route.fulfill({ json: {
        contacts: [published("c1", "Dana Lee", saved ? { savedId: "s1" } : {}), published("c2", null)], total: 2,
        fromEmail: [{ leadId: "l1", name: "Sam Recruiter", email: "sam@agency.example", company: "Fabrikam Robotics", jobTitle: "Controls Engineer", receivedAt: new Date().toISOString(), positionId: null, savedId: null }],
        search: [{ label: "Recruiters on LinkedIn", url: "https://www.linkedin.com/search/results/people/?keywords=recruiter%20Fabrikam" }], industries: ["Manufacturing", "Technology"],
      } });
    });
    await page.route("**/api/v1/network/contacts/save", (route) => {
      saved = true;
      expect(route.request().postDataJSON()).toEqual({ contactId: "c1" });
      return route.fulfill({ json: { id: "s1", name: "Dana Lee", title: "Recruiter", company: "Fabrikam Robotics", kind: "job_contact", email: null, phone: null, profileUrl: null, location: null, specialization: null, source: "posting", sourceUrl: null, notes: null, stage: "saved", createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), lastContactedAt: null, jobs: [], nextReminder: null, messages: 0, linkedInSearch: "https://www.linkedin.com/search/results/people/?keywords=x" } });
    });
    await page.goto(PATH.peopleAt("find"));
    const find = page.getByRole("tabpanel", { name: "Find recruiters" });
    await find.getByLabel("Company").fill("Fabrikam");
    await find.getByLabel("Role they hire for").fill("Robotics Engineer");
    await find.getByRole("button", { name: "Search" }).click();
    expect(asked[0]).toBe("?company=Fabrikam&role=Robotics+Engineer");
    const results = find.getByRole("list", { name: "Recruiters named by employers" }).getByRole("listitem");
    await expect(results).toHaveCount(2);
    await expect(results.nth(0)).toContainText("Dana Lee");
    await expect(results.nth(0)).toContainText("named on 2 open jobs");
    await expect(results.nth(0).getByRole("link", { name: /the job posting/ })).toHaveAttribute("href", "https://careers.example/fabrikam/1");
    await expect(results.nth(1)).toContainText("Fabrikam Robotics recruiting team");
    await expect(find.getByRole("list", { name: "Recruiters who emailed you" })).toContainText("Emailed you about Controls Engineer at Fabrikam Robotics");
    await expect(find.getByRole("link", { name: /Recruiters on LinkedIn/ })).toHaveAttribute("target", "_blank");
    await expect(find.getByLabel("Industry").getByRole("option")).toHaveText(["Any", "Manufacturing", "Technology"]);
    if (process.env.LOOK_SHOTS) { await page.waitForTimeout(1200); await page.screenshot({ path: `${process.env.LOOK_SHOTS}/net-find.png`, fullPage: true }); }
    await expectNoA11yViolations(page);
    await results.nth(0).getByRole("button", { name: "Save Dana Lee" }).click();
    await expect(results.nth(0).getByText("Saved")).toBeVisible();
    await expect(page.getByRole("tab", { name: /^Contacts/ })).toContainText("1");
  });

  test("a job's page has a Find recruiters button and a Recruiters tab, and Find jobs says when a recruiter is named", async ({ page, request }) => {
    const job = (await (await request.post("/api/v1/positions", { headers, data: { title: unique("Robotics Engineer"), clientName: "Fabrikam Robotics", description: "Build robot software in C++ for the arms that move parts across the line, and keep them safe." } })).json()) as { id: string };
    try {
      await page.route(`**/api/v1/positions/${job.id}/recruiters`, (route) => route.fulfill({ json: {
        confirmed: [{ id: "c1", name: "Dana Lee", title: "Recruiter", company: "Fabrikam Robotics", kind: "job_contact", email: null, phone: null, profileUrl: null, location: "Austin, TX", industry: null, specialization: null, source: "posting", sourceUrl: "https://careers.example/fabrikam/1", firstSeenAt: new Date().toISOString(), lastVerifiedAt: new Date().toISOString(), openJobs: 1, savedId: null }],
        fromEmail: [], atCompany: [], saved: [], search: [{ label: "Recruiters for this role on LinkedIn", url: "https://www.linkedin.com/search/results/people/?keywords=recruiter" }], company: "Fabrikam Robotics",
      } }));
      await page.goto(PATH.job(job.id, "people"));
      // Changed on purpose (Sprint 04): the people are the People tab of the job's page; Find recruiters opens the search inside it.
      const panel = jobPanel(page, "people");
      await panel.getByRole("button", { name: "Find recruiters" }).click();
      await expect(panel.getByRole("list", { name: "Named on this job" })).toContainText("Dana Lee");
      await expect(panel.getByRole("region", { name: "Others at Fabrikam Robotics" })).toContainText("No one else at Fabrikam Robotics has been named");
      await expect(panel.getByRole("region", { name: "Your contacts for this job" })).toContainText("Save someone above");
    if (process.env.LOOK_SHOTS) { await page.waitForTimeout(1200); await page.screenshot({ path: `${process.env.LOOK_SHOTS}/net-job.png`, fullPage: true }); }
      await expectNoA11yViolations(page);
    } finally {
      await request.delete(`/api/v1/positions/${job.id}`, { headers });
    }

    // On Find jobs, an employer's listing that names a recruiter says so.
    await page.route("**/api/v1/job-search/defaults", (route) => route.fulfill({ json: { configured: true, keywords: "Robotics Engineer", location: "", skillWords: "", searchesLeftToday: 15, skills: 0 } }));
    await page.route("**/api/v1/job-search?*", (route) => route.fulfill({ json: { configured: true, items: [{
      id: "cs-1", title: "Robotics Engineer", company: "Fabrikam Robotics", location: "Austin, TX", remote: false, postedAt: new Date().toISOString(), source: "Fabrikam Robotics careers",
      applyUrl: "https://careers.example/fabrikam/1/apply", description: "Build robot software in C++ for the arms.", employmentType: null, salary: null, matchedSkills: [], matchedTopStrengths: 0,
      sources: ["Fabrikam Robotics careers"], categories: ["employer"], fromEmployer: true, contacts: 1,
    }], fromKept: false, fetchedAt: new Date().toISOString(), searchesLeftToday: 14, page: 1, hasMore: false, skillsCompared: 0 } }));
    await page.goto(PATH.findJobs);
    await expect(page.getByRole("list", { name: "Jobs found" }).getByRole("listitem").first()).toContainText("A recruiter is named on this job");
  });

  test("a saved contact on a job's Recruiters tab opens in Network from anywhere on the row; Write keeps its own action", async ({ page, request }) => {
    const job = (await (await request.post("/api/v1/positions", { headers, data: { title: unique("Row Engineer"), clientName: "Fabrikam Robotics", description: "Build robot software in C++ for the arms that move parts across the line, and keep them safe." } })).json()) as { id: string };
    const cid = "0190a000-0000-7000-8000-000000000001";
    try {
      await page.route(`**/api/v1/positions/${job.id}/recruiters`, (route) => route.fulfill({ json: {
        confirmed: [], fromEmail: [], atCompany: [], search: [], company: "Fabrikam Robotics",
        saved: [{ id: cid, name: "Dana Lee", title: "Recruiter", company: "Fabrikam Robotics", kind: "job_contact", stage: "saved", messages: 0 }],
      } }));
      await page.goto(PATH.job(job.id, "people"));
      const row = page.getByRole("list", { name: "Your contacts for this job" }).getByRole("listitem");
      await row.getByRole("button", { name: /^Write to Dana Lee/ }).click();
      await expect(page).toHaveURL(new RegExp(`/jobs/${job.id}`));
      await row.click({ position: { x: 4, y: 4 } });
      await expect(page).toHaveURL(at(PATH.peopleAt(`contact=${cid}`), ""));
    } finally {
      await request.delete(`/api/v1/positions/${job.id}`, { headers });
    }
  });

  test("networking belongs to an account", async ({ browser }) => {
    const visitor = await (await browser.newContext({ storageState: { cookies: [], origins: [] } })).newPage();
    await visitor.goto(PATH.people);
    await expect(visitor).toHaveURL(/\/signin/);
    expect((await visitor.request.get("/api/v1/network/contacts", { headers })).status()).toBe(401);
    await visitor.context().close();
  });
});
