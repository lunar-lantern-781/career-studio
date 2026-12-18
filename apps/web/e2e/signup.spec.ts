import { expect, freshAccount, test, type Page } from "./fixtures";
import { SAMPLE_RESUME, docx, expectNoA11yViolations } from "./helpers";
import { PATH } from "./routes";

// Creating an account where email can be sent: details first, then a password from the emailed link.
// The test API sends no email, so its answers are stood in for here; the real flow is tested against the API.
const TOKEN = "abcDEF123_-abcDEF123_-abcDEF123_-abcDEF1234";
const problem = (status: number, code: string, detail: string, extra: object = {}) => ({
  status,
  contentType: "application/problem+json",
  body: JSON.stringify({ status, code, detail, ...extra }),
});
const session = (more: object) => ({ json: { mode: "accounts", signedIn: false, email: null, registrationOpen: true, signupByEmail: true, ...more } });

test.describe("Creating an account by email", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  const visitor = (page: Page) => page.route("**/api/v1/auth/session", (route) => route.fulfill(session({})));

  test("details are checked, sent with the resume, and the person is told to open the emailed link", async ({ page }) => {
    const sent: string[] = [];
    let resent = 0;
    await visitor(page);
    await page.route("**/api/v1/auth/sign-up", async (route) => {
      sent.push(route.request().postData() ?? "");
      await route.fulfill({ status: 204 });
    });
    await page.route("**/api/v1/auth/sign-up/resend", async (route) => {
      resent++;
      await route.fulfill({ status: 204 });
    });
    await page.goto("/signup");
    await expect(page.getByRole("heading", { level: 1, name: "Create your account" })).toBeVisible();
    await expect(page.getByLabel("Password")).toHaveCount(0); // the password comes later, from the link
    await expectNoA11yViolations(page);

    // Nothing filled in: each required field says so, and the first one is focused.
    await page.getByRole("button", { name: "Email me the link" }).click();
    await expect(page.getByText("Enter your first name.")).toBeVisible();
    await expect(page.getByText("Enter your last name.")).toBeVisible();
    await expect(page.getByText("Enter your email address.")).toBeVisible();
    await expect(page.getByLabel("First name")).toBeFocused();
    expect(sent).toHaveLength(0);

    // Each field is checked when it is left, and a file of the wrong kind is refused at once.
    await page.getByLabel("First name").fill("<b>Avery</b>");
    await page.getByLabel("Last name").focus();
    await expect(page.getByText("Enter your first name using letters.")).toBeVisible();
    await page.getByLabel("Email address").fill("avery@");
    await page.getByLabel("Last name").focus();
    await expect(page.getByText("Enter an email address like name@example.com.")).toBeVisible();
    await page.getByLabel(/Your resume/).setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: Buffer.from("not a resume") });
    await expect(page.getByText("Choose a Word document (.docx) or a PDF.")).toBeVisible();
    await expectNoA11yViolations(page);

    await page.getByLabel("First name").fill("Avery");
    await page.getByLabel("Last name").fill("Example");
    await page.getByLabel("Email address").fill("avery@example.test");
    await page.getByLabel(/Location/).fill("Springfield, IL");
    await page.getByLabel(/Your resume/).setInputFiles({ name: "avery-resume.docx", mimeType: "application/octet-stream", buffer: docx(SAMPLE_RESUME) });
    await expect(page.getByText("Choose a Word document (.docx) or a PDF.")).toHaveCount(0);
    await page.getByRole("button", { name: "Email me the link" }).click();

    await expect(page.getByRole("heading", { level: 1, name: "Check your email" })).toBeFocused();
    await expect(page.getByText("We sent a link to avery@example.test.")).toBeVisible();
    await expect(page.getByText("what you entered and your resume are deleted")).toBeVisible();
    expect(sent).toHaveLength(1);
    for (const part of ['name="firstName"', "Avery", 'name="lastName"', "Example", 'name="email"', "avery@example.test", "Springfield, IL", 'filename="avery-resume.docx"'])
      expect(sent[0]).toContain(part);
    await expectNoA11yViolations(page);

    await page.getByRole("button", { name: "Send the link again" }).click();
    await expect(page.getByRole("status")).toContainText("Sent again");
    expect(resent).toBe(1);

    // "Change my details" goes back to the form with what was typed still there.
    await page.getByRole("button", { name: "Change my details" }).click();
    await expect(page.getByLabel("First name")).toHaveValue("Avery");
  });

  test("what the server refuses is shown on the field it is about", async ({ page }) => {
    await visitor(page);
    await page.route("**/api/v1/auth/sign-up", (route) =>
      route.fulfill(problem(409, "email_taken", "An account with this email address already exists. Sign in instead.")),
    );
    await page.goto("/signup");
    await page.getByLabel("First name").fill("Avery");
    await page.getByLabel("Last name").fill("Example");
    await page.getByLabel("Email address").fill("avery@example.test");
    await page.getByRole("button", { name: "Email me the link" }).click();

    await expect(page.getByRole("alert").filter({ hasText: "The account could not be started." })).toContainText("already exists");
    await page.unroute("**/api/v1/auth/sign-up");
    await page.route("**/api/v1/auth/sign-up", (route) =>
      route.fulfill(problem(422, "validation_failed", "One or more values are invalid.", { errors: { resume: ["Upload a Word document (.docx) or a PDF."] } })),
    );
    await page.getByRole("button", { name: "Email me the link" }).click();
    await expect(page.getByText("Upload a Word document (.docx) or a PDF.")).toBeVisible();
    await expect(page.getByLabel(/Your resume/)).toBeFocused();
  });

  test("the emailed link greets the person and takes a password", async ({ page }) => {
    const sent: { token: string; password: string }[] = [];
    await page.route("**/api/v1/auth/sign-up/check", (route) => route.fulfill({ json: { firstName: "Avery", email: "avery@example.test" } }));
    await page.route("**/api/v1/auth/sign-up/complete", async (route) => {
      sent.push(route.request().postDataJSON() as { token: string; password: string });
      await route.fulfill({ json: { mode: "accounts", signedIn: true, email: "avery@example.test", registrationOpen: true, signupResume: null } });
    });
    await page.goto(`/complete-signup#token=${TOKEN}`);

    await expect(page.getByRole("heading", { level: 1, name: "Welcome, Avery" })).toBeVisible();
    await expect(page.getByText("avery@example.test")).toBeVisible();
    await expect(page).toHaveURL(/\/complete-signup$/); // the secret has left the address bar
    await expectNoA11yViolations(page);

    await page.getByLabel("Password", { exact: true }).fill("nouppercase-9");
    await page.getByLabel("Confirm password").fill("nouppercase-9");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByText("Add an uppercase letter.")).toBeVisible();
    await page.getByLabel("Password", { exact: true }).fill("Correct-horse-9");
    await page.getByLabel("Confirm password").fill("Correct-horse-8");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByText("The two passwords do not match.")).toBeVisible();
    expect(sent).toHaveLength(0);
    await expectNoA11yViolations(page);

    await page.getByLabel("Confirm password").fill("Correct-horse-9");
    await page.getByRole("button", { name: "Create account" }).click();
    await page.waitForURL(/\/(today|signin)$/); // the stand-in session is not a real one, so the app asks to sign in
    expect(sent).toEqual([{ token: TOKEN, password: "Correct-horse-9" }]);
  });

  test("a link that no longer works offers to start again or sign in", async ({ page }) => {
    await page.route("**/api/v1/auth/sign-up/check", (route) => route.fulfill(problem(400, "invalid_token", "This link has expired or was already used. Ask for a new one.")));
    await page.goto(`/complete-signup#token=${TOKEN}`);

    await expect(page.getByText("This link has expired or was already used.")).toBeVisible();
    await expectNoA11yViolations(page);
    await page.getByRole("link", { name: "Start again" }).click();
    await expect(page).toHaveURL(/\/signup$/);
  });

  test("where no email can be sent, the password is chosen on the same page", async ({ page }) => {
    await page.goto("/signup");
    await expect(page.getByLabel("Password", { exact: true })).toBeVisible();
    await expect(page.getByLabel("First name")).toHaveCount(0);
  });
});

test.describe("The resume uploaded when signing up", () => {
  // The notice is in the profile editor's Resume tab, which opens by itself only when nothing is saved on the profile
  // (otherwise the read-only view opens). So each test starts as a brand-new account with an empty profile.
  let account: { password: string };
  test.beforeEach(async ({ page }) => {
    account = await freshAccount(page, "signup");
  });
  test.afterEach(async ({ page }) => {
    await page.context().request.post("/api/v1/auth/delete-account", { headers: { "X-CareerStudio-Client": "web" }, data: { password: account.password } }).catch(() => undefined);
  });

  const waiting = (page: Page) =>
    page.route("**/api/v1/auth/session", (route) =>
      route.fulfill({ json: { mode: "accounts", signedIn: true, email: "avery@example.test", registrationOpen: true, signupResume: "avery-resume.docx" } }),
    );

  test("waits on the profile page, and is read into the form when asked", async ({ page }) => {
    await waiting(page);
    await page.route("**/api/v1/auth/sign-up/resume", (route) =>
      route.request().method() === "GET" ? route.fulfill({ status: 200, contentType: "application/octet-stream", body: docx(SAMPLE_RESUME) }) : route.fulfill({ status: 204 }),
    );
    await page.goto(PATH.profile);

    const notice = page.getByRole("region", { name: "The resume you uploaded when signing up" });
    await expect(notice).toContainText("Your resume is waiting: avery-resume.docx");
    await expectNoA11yViolations(page);
    await notice.getByRole("button", { name: "Read my resume" }).click();

    await expect(page.getByRole("heading", { name: "Found in avery-resume.docx" })).toBeFocused();
  });

  test("can be deleted instead", async ({ page }) => {
    let deleted = 0;
    await waiting(page);
    await page.route("**/api/v1/auth/sign-up/resume", async (route) => {
      if (route.request().method() === "DELETE") deleted++;
      await route.fulfill({ status: 204 });
    });
    await page.goto(PATH.profile);

    const notice = page.getByRole("region", { name: "The resume you uploaded when signing up" });
    await notice.getByRole("button", { name: "Delete it" }).click();

    await expect(notice).toHaveCount(0);
    expect(deleted).toBe(1);
  });
});
