import { expect, test, type Page } from "./fixtures";
import { expectNoA11yViolations } from "./helpers";
import { PATH, at } from "./routes";

// The pages reached from emailed links. The test API sends no email, so its answers are stood in for here;
// the real links, their expiry and single use are tested against the API itself.
const TOKEN = "abcDEF123_-abcDEF123_-abcDEF123_-abcDEF1234";
const problem = (status: number, code: string, detail: string, extra: object = {}) => ({
  status,
  contentType: "application/problem+json",
  body: JSON.stringify({ status, code, detail, ...extra }),
});

test.describe("Email links (signed out)", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("a forgotten password: ask for the link from the sign-in page", async ({ page }) => {
    const asked: string[] = [];
    await page.route("**/api/v1/auth/forgot-password", async (route) => {
      asked.push((route.request().postDataJSON() as { email: string }).email);
      await route.fulfill({ status: 204 });
    });
    await page.goto("/signin");
    await page.getByRole("link", { name: "Forgot your password?" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Forgot your password?" })).toBeVisible();
    await expectNoA11yViolations(page);

    await page.getByRole("button", { name: "Send the link" }).click();
    await expect(page.getByText("Enter your email address.")).toBeVisible();
    await expect(page.getByLabel("Email address")).toBeFocused();

    await page.getByLabel("Email address").fill("  avery@example.test ");
    await page.getByRole("button", { name: "Send the link" }).click();

    // It never says whether the address has an account.
    await expect(page.getByText("If avery@example.test has an account, we have sent it a link")).toBeVisible();
    expect(asked).toEqual(["avery@example.test"]);
    await expectNoA11yViolations(page);
    await page.getByRole("link", { name: "Back to sign in" }).click();
    await expect(page).toHaveURL(/\/signin$/);
  });

  test("the emailed link sets a new password, and its secret leaves the address bar", async ({ page }) => {
    const sent: { token: string; password: string }[] = [];
    await page.route("**/api/v1/auth/reset-password", async (route) => {
      const body = route.request().postDataJSON() as { token: string; password: string };
      sent.push(body);
      if (body.password === "Password123!") await route.fulfill(problem(422, "validation_failed", "Check the fields.", { errors: { password: ["That password is too easy to guess. Choose another."] } }));
      else await route.fulfill({ status: 204 });
    });
    await page.goto(`/reset-password#token=${TOKEN}`);
    await expect(page.getByRole("heading", { level: 1, name: "Set a new password" })).toBeVisible();
    await expect(page).toHaveURL(/\/reset-password$/);
    await expectNoA11yViolations(page);

    await page.getByLabel("New password", { exact: true }).fill("short");
    await page.getByRole("button", { name: "Set password" }).click();
    await expect(page.getByText("Use at least 8 characters.")).toBeVisible();
    expect(sent).toHaveLength(0);

    await page.getByLabel("New password", { exact: true }).fill("Password123!");
    await page.getByLabel("Confirm new password").fill("Password124!");
    await page.getByRole("button", { name: "Set password" }).click();
    await expect(page.getByText("The two passwords do not match.")).toBeVisible();
    expect(sent).toHaveLength(0);
    await page.getByLabel("Confirm new password").fill("Password123!");
    await page.getByRole("button", { name: "Set password" }).click();
    await expect(page.getByText("That password is too easy to guess. Choose another.")).toBeVisible();
    await expect(page.getByLabel("New password", { exact: true })).toBeFocused();

    await page.getByLabel("New password", { exact: true }).fill("Brand-new-pass-5");
    await page.getByLabel("Confirm new password").fill("Brand-new-pass-5");
    await page.getByRole("button", { name: "Set password" }).click();
    await expect(page.getByText("Your password is changed.")).toBeVisible();
    expect(sent.at(-1)).toEqual({ token: TOKEN, password: "Brand-new-pass-5" });
    await expectNoA11yViolations(page);
    await page.getByRole("link", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/signin$/);
  });

  test("a spent or missing link says so and offers a new one", async ({ page }) => {
    await page.route("**/api/v1/auth/reset-password", (route) => route.fulfill(problem(400, "invalid_token", "This link has expired or was already used. Ask for a new one.")));
    await page.goto("/reset-password");
    await expect(page.getByText("This link has expired or was already used.")).toBeVisible();
    await expectNoA11yViolations(page);

    await page.goto(`/reset-password#token=${TOKEN}`);
    await page.getByLabel("New password", { exact: true }).fill("Brand-new-pass-5");
    await page.getByLabel("Confirm new password").fill("Brand-new-pass-5");
    await page.getByRole("button", { name: "Set password" }).click();
    await expect(page.getByText("This link has expired or was already used.")).toBeVisible();
    await page.getByRole("link", { name: "Send a new link" }).click();
    await expect(page).toHaveURL(/\/forgot-password$/);
  });

  test("the confirmation link confirms the address once", async ({ page }) => {
    const tokens: string[] = [];
    await page.route("**/api/v1/auth/verify-email", async (route) => {
      tokens.push((route.request().postDataJSON() as { token: string }).token);
      await route.fulfill({ status: 204 });
    });
    await page.goto(`/verify-email#token=${TOKEN}`);

    await expect(page.getByText("Your email address is confirmed and the AI features are on.")).toBeVisible();
    await expect(page).toHaveURL(/\/verify-email$/);
    expect(tokens).toEqual([TOKEN]);
    await expectNoA11yViolations(page);
    await expect(page.getByRole("link", { name: "Open Career Studio" })).toHaveAttribute("href", PATH.today);
  });

  test("a confirmation link that no longer works says what to do", async ({ page }) => {
    await page.route("**/api/v1/auth/verify-email", (route) => route.fulfill(problem(400, "invalid_token", "This link has expired or was already used. Ask for a new one.")));
    await page.goto(`/verify-email#token=${TOKEN}`);

    await expect(page.getByText("This link has expired or was already used.")).toBeVisible();
    await expect(page.getByText("sign in and choose “Send the link again”")).toBeVisible();
    await expectNoA11yViolations(page);
  });
});

test.describe("Email links (signed in)", () => {
  const unconfirmed = async (page: Page) =>
    page.route("**/api/v1/auth/session", (route) =>
      route.fulfill({ json: { mode: "accounts", signedIn: true, email: "avery@example.test", registrationOpen: true, confirmEmail: true } }),
    );

  test("an account that has not confirmed its address is reminded on every page and can have the link sent again", async ({ page }) => {
    let resent = 0;
    await unconfirmed(page);
    await page.route("**/api/v1/auth/verify-email/resend", async (route) => {
      resent++;
      if (resent === 1) await route.fulfill({ status: 204 });
      else await route.fulfill(problem(429, "email_recently_sent", "An email was sent a moment ago. Check your inbox and spam folder, or try again in a minute."));
    });
    await page.goto(PATH.jobs);

    const banner = page.getByRole("region", { name: "Confirm your email address" });
    await expect(banner).toContainText("We sent a link to avery@example.test");
    // The page's own history arrives a moment later: checked once it is there.
    await expect(page.getByRole("list", { name: "Your positions" }).or(page.getByText("No jobs yet"))).toBeVisible(); // changed on purpose (Sprint 04b story 3): the empty list now says "No jobs yet"
    await expectNoA11yViolations(page);

    await banner.getByRole("button", { name: "Send the link again" }).click();
    await expect(banner.getByRole("status")).toHaveText("Sent. Check your inbox and your spam folder.");
    await banner.getByRole("button", { name: "Send the link again" }).click();
    await expect(banner.getByRole("status")).toContainText("An email was sent a moment ago.");
  });

  test("a confirmed account sees no reminder", async ({ page }) => {
    await page.goto(PATH.today);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("region", { name: "Confirm your email address" })).toHaveCount(0);
  });
});
