import { expect, test, type Page } from "./fixtures";
import { expectNoA11yViolations, pageReady } from "./helpers";
import { PATH, AT, BACK } from "./routes";

const CC = "00000000-0000-7000-8000-0000000000cc";
const BB = "00000000-0000-7000-8000-0000000000bb";
const connected = (over: Record<string, unknown> = {}) => ({ available: true, connected: true, address: "avery@gmail.example", checkedAt: new Date(Date.now() - 2 * 3_600_000).toISOString(), problem: null, canDraft: true, ...over });

const SHOTS = process.env.LOOK_SHOTS;

const lead = (n: number, over: Record<string, unknown> = {}) => ({
  id: `00000000-0000-7000-8000-00000000e0${n.toString().padStart(2, "0")}`,
  source: "forward", fromName: "Dana Lee", fromAddress: "dana@fabrikam-staffing.example", subject: `Urgent requirement - Role ${n} | Austin, TX`,
  receivedAt: new Date().toISOString(), title: `Example role ${n}`, company: "Contoso Bank", location: "Austin, TX (hybrid)", terms: "Duration: 12 months",
  status: "new", positionId: null, method: "ai", matchedSkills: n === 1 ? ["C#", "Azure"] : [], topStrengthsNamed: n === 1 ? 2 : 0, preparedAt: null, hasDraft: false, prepNotes: [], ...over,
});

const status = (over: Record<string, unknown> = {}) => ({
  forwardAddress: "abcdefghijklmnop@in.example.test", forwardConfirm: null,
  gmail: { available: true, connected: false, address: null, checkedAt: null, problem: null, canDraft: false },
  auto: { on: false, minTopStrengths: 1 },
  digest: { on: false, hour: 8, timeZone: "UTC" }, canEmail: true, newCount: 2, readByAi: true, ...over,
});

/** Answers the page's requests from memory, so the test decides what the server "has". */
async function serve(page: Page, state: { status: ReturnType<typeof status>; leads: ReturnType<typeof lead>[]; hold?: Promise<void> }) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  await page.route("**/api/v1/mail**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/v1/mail", "") || "/";
    const method = request.method();
    calls.push({ method, path, body: request.postDataJSON() as unknown });
    const one = state.leads.find((l) => path.startsWith(`/leads/${l.id}`));
    if (method === "GET" && path === "/") return route.fulfill({ json: state.status });
    if (method === "GET" && path === "/leads") return route.fulfill({ json: { items: state.leads } });
    if (method === "GET" && one) return route.fulfill({ json: { ...one, description: "Hi Avery,\n\nWe have an opening with our client.\n<b>Must have</b> 8+ years of C#." } });
    if (method === "POST" && one && path.endsWith("/add")) return route.fulfill({ json: Object.assign(one, { status: "added", positionId: "00000000-0000-7000-8000-0000000000aa" }) });
    if (method === "POST" && one && path.endsWith("/dismiss")) return route.fulfill({ json: Object.assign(one, { status: "dismissed" }) });
    if (method === "POST" && one && path.endsWith("/restore")) return route.fulfill({ json: Object.assign(one, { status: "new" }) });
    if (method === "PUT" && path === "/digest") return route.fulfill({ json: Object.assign(state.status, { digest: request.postDataJSON() }) });
    if (method === "PUT" && path === "/auto-prepare") return route.fulfill({ json: Object.assign(state.status, { auto: request.postDataJSON() }) });
    if (method === "POST" && one && path.endsWith("/prepare")) {
      await state.hold;
      return route.fulfill({
        json: Object.assign(one, {
          status: "added", positionId: "00000000-0000-7000-8000-0000000000cc", preparedAt: new Date().toISOString(), hasDraft: state.status.gmail.canDraft === true,
          prepNotes: ["Fill in before sending: your hourly rate. These are marked in [square brackets] in the reply."],
        }),
      });
    }
    if (method === "DELETE" && path === "/gmail") return route.fulfill({ json: Object.assign(state.status, { gmail: { available: true, connected: false, address: null, checkedAt: null, problem: null } }) });
    if (method === "POST" && path === "/check") return route.fulfill({ json: { checked: 7, found: 1 } });
    if (method === "DELETE" && path === "/") {
      state.leads.length = 0;
      Object.assign(state.status, status({ newCount: 0, forwardAddress: "zyxwvutsrqponmlk@in.example.test" }));
      return route.fulfill({ status: 204, body: "" });
    }
    return route.fulfill({ status: 404, contentType: "application/problem+json", body: JSON.stringify({ status: 404, code: "not_found", title: "Not found", detail: "Not found." }) });
  });
  return calls;
}

const myJobsEmail = (page: Page) => page.getByRole("tabpanel", { name: "From your email" });
const subTab = (page: Page, name: "Connect" | "Automatic") => page.getByRole("tablist", { name: "Email settings" }).getByRole("tab", { name }).click();
const settingsEmail = async (page: Page) => {
  await page.goto(PATH.settingsEmail);
  // (Changed on purpose, Sprint 04 review m9: Email is its own page, /me/email, no longer a tab of account settings.)
  await expect(page.getByRole("heading", { level: 1, name: "Email" })).toBeVisible();
};

test.describe("From your email, a tab of My jobs", () => {
  test("requirements found in email are listed, read, added to My jobs or set aside", async ({ page }) => {
    const state = { status: status(), leads: [lead(1), lead(2), lead(3, { status: "added", positionId: BB })] };
    const calls = await serve(page, state);

    // Reached from Home and from the person's own menu; both lead to the tab.
    // Today shows this notice while the account is still being set up (no job yet). The worker's account may hold jobs
    // from earlier tests, so the job list is pinned to empty for this one visit.
    await page.route("**/api/v1/positions", (route) => route.fulfill({ json: { items: [], aiEnabled: false } }));
    await page.goto(PATH.today);
    await expect(page.getByRole("status").filter({ hasText: "2 new job requirements in your email" }).getByRole("link", { name: "See them" })).toHaveAttribute("href", PATH.jobsEmail);
    await page.unroute("**/api/v1/positions");
    await page.getByRole("banner").getByRole("button", { name: "Your account" }).click();
    await page.getByRole("banner").getByRole("link", { name: "Job emails" }).click();
    await expect(page).toHaveURL(AT.jobsEmail);
    await expect(page.getByRole("heading", { level: 1, name: "My jobs" })).toBeVisible();
    const tab = page.getByRole("tablist", { name: "My jobs" }).getByRole("tab", { name: /^From your email/ });
    await expect(tab).toHaveAttribute("aria-selected", "true");
    await expect(tab).toHaveText(/2 new$/);

    const fresh = page.getByRole("list", { name: "New job requirements" }).getByRole("listitem");
    await expect(fresh).toHaveCount(2);
    await expect(fresh.nth(0)).toContainText("Example role 1");
    await expect(fresh.nth(0)).toContainText("Contoso Bank · Austin, TX (hybrid)");
    await expect(fresh.nth(0)).toContainText("From Dana Lee · received today · Duration: 12 months");
    await expect(fresh.nth(0)).toContainText("Names your skills: C#, Azure");
    // One filled action on the tab: the first new row's. A row already made into a job is never folded away from its job.
    await expect(myJobsEmail(page).locator(".btn-primary")).toHaveCount(1); // (Changed on purpose, review m6: was 2, one per new row; now only the first new row's button is filled.)
    const added = page.getByRole("list", { name: "Job requirements added to My jobs" }).getByRole("listitem");
    await expect(added.filter({ hasText: "Example role 3" }).getByRole("link", { name: "Open the job (Example role 3)" })).toHaveAttribute("href", PATH.job(BB, "tailor"));
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/job-emails.png`, fullPage: true });
    await expectNoA11yViolations(page);

    // The email itself, on request, as plain text: markup in it is shown, not run.
    await fresh.nth(0).getByRole("button", { name: "Show the email (Example role 1)" }).click();
    const email = page.getByRole("group", { name: "The email about Example role 1" });
    await expect(email).toContainText("Subject: Urgent requirement - Role 1 | Austin, TX");
    await expect(email).toContainText("<b>Must have</b> 8+ years of C#.");
    await expect(email.locator("b")).toHaveCount(0);
    await fresh.nth(0).getByRole("button", { name: "Hide the email (Example role 1)" }).click();
    await expect(email).toHaveCount(0);

    // Added: it becomes a job and stays in view, with the way to open it.
    await fresh.nth(0).getByRole("button", { name: "Add to My jobs (Example role 1)" }).click();
    await expect(fresh).toHaveCount(1);
    await expect(added).toHaveCount(2);
    await expect(added.filter({ hasText: "Example role 1" }).getByRole("link", { name: "Open the job (Example role 1)" })).toHaveAttribute("href", PATH.job("00000000-0000-7000-8000-0000000000aa", "tailor"));
    await expect(added.filter({ hasText: "Example role 1" })).toContainText("Added");
    // Set aside, and found again in the folded list.
    await fresh.nth(0).getByRole("button", { name: "Not for me (Example role 2)" }).click();
    await expect(page.getByText("Nothing new.", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Show the 1 set aside" }).click();
    const aside = page.getByRole("list", { name: "Job requirements set aside" }).getByRole("listitem");
    await expect(aside).toHaveCount(1);
    await expect(aside.filter({ hasText: "Example role 2" })).toContainText("Set aside");
    await aside.filter({ hasText: "Example role 2" }).getByRole("button", { name: "Bring back (Example role 2)" }).click();
    await expect(page.getByRole("list", { name: "New job requirements" }).getByRole("listitem")).toHaveCount(1);
    expect(calls.filter((c) => c.method === "POST").map((c) => c.path.split("/").pop())).toEqual(["add", "dismiss", "restore"]);
    await expectNoA11yViolations(page);

    // A phone: nothing scrolls sideways.
    await page.setViewportSize({ width: 390, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    await expectNoA11yViolations(page);
  });

  test("the old Job emails address leads to the tab, and Google's return to Settings > Email", async ({ page, request }) => {
    const state = { status: status(), leads: [lead(1)] };
    await serve(page, state);
    // A job in the history, so My jobs opens on its list (with none, the Tailor panel opens by itself and the address says #tailor).
    const kept = await request.post("/api/v1/positions", {
      headers: { "X-CareerStudio-Client": "web" },
      data: { title: "Kept role", clientName: "Contoso", description: "We are looking for a backend engineer to build services.\nRequirements: C#, SQL Server and Azure in production. You will own the payments API." },
    });
    expect(kept.ok(), `${kept.status()} ${await kept.text()}`).toBeTruthy();
    await page.goto("/job-emails");
    await expect(page).toHaveURL(AT.jobsEmail);
    await expect(page.getByRole("tab", { name: /^From your email/ })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("list", { name: "New job requirements" }).getByRole("listitem")).toHaveCount(1);
    // The History tab is one click away, and the address follows the tab.
    await page.getByRole("tab", { name: "My jobs" }).click();
    await expect(page).toHaveURL(AT.jobs);
    await expect(page.getByRole("heading", { level: 2, name: "Jobs you have added" })).toBeVisible();
    // Google sends the person back to the old address with a word: that is said where Gmail is connected.
    await page.goto("/job-emails?gmail=declined");
    await expect(page).toHaveURL(AT.settingsEmail);
    await expect(page.getByRole("status").filter({ hasText: "Gmail was not connected: access was not allowed on Google's page." })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "Email" })).toBeVisible();
  });

  test("the tab is compact: a small outline Check button, one header line, the first row high on the phone", async ({ page }) => {
    const state = { status: status({ gmail: connected() }), leads: [lead(1), lead(2)] };
    await serve(page, state);
    await page.goto(PATH.jobsEmail);
    const check = page.getByRole("button", { name: "Check email" });
    await expect(check).toBeVisible();
    await expect(page.getByText("Checked 2 h ago")).toBeVisible();
    const box = (await check.boundingBox())!;
    expect(box.height).toBeLessThanOrEqual(36);
    expect(box.height).toBeGreaterThanOrEqual(30);
    await expect(check).not.toHaveClass(/btn-primary/);
    const head = (await page.locator(".page-head").first().boundingBox())!;
    expect(head.height).toBeLessThan(80); // one line of title and its sentence
    await page.setViewportSize({ width: 390, height: 844 });
    const phone = (await check.boundingBox())!;
    // Sizes come back as floats (43.99998 for a 44px min-height): compare to a hundredth of a pixel, which still holds 44.
    const px = (n: number) => Math.round(n * 100) / 100;
    expect(px(phone.height)).toBeGreaterThanOrEqual(44);
    expect(px(phone.width)).toBeGreaterThanOrEqual(44);
    const first = (await page.getByRole("list", { name: "New job requirements" }).getByRole("listitem").first().boundingBox())!;
    expect(first.y).toBeLessThan(400);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/job-emails-phone.png` });
    await check.click();
    await expect(page.getByRole("status").filter({ hasText: "Found 1 new job requirement." })).toBeVisible();
  });

  test("without Gmail the tab says so in one line and links to Settings > Email", async ({ page }) => {
    await serve(page, { status: status(), leads: [] });
    await page.goto(PATH.jobsEmail);
    await expect(page.getByRole("button", { name: "Check email" })).toHaveCount(0);
    const note = myJobsEmail(page).getByText("Gmail is not connected.");
    await expect(note).toBeVisible();
    await expect(note.getByRole("link", { name: "Set it up in Settings, Email" })).toHaveAttribute("href", PATH.settingsEmail);
    await expect(myJobsEmail(page).getByText("Nothing yet. Job requirements appear here as they arrive in your email.")).toBeVisible();
  });

  test("Prepare reply & open the job: the row shows progress while the reply is written, then the job opens on its Reply view", async ({ page }) => {
    let release: () => void = () => {};
    const hold = new Promise<void>((resolve) => (release = resolve));
    const state = { status: status({ gmail: connected() }), leads: [lead(1), lead(2)], hold };
    const calls = await serve(page, state);
    await page.goto(PATH.jobsEmail);
    const row = page.getByRole("list", { name: "New job requirements" }).getByRole("listitem").first();
    const prepare = row.getByRole("button", { name: "Prepare reply & open the job (Example role 1)" });
    await expect(prepare).toHaveClass(/btn-primary/);
    await prepare.click();
    // Waiting: progress in the row, nothing else can be started, and the page has not moved.
    await expect(row.getByRole("status").filter({ hasText: "This takes about a minute; the job opens when it is ready. Nothing is sent." })).toBeVisible();
    await expect(row.getByRole("button", { name: /Preparing the reply/ })).toBeDisabled();
    await expect(row.getByRole("button", { name: "Not for me (Example role 1)" })).toBeDisabled();
    await expect(page).toHaveURL(AT.jobsEmail);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/job-emails-preparing.png` });
    release();
    await expect(page).toHaveURL(new RegExp(`/jobs/${CC}#reply$`));
    expect(calls.filter((c) => c.path.endsWith("/prepare")).map((c) => c.path)).toEqual([`/leads/${state.leads[0]!.id}/prepare`]);
    // Nothing was sent: the only mail calls are reads and the one prepare.
    expect(calls.filter((c) => c.method !== "GET").length).toBe(1);
  });

  test("a reply that cannot be prepared says why, in the server's words, and the row stays", async ({ page }) => {
    const state = { status: status({ gmail: connected() }), leads: [lead(1)] };
    const calls = await serve(page, state);
    await page.route("**/api/v1/mail/leads/*/prepare", (route) =>
      route.fulfill({ status: 409, contentType: "application/problem+json", body: JSON.stringify({ status: 409, code: "base_resume_missing", title: "Conflict", detail: "Upload your resume on your profile first: a reply is prepared with your resume attached." }) }),
    );
    await page.goto(PATH.jobsEmail);
    const row = page.getByRole("list", { name: "New job requirements" }).getByRole("listitem").first();
    await row.getByRole("button", { name: "Prepare reply & open the job (Example role 1)" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Upload your resume on your profile first" })).toBeVisible();
    await expect(page).toHaveURL(AT.jobsEmail);
    await expect(row.getByRole("status")).toHaveCount(0);
    await expect(row.getByRole("button", { name: "Prepare reply & open the job (Example role 1)" })).toBeEnabled();
    expect(calls.filter((c) => c.path.endsWith("/prepare")).length).toBe(0); // the stand-in above answered, not the server
  });

  test("a prepared row says where the draft is and that nothing was sent, and keeps its job in view", async ({ page }) => {
    const prepared = lead(1, { status: "added", positionId: CC, preparedAt: new Date().toISOString(), hasDraft: true, prepNotes: ["Fill in before sending: your hourly rate. These are marked in [square brackets] in the reply."] });
    const noDraft = lead(2, { status: "added", positionId: BB, preparedAt: new Date().toISOString(), hasDraft: false });
    await serve(page, { status: status({ gmail: connected() }), leads: [prepared, noDraft] });
    await page.goto(PATH.jobsEmail);
    const group = page.getByRole("group", { name: "The reply prepared for Example role 1" });
    await expect(group).toContainText("A draft is waiting in your Gmail");
    await expect(group).toContainText("Nothing has been sent: read it in Gmail and press Send there.");
    await expect(group).toContainText("Before you send:");
    await expect(group.getByRole("listitem")).toHaveText(["Fill in before sending: your hourly rate. These are marked in [square brackets] in the reply."]);
    const drafts = group.getByRole("link", { name: "Open my Gmail drafts" });
    await expect(drafts).toHaveAttribute("href", "https://mail.google.com/mail/#drafts");
    await expect(drafts).toHaveAttribute("rel", "noopener noreferrer");
    await expect(group.getByRole("link", { name: "See the reply (Example role 1)" })).toHaveAttribute("href", PATH.job(CC, "reply"));
    // Already a job: "Open the job" goes to the reply, and the reply can be made again.
    await expect(page.getByRole("link", { name: "Open the job (Example role 1)" })).toHaveAttribute("href", PATH.job(CC, "reply"));
    await expect(page.getByRole("button", { name: "Prepare the reply again (Example role 1)" })).toBeVisible();
    await expect(page.getByRole("group", { name: "The reply prepared for Example role 2" })).toContainText("It was not put in Gmail. Read and copy it on the job's Reply tab.");
    await expect(page.getByRole("group", { name: "The reply prepared for Example role 2" }).getByRole("link", { name: "Open my Gmail drafts" })).toHaveCount(0);
    await expect(myJobsEmail(page).locator(".btn-primary")).toHaveCount(0);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/job-emails-prepared.png`, fullPage: true });
    await expectNoA11yViolations(page);
  });

  test("with the rule on, checking email prepares a reply for each new requirement that names enough top strengths", async ({ page }) => {
    const state = { status: status({ newCount: 0, gmail: connected({ checkedAt: null }) }), leads: [] as ReturnType<typeof lead>[] };
    const calls = await serve(page, state);
    // The rule is set in Settings > Email.
    await settingsEmail(page);
    await subTab(page, "Automatic");
    const auto = page.getByRole("region", { name: "Prepare replies automatically" });
    await expect(auto).toContainText("Career Studio sends only a reply you press Send on, and never applies for jobs.");
    await expect(auto.getByRole("checkbox", { name: "Prepare a reply automatically" })).not.toBeChecked();
    await auto.getByRole("checkbox", { name: "Prepare a reply automatically" }).check();
    await auto.getByLabel("When it names at least").selectOption({ label: "2 of my top strengths" });
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("status").filter({ hasText: "a reply is prepared for each new requirement that names at least 2 of your top strengths" })).toBeVisible();
    expect(calls.find((c) => c.path === "/auto-prepare")?.body).toEqual({ on: true, minTopStrengths: 2 });
    await expectNoA11yViolations(page);

    // A check finds two; the server names one to prepare; the tab prepares it and says what happened.
    await page.route("**/api/v1/mail/check", (route) => {
      state.leads.push(lead(1), lead(2));
      return route.fulfill({ json: { checked: 9, found: 2, toPrepare: [state.leads[0]!.id] } });
    });
    await page.goto(PATH.jobsEmail);
    await page.getByRole("button", { name: "Check email" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Found 2 new job requirements. A reply was prepared. Nothing was sent." })).toBeVisible();
    await expect(page.getByRole("tab", { name: /^From your email/ })).toHaveText(/1 new$/);
    expect(calls.filter((c) => c.path.endsWith("/prepare")).map((c) => c.path)).toEqual([`/leads/${state.leads[0]!.id}/prepare`]);
    await expect(page.getByRole("list", { name: "New job requirements" }).getByRole("listitem")).toHaveCount(1); // the other still waits
    await expect(page.getByRole("group", { name: "The reply prepared for Example role 1" })).toContainText("A draft is waiting in your Gmail"); // in view, not folded
  });

  test("a whole row opens its email, and a button inside it does only its own action", async ({ page }) => {
    const state = { status: status(), leads: [lead(1), lead(2)] };
    const calls = await serve(page, state);
    await page.goto(PATH.jobsEmail);
    const row = page.getByRole("list", { name: "New job requirements" }).getByRole("listitem").first();
    await expect(row).toContainText("Example role 1");
    // The row's own empty top edge (clear of every button) opens the email.
    await pageReady(page);
    await row.click({ position: { x: 40, y: 3 } });
    await expect(page.getByRole("group", { name: "The email about Example role 1" })).toBeVisible();
    // A button inside does only its own thing: "Not for me" sets the job aside and opens nothing else.
    const second = page.getByRole("list", { name: "New job requirements" }).getByRole("listitem").nth(1);
    await expect(second).toContainText("Example role 2");
    await second.getByRole("button", { name: "Not for me (Example role 2)" }).click();
    await expect(page.getByRole("group", { name: "The email about Example role 2" })).toHaveCount(0);
    expect(calls.filter((c) => c.method === "POST").map((c) => c.path.split("/").pop())).toEqual(["dismiss"]);
    await expectNoA11yViolations(page);
  });

  test("the back arrow of a job opened from the tab returns to the tab", async ({ page }) => {
    const state = { status: status(), leads: [lead(1, { status: "added", positionId: BB })] };
    await serve(page, state);
    await page.goto(PATH.jobsEmail);
    await page.getByRole("link", { name: "Open the job (Example role 1)" }).click();
    await expect(page).toHaveURL(new RegExp(`/jobs/${BB}`));
    await expect(page.getByRole("link", { name: `Back to ${BACK.jobs}` })).toHaveAttribute("href", PATH.jobsEmail);
  });
});

test.describe("Settings > Email", () => {
  test("the two ways in are set up from Settings: a forwarding address, and Gmail by the person's own permission", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const state = {
      status: status({ newCount: 0, forwardConfirm: { code: "123456789", link: "https://mail-settings.google.com/mail/vf-abc123", at: new Date().toISOString() } }),
      leads: [] as ReturnType<typeof lead>[],
    };
    const calls = await serve(page, state);
    await page.goto(`${PATH.settingsEmail}?gmail=declined`);
    // Google sent the person back having said no: the page says so, and the word is taken out of the address.
    await expect(page.getByRole("status").filter({ hasText: "Gmail was not connected: access was not allowed on Google's page." })).toBeVisible();
    await expect(page).toHaveURL(AT.settingsEmail);
    await expect(page.getByRole("heading", { level: 1, name: "Email" })).toBeVisible();

    // Forwarding: the private address, copied in one press, and Gmail's confirmation shown so the step can be finished.
    const forward = page.getByRole("region", { name: "Forward emails to Career Studio" });
    await expect(forward.getByText("abcdefghijklmnop@in.example.test")).toBeVisible();
    await forward.getByRole("button", { name: "Copy the address" }).click();
    await expect(forward.getByRole("button", { name: "Copied" })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("abcdefghijklmnop@in.example.test");
    await expect(forward.getByText("Code: 123456789")).toBeVisible();
    const confirm = forward.getByRole("link", { name: "Open Google's confirmation page" });
    await expect(confirm).toHaveAttribute("href", "https://mail-settings.google.com/mail/vf-abc123");
    await expect(confirm).toHaveAttribute("rel", "noopener noreferrer");

    // Gmail: what is allowed is said first. The page only ever goes to Google's own sign-in address.
    const gmail = page.getByRole("region", { name: "Connect Gmail" });
    // (Changed on purpose, final wording check W3: the sentence no longer says a draft is always left. Earlier: last review round: while sending is off the visible line says so; the approved sentence is kept word for word under "What this means".)
    await expect(gmail.getByText("Sending from Career Studio is not switched on yet. Until it is, you send replies yourself: from the draft left in your Gmail, or by copying the reply.", { exact: false })).toBeVisible();
    // Sprint 04b (short Email copy): Google's wording is one press away, under "What this means".
    await gmail.getByText("What this means", { exact: true }).click();
    await expect(gmail.getByText("It sends only the one reply you preview and press Send on, and never applies for jobs.", { exact: false })).toBeVisible();
    await expect(gmail.getByText("manage drafts and send emails", { exact: false })).toBeVisible();
    await page.route("**/api/v1/mail/gmail/connect", (route) => route.fulfill({ json: { url: "https://accounts.google.com.evil.example/auth" } }));
    await gmail.getByRole("button", { name: "Connect Gmail" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "The address to connect Gmail was not one of Google's, so it was not opened." })).toBeVisible();
    await expect(page).toHaveURL(AT.settingsEmail);
    await page.unroute("**/api/v1/mail/gmail/connect");
    await page.route("**/api/v1/mail/gmail/connect", (route) => route.fulfill({ json: { url: "https://accounts.google.com/o/oauth2/v2/auth?client_id=test&state=abc" } }));
    await page.route("https://accounts.google.com/**", (route) => route.fulfill({ contentType: "text/html", body: "<title>Google</title><h1>Stand-in for Google's page</h1>" }));
    await gmail.getByRole("button", { name: "Connect Gmail" }).click();
    await expect(page).toHaveURL("https://accounts.google.com/o/oauth2/v2/auth?client_id=test&state=abc");

    // Back, connected: a problem explained, and the way to disconnect.
    state.status.gmail = { available: true, connected: true, address: "avery@gmail.example", checkedAt: new Date().toISOString(), problem: "Google no longer accepts the connection. Connect Gmail again." } as never;
    await page.goto("/settings?gmail=connected#email");
    await expect(page.getByRole("status").filter({ hasText: "Gmail is connected." })).toBeVisible();
    await expect(gmail).toContainText("Connected to avery@gmail.example.");
    await expect(gmail).toContainText("Last checked today.");
    await expect(gmail.getByText("Google no longer accepts the connection. Connect Gmail again.")).toBeVisible();
    await expect(gmail.getByRole("button", { name: "Connect again" })).toBeVisible();
    // Checking is a button of My jobs, not of Settings.
    await expect(page.getByRole("button", { name: /^Check email/ })).toHaveCount(0);
    await expectNoA11yViolations(page);
    await gmail.getByRole("button", { name: "Disconnect" }).click();
    await expect(gmail.getByRole("button", { name: "Connect Gmail" })).toBeVisible();
    expect(calls.some((c) => c.method === "DELETE" && c.path === "/gmail")).toBeTruthy();
  });

  test("the morning email is chosen by hour and time zone, and everything kept can be deleted", async ({ page }) => {
    const state = { status: status({ newCount: 1 }), leads: [lead(1)] };
    const calls = await serve(page, state);
    await settingsEmail(page);
    await subTab(page, "Automatic");
    const digest = page.getByRole("region", { name: "Morning email" });
    await expect(digest.getByRole("checkbox", { name: "Send me the morning email" })).not.toBeChecked();
    // The time zone offered is the person's own, not the server's.
    await expect(digest.getByLabel("Time zone")).not.toHaveValue("UTC");
    await digest.getByRole("checkbox", { name: "Send me the morning email" }).check();
    await digest.getByLabel("Not before").selectOption({ label: "7:00 AM" });
    await digest.getByLabel("Time zone").fill("America/Chicago");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Saved. You will get an email after 7:00 AM on mornings when something new was found." })).toBeVisible();
    expect(calls.find((c) => c.method === "PUT" && c.path === "/digest")?.body).toEqual({ on: true, hour: 7, timeZone: "America/Chicago" });

    // A time zone the server does not know is explained in its own words.
    await page.route("**/api/v1/mail/digest", (route) =>
      route.fulfill({ status: 422, contentType: "application/problem+json", body: JSON.stringify({ status: 422, code: "validation_failed", title: "Invalid", detail: "Check the form.", errors: { timeZone: ["Choose a time zone from the list."] } }) }),
    );
    await digest.getByLabel("Time zone").fill("Mars/Olympus");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Choose a time zone from the list." })).toBeVisible();
    await page.unroute("**/api/v1/mail/digest");

    // What is kept is said plainly, and all of it can be deleted, after being asked.
    await subTab(page, "Connect");
    const privacy = page.getByRole("region", { name: "What is kept, and deleting it" });
    await expect(privacy).toContainText("Not kept: every other email, except the code and link from Gmail's forwarding confirmation.");
    await expect(privacy).toContainText("The sender's address is not added, but the text can contain addresses and phone numbers. Nothing from your profile is sent.");
    await privacy.getByRole("button", { name: "Delete everything kept about my email" }).click();
    const dialog = page.getByRole("dialog", { name: "Delete everything kept about your email?" });
    await expect(dialog).toContainText("Jobs you already added to My jobs stay, with the email text and reply saved in them.");
    await expectNoA11yViolations(page);
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await privacy.getByRole("button", { name: "Delete everything kept about my email" }).click();
    await dialog.getByRole("button", { name: "Delete it all" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Everything kept about your email was deleted." })).toBeVisible();
    await expect(page.getByText("zyxwvutsrqponmlk@in.example.test")).toBeVisible(); // a new address: the old one no longer works
    // The tab in My jobs has nothing left.
    await page.goto(PATH.jobsEmail);
    await expect(page.getByRole("list", { name: "New job requirements" })).toHaveCount(0);
  });

  test("on a copy where nothing is set up the page says so, and it is real against the server", async ({ page }) => {
    // No stand-ins here: the test server has no receiving address, no Google registration and no email service.
    await settingsEmail(page);
    await expect(page.getByText("Receiving forwarded email is not set up on this copy of Career Studio yet. Connecting Gmail works without it.")).toBeVisible();
    await expect(page.getByText("Connecting Gmail is not set up on this copy of Career Studio yet. Forwarding works without it.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Connect Gmail" })).toHaveCount(0);
    await subTab(page, "Automatic");
    // Nothing runs each morning on this copy, so no morning email is offered.
    await expect(page.getByRole("region", { name: "Morning email" })).toContainText("The morning email is not switched on for this copy of Career Studio yet.");
    await expect(page.getByRole("checkbox", { name: "Send me the morning email" })).toHaveCount(0);
    await expectNoA11yViolations(page);
    await page.goto(PATH.jobsEmail);
    await expect(page.getByText("Nothing yet.", { exact: true })).toBeVisible();
    // The doors for the receiving service and the scheduler do not exist without their secrets.
    expect((await page.request.post("/hooks/mail/inbound", { data: {} })).status()).toBe(404);
    expect((await page.request.post("/hooks/mail/run")).status()).toBe(404);
  });

  test("Also check Promotions: shown only when Gmail is connected, saved when turned on, put back with the reason when it fails", async ({ page }) => {
    const state = { status: status(), leads: [] as ReturnType<typeof lead>[] };
    await serve(page, state);
    await settingsEmail(page);
    await expect(page.getByRole("region", { name: "Connect Gmail" })).toBeVisible();
    await expect(page.getByRole("switch", { name: "Also check Promotions" })).toHaveCount(0);

    state.status = status({ gmail: { available: true, connected: true, address: "avery@gmail.example", checkedAt: new Date().toISOString(), problem: null, canDraft: false } });
    const sent: unknown[] = [];
    let fail = false;
    await page.route("**/api/v1/mail/gmail/promotions", async (route) => {
      sent.push(route.request().postDataJSON());
      if (fail) return route.fulfill({ status: 500, contentType: "application/problem+json", body: JSON.stringify({ title: "Server error" }) });
      const on = (route.request().postDataJSON() as { on: boolean }).on;
      state.status = status({ gmail: { available: true, connected: true, address: "avery@gmail.example", checkedAt: null, problem: null, canDraft: false, includePromotions: on } });
      return route.fulfill({ json: state.status });
    });
    await page.reload();
    const toggle = page.getByRole("switch", { name: "Also check Promotions" });
    await expect(toggle).not.toBeChecked();
    await expect(page.getByText("Job alerts and some recruiters land there. Social is never read.")).toBeVisible();
    await toggle.click();
    await expect(toggle).toBeChecked();
    expect(sent).toEqual([{ on: true }]);
    await expect(page.getByRole("status").filter({ hasText: "also reads the Promotions tab" })).toBeVisible();
    await expectNoA11yViolations(page);
    await page.emulateMedia({ colorScheme: "dark" });
    await expectNoA11yViolations(page);
    await page.emulateMedia({ colorScheme: "light" });

    fail = true;
    await toggle.click();
    await expect(page.getByRole("alert").filter({ hasText: "The setting was not saved" })).toBeVisible();
    await expect(toggle).toBeChecked();
    // The switch is not on My jobs any more.
    await page.goto(PATH.jobsEmail);
    await expect(page.getByRole("switch", { name: "Also check Promotions" })).toHaveCount(0);
  });

  test("Settings > Email is two sub-tabs with one filled button each, and Google's return opens Connect", async ({ page }) => {
    await serve(page, { status: status(), leads: [] });
    await page.goto(`${PATH.settingsEmail}?gmail=expired`);
    const subs = page.getByRole("tablist", { name: "Email settings" });
    await expect(subs.getByRole("tab")).toHaveText(["Connect", "Automatic"]);
    await expect(subs.getByRole("tab", { name: "Connect" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("status").filter({ hasText: /Gmail was not connected/ })).toBeVisible();
    await expect(page).toHaveURL(AT.settingsEmail);
    // Connect: one filled button (Connect Gmail), above the fold on the phone; the other part is not on this one.
    await page.setViewportSize({ width: 390, height: 844 });
    const connect = page.getByRole("button", { name: "Connect Gmail" });
    await expect(connect).toBeVisible();
    expect((await connect.boundingBox())!.y + (await connect.boundingBox())!.height).toBeLessThan(844);
    await expect(page.getByRole("tabpanel", { name: "Connect" }).locator(".btn-primary")).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Save" })).toHaveCount(0);
    // Automatic: one Save for the rules and the morning email together, in the first screen.
    await subTab(page, "Automatic");
    const save = page.getByRole("button", { name: "Save" });
    await expect(save).toHaveCount(1);
    await expect(save).toHaveClass(/btn-primary/);
    expect((await save.boundingBox())!.y).toBeLessThan(844);
    await expect(page.getByRole("tabpanel", { name: "Automatic" }).locator(".btn-primary")).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Connect Gmail" })).toBeHidden();
  });

  test("connected for reading only, Settings offers to allow drafts", async ({ page }) => {
    await serve(page, { status: status({ gmail: connected({ canDraft: false, checkedAt: null }) }), leads: [lead(1)] });
    await settingsEmail(page);
    const gmail = page.getByRole("region", { name: "Connect Gmail" });
    await expect(gmail.getByText("Drafts are not allowed yet.")).toBeVisible();
    await expect(gmail.getByRole("button", { name: "Connect again to allow drafts" })).toBeVisible();
  });
});

test.describe("Accessibility of the moved screens", () => {
  for (const scheme of ["light", "dark"] as const) {
    for (const [name, size] of [["desktop", { width: 1280, height: 800 }], ["phone", { width: 390, height: 844 }]] as const) {
      test(`the tab and Settings > Email, ${scheme}, ${name}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize(size);
        const state = { status: status({ gmail: connected() }), leads: [lead(1), lead(2), lead(3, { status: "added", positionId: BB, preparedAt: new Date().toISOString(), hasDraft: true })] };
        await serve(page, state);
        await page.goto(PATH.jobsEmail);
        await expect(page.getByRole("list", { name: "New job requirements" }).getByRole("listitem")).toHaveCount(2);
        await expectNoA11yViolations(page);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/emails-tab-${scheme}-${name}.png`, fullPage: true });
        await settingsEmail(page);
        await expect(page.getByRole("switch", { name: "Also check Promotions" })).toBeVisible();
        await expectNoA11yViolations(page);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/emails-settings-connect-${scheme}-${name}.png`, fullPage: true });
        await subTab(page, "Automatic");
        await expect(page.getByRole("button", { name: "Save" })).toBeVisible();
        await expectNoA11yViolations(page);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/emails-settings-auto-${scheme}-${name}.png`, fullPage: true });
      });
    }
  }
});

test.describe("Job emails without an account", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("the page and its data belong to accounts", async ({ page }) => {
    await page.goto("/job-emails");
    await expect(page).toHaveURL(/\/signin/);
    expect((await page.request.get("/api/v1/mail")).status()).toBe(401);
    expect((await page.request.get("/api/v1/mail/leads")).status()).toBe(401);
  });

});
