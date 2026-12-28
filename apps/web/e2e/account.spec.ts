import { expect, test, type Page } from "./fixtures";
import { expectNoA11yViolations } from "./helpers";
import { PATH, AT, barLink, bar } from "./routes";

// These tests are about signing in, so they start signed out.
test.use({ storageState: { cookies: [], origins: [] } });

const PASSWORD = "Correct-horse-9";
const newEmail = () => `person.${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}@example.test`;
const headers = { "X-CareerStudio-Client": "web" };

async function fill(page: Page, email: string, password: string) {
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  // The page for a new account asks for the password twice.
  const again = page.getByLabel("Confirm password");
  if (await again.count()) await again.fill(password);
}

test.describe("Accounts", () => {
  test("a visitor is asked to sign in, and lands on the page they wanted", async ({ page, request }) => {
    const email = newEmail();
    expect((await request.post("/api/v1/auth/register", { headers, data: { email, password: PASSWORD } })).status()).toBe(200);

    await page.goto(PATH.jobsHistory);
    await expect(page).toHaveURL(AT.signinNext(PATH.jobsHistory));
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
    await expectNoA11yViolations(page);

    await fill(page, email, PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(page).toHaveURL(AT.jobsHistory);
    await expect(page.getByRole("heading", { name: "Jobs you have added" })).toBeVisible();
  });

  test("an account is created, used and signed out of", async ({ page }) => {
    const email = newEmail();
    await page.goto("/signup");
    await expect(page.getByRole("heading", { level: 1, name: "Create your account" })).toBeVisible();
    await expectNoA11yViolations(page);

    // What is wrong is said next to the field, and the field is focused.
    await fill(page, "not an email", "short");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByText("Enter an email address like name@example.com.")).toBeVisible();
    await expect(page.getByText("Use at least 8 characters.")).toBeVisible();
    await expect(page.getByLabel("Email address")).toBeFocused();
    await expectNoA11yViolations(page);

    // The rules are ticked off while typing, and each field is checked when it is left.
    const rules = page.getByRole("list", { name: "Password rules" });
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password", { exact: true }).fill("aaaaaaaa");
    await expect(rules.getByText("At least 8 characters")).toContainText("(met)");
    await expect(rules.getByText("An uppercase letter")).toContainText("(not met yet)");
    await expect(rules.getByText("A number")).toContainText("(not met yet)");
    await expect(rules.getByText("A special character")).toContainText("(not met yet)");
    await page.getByLabel("Password", { exact: true }).fill("Aaaaaaa1");
    await expect(rules.getByText("An uppercase letter")).toContainText("(met)");
    await expect(rules.getByText("A number")).toContainText("(met)");
    await page.getByLabel("Email address").focus();
    await expect(page.getByText("Add a special character, such as ! or #.")).toBeVisible();
    await page.getByLabel("Password", { exact: true }).fill(email);
    await expect(rules.getByText("Not your email address or the name in it")).toContainText("(not met yet)");
    await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await expect(rules.getByText("(not met yet)")).toHaveCount(0);
    await page.getByLabel("Confirm password").fill("something else entirely");
    await page.getByLabel("Email address").focus();
    await expect(page.getByText("The two passwords do not match.")).toBeVisible();
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByLabel("Confirm password")).toBeFocused();
    await expect(page).toHaveURL(/\/signup$/);
    await expectNoA11yViolations(page);

    // The server refuses a password everyone tries first.
    await fill(page, email, "Password123!");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByText("That password is too easy to guess. Choose another.")).toBeVisible();
    await expect(page.getByLabel("Password", { exact: true })).toBeFocused();

    await fill(page, email, PASSWORD);
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL(AT.today);

    // A new account starts with nothing: no one else's work is in it.
    await page.goto(PATH.resumes);
    await expect(page.getByRole("heading", { level: 1, name: "Resumes" })).toBeVisible();
    await expect(page.getByRole("listitem").filter({ hasText: "Open" })).toHaveCount(0);

    await page.goto(PATH.settings);
    const account = page.getByRole("region", { name: "Account" });
    await expect(account.getByText(email)).toBeVisible();
    await expect(page.getByRole("region", { name: "Your allowances" })).toContainText(/AI runs: 0 of \d+ used today/);
    await expectNoA11yViolations(page);
    await account.getByRole("button", { name: "Sign out" }).click();

    await expect(page).toHaveURL(/\/signin$/);
    // Signed out, the pages about an account ask to sign in; the start page is open to anyone.
    await page.goto(PATH.resumes);
    await expect(page).toHaveURL(AT.signinNext(PATH.resumes));
    await page.goto(PATH.today);
    await expect(page.getByRole("heading", { level: 1, name: "A resume written for each job" })).toBeVisible();
  });

  test("the sign-in pages have the same bar as every other page, and the logo leads to the start page", async ({ page }) => {
    const name = page.getByRole("link", { name: /Career Studio.*go to the start page/i }).filter({ visible: true });
    for (const path of ["/signin", "/signup", "/forgot-password"]) {
      await page.setViewportSize({ width: 1360, height: 800 });
      await page.goto(path);
      // The places a visitor can go, as on any other page: someone who does not want to sign in after all has a way on.
      const nav = bar(page);
      await expect(nav.getByRole("link")).toHaveText(["Today", "Jobs", "Prepare"]); // (Sprint 04: the four places; a visitor has no Me)
      await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toBeVisible();
      // The name is there once, in the horizon, and is a link to the start page; Today is also the first place of the bar.
      for (const width of [390, 900, 1360]) {
        await page.setViewportSize({ width, height: 800 });
        // Sprint 05, story 5: the sign-in pages have the horizon as their header with the logo in it, on a phone too (as the story asks); the bar of
        // places is unchanged (along the bottom on a phone), and Today is still its first place.
        await expect(name).toHaveCount(1);
        await expect(name).toHaveAttribute("href", PATH.today);
        if (width <= 760) await expect(barLink(page, "today")).toHaveAttribute("href", PATH.today);
        await expect(barLink(page, "jobs")).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
      }
      await expectNoA11yViolations(page);
      await page.setViewportSize({ width: 1360, height: 800 });
      await name.click();
      await expect(page).toHaveURL(AT.today);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    }
    // With the keyboard: the way past the bar first, then the name.
    await page.setViewportSize({ width: 1360, height: 800 });
    await page.goto("/signin");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(name).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(AT.today);
  });

  test("a wrong password is refused without saying which part was wrong", async ({ page, request }) => {
    const email = newEmail();
    expect((await request.post("/api/v1/auth/register", { headers, data: { email, password: PASSWORD } })).status()).toBe(200);
    await page.goto("/signin");

    await fill(page, email, "not the right password");
    await page.getByRole("button", { name: "Sign in" }).click();

    const alert = page.getByRole("alert").filter({ hasText: "You could not be signed in." });
    await expect(alert).toContainText("The email or password is not right.");
    await expect(page).toHaveURL(/\/signin$/);
    await expectNoA11yViolations(page);

    // An address with no account gets the same answer.
    await fill(page, newEmail(), PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(alert).toContainText("The email or password is not right.");
  });

  test("an email address that already has an account is pointed to sign in", async ({ page, request }) => {
    const email = newEmail();
    expect((await request.post("/api/v1/auth/register", { headers, data: { email, password: PASSWORD } })).status()).toBe(200);
    await page.goto("/signup");

    await fill(page, email, PASSWORD);
    await page.getByRole("button", { name: "Create account" }).click();

    await expect(page.getByRole("alert").filter({ hasText: "The account could not be created." })).toContainText("An account with this email address already exists.");
    await page.getByRole("link", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/signin$/);
  });

  test("an account is deleted from Settings with its password, and then it is gone", async ({ page, request }) => {
    const email = newEmail();
    await page.goto("/signup");
    await fill(page, email, PASSWORD);
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL(AT.today);
    await page.goto(PATH.settings);
    const account = page.getByRole("region", { name: "Account" });

    // It is asked for in a dialog of its own, which says what goes and can be backed out of.
    await account.getByRole("button", { name: "Delete my account…" }).click();
    const dialog = page.getByRole("dialog", { name: "Delete your account?" });
    await expect(dialog).toContainText(email);
    await expect(dialog).toContainText("This cannot be undone.");
    await expect(dialog.getByLabel("Your password, to confirm")).toBeFocused();
    await expectNoA11yViolations(page);
    await dialog.getByRole("button", { name: "Keep my account" }).click();
    await expect(dialog).toBeHidden();

    // Not without the password, and not with a wrong one.
    await account.getByRole("button", { name: "Delete my account…" }).click();
    await dialog.getByRole("button", { name: "Delete account for good" }).click();
    await expect(dialog.getByRole("alert")).toContainText("Enter your password.");
    await dialog.getByLabel("Your password, to confirm").fill("not my password");
    await dialog.getByRole("button", { name: "Delete account for good" }).click();
    await expect(dialog.getByRole("alert")).toContainText("That is not your password.");
    await page.reload();
    await expect(page.getByRole("region", { name: "Account" })).toContainText(email); // still there

    await page.getByRole("region", { name: "Account" }).getByRole("button", { name: "Delete my account…" }).click();
    await dialog.getByLabel("Your password, to confirm").fill(PASSWORD);
    await dialog.getByRole("button", { name: "Delete account for good" }).click();

    // Signed out, on the start page; the address and password no longer sign in.
    await expect(page).toHaveURL(AT.today);
    await page.goto(PATH.resumes);
    await expect(page).toHaveURL(AT.signinNext(PATH.resumes));
    expect((await request.post("/api/v1/auth/sign-in", { headers, data: { email, password: PASSWORD } })).status()).toBe(401);
  });

  test("the password is changed from Settings, and the new one signs in", async ({ page }) => {
    const email = newEmail();
    const next = "Different-pass-7";
    await page.goto("/signup");
    await fill(page, email, PASSWORD);
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL(AT.today);
    await page.goto(PATH.settings);
    const account = page.getByRole("region", { name: "Account" });

    await account.getByLabel("Current password").fill("not my password");
    await account.getByLabel("New password", { exact: true }).fill(next);
    await account.getByLabel("Confirm new password").fill("not the same thing");
    await account.getByRole("button", { name: "Change password" }).click();
    await expect(account.getByText("The two passwords do not match.")).toBeVisible();
    await account.getByLabel("Confirm new password").fill(next);
    await account.getByRole("button", { name: "Change password" }).click();
    await expect(account.getByText("That is not your current password.")).toBeVisible();
    await expect(account.getByLabel("Current password")).toBeFocused();

    await account.getByLabel("Current password").fill(PASSWORD);
    await account.getByRole("button", { name: "Change password" }).click();
    await expect(account.getByRole("status")).toContainText("Password changed.");

    // Still signed in here; the old password no longer works.
    await page.reload();
    await expect(account.getByText(email)).toBeVisible();
    await account.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/signin$/);
    await fill(page, email, PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "You could not be signed in." })).toContainText("The email or password is not right.");
    await fill(page, email, next);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(AT.today);
  });

  test("a link that names another site does not leave the app after sign-in", async ({ page, request }) => {
    const email = newEmail();
    expect((await request.post("/api/v1/auth/register", { headers, data: { email, password: PASSWORD } })).status()).toBe(200);
    await page.goto("/signin?next=https%3A%2F%2Fexample.com%2F");

    await fill(page, email, PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(page).toHaveURL(new URL(PATH.today, test.info().project.use.baseURL!).href); // this app's own start page, whatever port the run uses
  });
});
