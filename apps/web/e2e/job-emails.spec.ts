import { expect, test, type Page } from "./fixtures";
import { expectNoA11yViolations, pageReady } from "./helpers";

/** Opens one part of the page: Found in your email, Connect, Automatic, or What is kept. */
const part = (page: Page, name: "Found in your email" | "Connect" | "Automatic" | "What is kept") =>
  page.getByRole("tablist", { name: "Parts of job emails" }).getByRole("tab", { name: new RegExp(`^${name}`) }).click();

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
async function serve(page: Page, state: { status: ReturnType<typeof status>; leads: ReturnType<typeof lead>[] }) {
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
    if (method === "POST" && one && path.endsWith("/prepare"))
      return route.fulfill({
        json: Object.assign(one, {
          status: "added", positionId: "00000000-0000-7000-8000-0000000000cc", preparedAt: new Date().toISOString(), hasDraft: state.status.gmail.canDraft === true,
          prepNotes: ["Fill in before sending: your hourly rate. These are marked in [square brackets] in the reply."],
        }),
      });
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

test.describe("Job emails", () => {
  test("requirements found in email are listed, read, added to My jobs or set aside", async ({ page }) => {
    const state = { status: status(), leads: [lead(1), lead(2), lead(3, { status: "added", positionId: "00000000-0000-7000-8000-0000000000bb" })] };
    const calls = await serve(page, state);

    // Reached from the person's own menu.
    await page.goto("/home");
    await expect(page.getByRole("status").filter({ hasText: "2 new job requirements in your email" }).getByRole("link", { name: "See them" })).toHaveAttribute("href", "/job-emails");
    await page.getByRole("banner").getByRole("button", { name: "Your account" }).click();
    await page.getByRole("banner").getByRole("link", { name: "Job emails" }).click();
    await expect(page).toHaveURL(/\/job-emails$/);
    await expect(page.getByRole("heading", { level: 1, name: "Job emails" })).toBeVisible();

    const fresh = page.getByRole("list", { name: "New job requirements" }).getByRole("listitem");
    await expect(fresh).toHaveCount(2);
    await expect(fresh.nth(0)).toContainText("Example role 1");
    await expect(fresh.nth(0)).toContainText("Contoso Bank · Austin, TX (hybrid)");
    await expect(fresh.nth(0)).toContainText("From Dana Lee · received today · Duration: 12 months");
    await expect(fresh.nth(0)).toContainText("Names your skills: C#, Azure");
    await expect(page.getByRole("list", { name: "Job requirements already dealt with" })).toHaveCount(0); // folded away until asked for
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

    // Added: it becomes a job, and the button leads to it.
    await fresh.nth(0).getByRole("button", { name: "Add to My jobs (Example role 1)" }).click();
    await expect(fresh).toHaveCount(1);
    // Set aside, and found again among those dealt with.
    await fresh.nth(0).getByRole("button", { name: "Not for me (Example role 2)" }).click();
    await expect(page.getByText("Nothing new. What you have already dealt with is below.")).toBeVisible();
    await page.getByRole("button", { name: "Show the 3 already dealt with" }).click();
    const done = page.getByRole("list", { name: "Job requirements already dealt with" }).getByRole("listitem");
    await expect(done).toHaveCount(3);
    await expect(done.filter({ hasText: "Example role 1" }).getByRole("link", { name: "Open the job (Example role 1)" })).toHaveAttribute("href", "/jobs/00000000-0000-7000-8000-0000000000aa#tailor");
    await expect(done.filter({ hasText: "Example role 2" })).toContainText("Set aside");
    await done.filter({ hasText: "Example role 2" }).getByRole("button", { name: "Bring back (Example role 2)" }).click();
    await expect(page.getByRole("list", { name: "New job requirements" }).getByRole("listitem")).toHaveCount(1);
    expect(calls.filter((c) => c.method === "POST").map((c) => c.path.split("/").pop())).toEqual(["add", "dismiss", "restore"]);
    await expectNoA11yViolations(page);

    // A phone: nothing scrolls sideways.
    await page.setViewportSize({ width: 390, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    await expectNoA11yViolations(page);
  });

  test("the two ways in are set up from the page: a forwarding address, and Gmail by the person's own permission", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const state = {
      status: status({ newCount: 0, forwardConfirm: { code: "123456789", link: "https://mail-settings.google.com/mail/vf-abc123", at: new Date().toISOString() } }),
      leads: [] as ReturnType<typeof lead>[],
    };
    const calls = await serve(page, state);
    await page.goto("/job-emails?gmail=declined");
    // Google sent the person back having said no: the page says so, and the word is taken out of the address.
    await expect(page.getByRole("status").filter({ hasText: "Gmail was not connected: access was not allowed on Google's page." })).toBeVisible();
    await expect(page).toHaveURL(/\/job-emails$/);
    await expect(page.getByText("Nothing yet. Forward emails or connect Gmail", { exact: false })).toBeVisible();
    // The page is in parts; nothing found yet leads to where it is set up.
    await expect(page.getByRole("tablist", { name: "Parts of job emails" }).getByRole("tab")).toHaveText(["Found in your email", "Connect", "Automatic", "What is kept"]);
    await page.getByRole("button", { name: "Set it up" }).click();
    await expect(page.getByRole("tab", { name: "Connect" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tab", { name: "Connect" })).toBeFocused();
    await expect(page).toHaveURL(/#connect$/);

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
    await expect(gmail.getByText("It never sends, changes or deletes anything: you send from Gmail yourself.", { exact: false })).toBeVisible();
    // Google's own words for the permission are said, so they are not a surprise on Google's page.
    await expect(gmail.getByText("manage drafts and send emails", { exact: false })).toBeVisible();
    await page.route("**/api/v1/mail/gmail/connect", (route) => route.fulfill({ json: { url: "https://accounts.google.com.evil.example/auth" } }));
    await gmail.getByRole("button", { name: "Connect Gmail" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "The address to connect Gmail was not one of Google's, so it was not opened." })).toBeVisible();
    await expect(page).toHaveURL(/\/job-emails#connect$/);
    await page.unroute("**/api/v1/mail/gmail/connect");
    await page.route("**/api/v1/mail/gmail/connect", (route) => route.fulfill({ json: { url: "https://accounts.google.com/o/oauth2/v2/auth?client_id=test&state=abc" } }));
    await page.route("https://accounts.google.com/**", (route) => route.fulfill({ contentType: "text/html", body: "<title>Google</title><h1>Stand-in for Google's page</h1>" }));
    await gmail.getByRole("button", { name: "Connect Gmail" }).click();
    await expect(page).toHaveURL("https://accounts.google.com/o/oauth2/v2/auth?client_id=test&state=abc");

    // Back, connected: a check on request, a problem explained, and the way to disconnect.
    state.status.gmail = { available: true, connected: true, address: "avery@gmail.example", checkedAt: new Date().toISOString(), problem: "Google no longer accepts the connection. Connect Gmail again." } as never;
    await page.goto("/job-emails?gmail=connected");
    await expect(page.getByRole("status").filter({ hasText: "Gmail is connected." })).toBeVisible();
    await part(page, "Connect");
    await expect(gmail).toContainText("Connected to avery@gmail.example.");
    await expect(gmail).toContainText("Last checked today.");
    await expect(gmail.getByText("Google no longer accepts the connection. Connect Gmail again.")).toBeVisible();
    await expect(gmail.getByRole("button", { name: "Connect again" })).toBeVisible();
    // Checking is at the top of the page, whichever part is open.
    await expect(gmail.getByRole("button", { name: "Check my email now" })).toHaveCount(0);
    await page.getByRole("button", { name: "Check my email now" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Found 1 new job requirement." })).toBeVisible();
    await expectNoA11yViolations(page);
    await gmail.getByRole("button", { name: "Disconnect" }).click();
    await expect(gmail.getByRole("button", { name: "Connect Gmail" })).toBeVisible();
    expect(calls.some((c) => c.method === "DELETE" && c.path === "/gmail")).toBeTruthy();
  });

  test("the morning email is chosen by hour and time zone, and everything kept can be deleted", async ({ page }) => {
    const state = { status: status({ newCount: 1 }), leads: [lead(1)] };
    const calls = await serve(page, state);
    await page.goto("/job-emails");
    await part(page, "Automatic");
    const digest = page.getByRole("region", { name: "Morning email" });
    await expect(digest.getByRole("checkbox", { name: "Send me the morning email" })).not.toBeChecked();
    // The time zone offered is the person's own, not the server's.
    await expect(digest.getByLabel("Time zone")).not.toHaveValue("UTC");
    await digest.getByRole("checkbox", { name: "Send me the morning email" }).check();
    await digest.getByLabel("Not before").selectOption({ label: "7:00 AM" });
    await digest.getByLabel("Time zone").fill("America/Chicago");
    await digest.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Saved. You will get an email after 7:00 AM on mornings when something new was found." })).toBeVisible();
    expect(calls.find((c) => c.method === "PUT")?.body).toEqual({ on: true, hour: 7, timeZone: "America/Chicago" });

    // A time zone the server does not know is explained in its own words.
    await page.route("**/api/v1/mail/digest", (route) =>
      route.fulfill({ status: 422, contentType: "application/problem+json", body: JSON.stringify({ status: 422, code: "validation_failed", title: "Invalid", detail: "Check the form.", errors: { timeZone: ["Choose a time zone from the list."] } }) }),
    );
    await digest.getByLabel("Time zone").fill("Mars/Olympus");
    await digest.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Choose a time zone from the list." })).toBeVisible();
    await page.unroute("**/api/v1/mail/digest");

    // What is kept is said plainly, and all of it can be deleted, after being asked.
    await part(page, "What is kept");
    const privacy = page.getByRole("region", { name: "What is kept, and deleting it" });
    await expect(privacy).toContainText("Not kept: every other email.");
    await expect(privacy).toContainText("It is not sent the sender's address, or anything from your profile.");
    await privacy.getByRole("button", { name: "Delete everything kept about my email" }).click();
    const dialog = page.getByRole("dialog", { name: "Delete everything kept about your email?" });
    await expect(dialog).toContainText("Jobs you already added to My jobs stay.");
    await expectNoA11yViolations(page);
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await part(page, "Found in your email");
    await expect(page.getByRole("list", { name: "New job requirements" }).getByRole("listitem")).toHaveCount(1);
    await part(page, "What is kept");
    await privacy.getByRole("button", { name: "Delete everything kept about my email" }).click();
    await dialog.getByRole("button", { name: "Delete it all" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Everything kept about your email was deleted." })).toBeVisible();
    await expect(page.getByRole("list", { name: "New job requirements" })).toHaveCount(0);
    await part(page, "Connect");
    await expect(page.getByText("zyxwvutsrqponmlk@in.example.test")).toBeVisible(); // a new address: the old one no longer works
  });

  test("on a copy where nothing is set up the page says so, and it is real against the server", async ({ page }) => {
    // No stand-ins here: the test server has no receiving address, no Google registration and no email service.
    await page.goto("/job-emails");
    await expect(page.getByRole("heading", { level: 1, name: "Job emails" })).toBeVisible();
    await expect(page.getByText("Nothing yet.", { exact: true })).toBeVisible();
    await part(page, "Connect");
    await expect(page.getByText("Receiving forwarded email is not set up on this copy of Career Studio yet. Connecting Gmail works without it.")).toBeVisible();
    await expect(page.getByText("Connecting Gmail is not set up on this copy of Career Studio yet. Forwarding works without it.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Connect Gmail" })).toHaveCount(0);
    // Nothing runs each morning on this copy, so no morning email is offered.
    await part(page, "Automatic");
    await expect(page.getByRole("region", { name: "Morning email" })).toContainText("The morning email is not switched on for this copy of Career Studio yet.");
    await expect(page.getByRole("checkbox", { name: "Send me the morning email" })).toHaveCount(0);
    await expectNoA11yViolations(page);
    // The doors for the receiving service and the scheduler do not exist without their secrets.
    expect((await page.request.post("/hooks/mail/inbound", { data: {} })).status()).toBe(404);
    expect((await page.request.post("/hooks/mail/run")).status()).toBe(404);
  });

  test("Also check Promotions: shown only when Gmail is connected, saved when turned on, put back with the reason when it fails", async ({ page }) => {
    const state = { status: status(), leads: [] as ReturnType<typeof lead>[] };
    await serve(page, state);
    await page.goto("/job-emails");
    await expect(page.getByRole("heading", { level: 1, name: "Job emails" })).toBeVisible();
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
  });

});

test.describe("Preparing a reply", () => {
  test("a reply is prepared on request and waits in Gmail as a draft; nothing is sent", async ({ page }) => {
    const state = { status: status({ gmail: { available: true, connected: true, address: "avery@gmail.example", checkedAt: new Date().toISOString(), problem: null, canDraft: true } }), leads: [lead(1), lead(2)] };
    const calls = await serve(page, state);
    await page.goto("/job-emails");
    const fresh = page.getByRole("list", { name: "New job requirements" }).getByRole("listitem");
    await expect(fresh.nth(0)).toContainText("Names your skills: C#, Azure (2 of your top strengths)");
    await fresh.nth(0).getByRole("button", { name: "Prepare a reply (Example role 1)" }).click();
    await expect(page.getByRole("status").filter({ hasText: "A reply is prepared for Example role 1. Nothing was sent." })).toBeVisible();

    // It is now one of the jobs, and says where the reply is, what to look at first, and that it has not been sent.
    await page.getByRole("button", { name: "Show the 1 already dealt with" }).click();
    const prepared = page.getByRole("group", { name: "The reply prepared for Example role 1" });
    await expect(prepared).toContainText("A draft is waiting in your Gmail");
    await expect(prepared).toContainText("Nothing has been sent: read it in Gmail and press Send there.");
    await expect(prepared).toContainText("Before you send:");
    await expect(prepared.getByRole("listitem")).toHaveText(["Fill in before sending: your hourly rate. These are marked in [square brackets] in the reply."]);
    const drafts = prepared.getByRole("link", { name: "Open my Gmail drafts" });
    await expect(drafts).toHaveAttribute("href", "https://mail.google.com/mail/#drafts");
    await expect(drafts).toHaveAttribute("rel", "noopener noreferrer");
    await expect(prepared.getByRole("link", { name: "See the reply (Example role 1)" })).toHaveAttribute("href", "/jobs/00000000-0000-7000-8000-0000000000cc#reply");
    await expect(page.getByRole("button", { name: "Prepare the reply again (Example role 1)" })).toBeVisible();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/job-emails-prepared.png`, fullPage: true });
    await expectNoA11yViolations(page);

    // The server cannot prepare one (no resume yet): it says why, in the server's words.
    await page.route("**/api/v1/mail/leads/*/prepare", (route) =>
      route.fulfill({ status: 409, contentType: "application/problem+json", body: JSON.stringify({ status: 409, code: "base_resume_missing", title: "Conflict", detail: "Upload your resume on your profile first: a reply is prepared with your resume attached." }) }),
    );
    await page.getByRole("list", { name: "New job requirements" }).getByRole("listitem").nth(0).getByRole("button", { name: "Prepare a reply (Example role 2)" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Upload your resume on your profile first" })).toBeVisible();
    expect(calls.filter((c) => c.path.endsWith("/prepare")).length).toBe(1);
  });

  test("with the rule on, checking email prepares a reply for each new requirement that names enough top strengths", async ({ page }) => {
    const state = { status: status({ newCount: 0, gmail: { available: true, connected: true, address: "avery@gmail.example", checkedAt: null, problem: null, canDraft: true } }), leads: [] as ReturnType<typeof lead>[] };
    const calls = await serve(page, state);
    await page.goto("/job-emails");

    // The rule: off to begin with; switched on for two top strengths.
    await part(page, "Automatic");
    const auto = page.getByRole("region", { name: "Prepare replies automatically" });
    await expect(auto).toContainText("You read it and send it yourself: Career Studio never sends.");
    await expect(auto.getByRole("checkbox", { name: "Prepare a reply automatically" })).not.toBeChecked();
    await auto.getByRole("checkbox", { name: "Prepare a reply automatically" }).check();
    await auto.getByLabel("When it names at least").selectOption({ label: "2 of my top strengths" });
    await auto.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("status").filter({ hasText: "a reply is prepared for each new requirement that names at least 2 of your top strengths" })).toBeVisible();
    expect(calls.find((c) => c.path === "/auto-prepare")?.body).toEqual({ on: true, minTopStrengths: 2 });
    await expectNoA11yViolations(page);

    // A check finds two; the server names one to prepare; the page prepares it and says what happened.
    await page.route("**/api/v1/mail/check", (route) => {
      state.leads.push(lead(1), lead(2));
      return route.fulfill({ json: { checked: 9, found: 2, toPrepare: [state.leads[0]!.id] } });
    });
    await page.getByRole("button", { name: "Check my email now" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Found 2 new job requirements. A reply was prepared. Nothing was sent." })).toBeVisible();
    await part(page, "Found in your email");
    await expect(page.getByRole("tab", { name: /^Found in your email/ })).toHaveText(/1 new$/);
    expect(calls.filter((c) => c.path.endsWith("/prepare")).map((c) => c.path)).toEqual([`/leads/${state.leads[0]!.id}/prepare`]);
    await expect(page.getByRole("list", { name: "New job requirements" }).getByRole("listitem")).toHaveCount(1); // the other still waits
    await page.getByRole("button", { name: "Show the 1 already dealt with" }).click();
    await expect(page.getByRole("group", { name: "The reply prepared for Example role 1" })).toContainText("A draft is waiting in your Gmail");
  });

  test("connected for reading only, the page offers to allow drafts, and a prepared reply says where it is", async ({ page }) => {
    const state = { status: status({ gmail: { available: true, connected: true, address: "avery@gmail.example", checkedAt: null, problem: null, canDraft: false } }), leads: [lead(1)] };
    await serve(page, state);
    await page.goto("/job-emails");
    await part(page, "Connect");
    const gmail = page.getByRole("region", { name: "Connect Gmail" });
    await expect(gmail.getByText("Drafts are not allowed yet.")).toBeVisible();
    await expect(gmail.getByRole("button", { name: "Connect again to allow drafts" })).toBeVisible();
    await part(page, "Found in your email");
    await page.getByRole("button", { name: "Prepare a reply (Example role 1)" }).click();
    await page.getByRole("button", { name: "Show the 1 already dealt with" }).click();
    const prepared = page.getByRole("group", { name: "The reply prepared for Example role 1" });
    await expect(prepared).toContainText("A reply is prepared");
    await expect(prepared).toContainText("It was not put in Gmail. Read and copy it on the job's Reply tab.");
    await expect(prepared.getByRole("link", { name: "Open my Gmail drafts" })).toHaveCount(0);
    await expectNoA11yViolations(page);
  });

  test("a whole row opens its email, and a button inside it does only its own action", async ({ page }) => {
    const state = { status: status(), leads: [lead(1), lead(2)] };
    const calls = await serve(page, state);
    await page.goto("/job-emails");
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
