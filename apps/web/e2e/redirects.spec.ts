import { expect, test } from "./fixtures";
import { PATH, at } from "./routes";

// Sprint 04, story 1: every old address still works, for good. Links to them are out in morning emails, Gmail drafts and bookmarks, so each
// is a permanent redirect (308) to a fixed path on this site, with the query kept and, in the browser, the "#..." kept too.
// The old addresses are written out here on purpose: this is the one place that names them.
const HOP = [
  ["/home", "/today"],
  ["/find-jobs", "/jobs/search"],
  ["/find-jobs/abc-123", "/jobs/search/abc-123"],
  ["/find-jobs?job=b2", "/jobs/search?job=b2"],
  ["/job-emails", "/jobs#email"],
  ["/job-emails?gmail=connected", "/me/email?gmail=connected"],
  ["/job-emails?gmail=declined", "/me/email?gmail=declined"],
  ["/interview-prep", "/prepare"],
  ["/learn", "/prepare/learn"],
  ["/learn/studio", "/prepare/learn/studio"],
  ["/learn/dsa", "/prepare/learn/dsa"],
  ["/learn/dsa/dsa-recursion?step=3", "/prepare/learn/dsa/dsa-recursion?step=3"],
  ["/network", "/me/people"],
  ["/portfolio", "/me/portfolio"],
  ["/profile", "/me/profile"],
  ["/resumes", "/me/resumes"],
  ["/resumes/new", "/me/resumes/new"],
  ["/resumes/00000000-0000-7000-8000-0000000000ff/edit", "/me/resumes/00000000-0000-7000-8000-0000000000ff/edit"],
  ["/settings", "/me/account"],
  ["/settings?gmail=connected", "/me/account?gmail=connected"],
] as const;

test.describe("Old addresses redirect for good", () => {
  for (const [from, to] of HOP) {
    test(`${from} is a permanent redirect to ${to}`, async ({ request }) => {
      const r = await request.get(from, { maxRedirects: 0 });
      expect(r.status()).toBe(308);
      const location = r.headers()["location"]!;
      // A fixed path on this site (no host), with the query kept.
      expect(location.startsWith("/"), `Location ${location}`).toBeTruthy();
      expect(location.startsWith("//")).toBeFalsy();
      expect(location).toBe(to);
    });
  }

  test("the root address goes to Today", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(at(PATH.today));
  });

  test("in a browser the query and the #part are kept, and the page found is a real page", async ({ page }) => {
    const cases: [string, RegExp][] = [
      ["/settings#email", /\/me\/email$/], // the old Email tab: the page sends it on to /me/email
      ["/me/account#email", /\/me\/email$/],
      ["/interview-prep#mine", /\/prepare#mine$/],
      ["/network#reminders", /\/me\/people#reminders$/],
      ["/learn/dsa?step=1", /\/prepare\/learn\/dsa\?step=1$/],
      ["/find-jobs#prepare", /\/jobs\/search#prepare$/],
    ];
    for (const [from, to] of cases) {
      await page.goto(from);
      await expect(page).toHaveURL(to);
      await expect(page.getByRole("heading", { name: /could not be found|not found/i })).toHaveCount(0);
    }
  });

  test("the old place pages open the right page", async ({ page }) => {
    for (const [from, heading] of [
      ["/home", /^Good (morning|afternoon|evening)/],
      ["/profile", /^(Profile|Edit profile)$/],
      ["/resumes", "My resumes"],
      ["/settings", "Settings"],
      ["/learn", "Learn"],
      ["/interview-prep", "Interview prep"],
      ["/network", /Network|People/],
    ] as const) {
      await page.goto(from);
      await expect(page.getByRole("heading", { level: 1, name: heading }).first()).toBeVisible();
    }
  });

  test("account settings have no Email tab: the old #email link lands on Me > Email, and a non-owner has no tabs at all", async ({ page }) => {
    await page.goto("/me/account");
    await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Email" })).toHaveCount(0);
    await expect(page.getByRole("tablist", { name: "Settings" })).toHaveCount(0);
    await page.goto("/me/account?gmail=connected#email");
    await expect(page).toHaveURL(/\/me\/email/);
    await expect(page.getByRole("heading", { level: 1, name: "Email" })).toBeVisible();
  });

  test("an address cannot be used to send someone to another site", async ({ request }) => {
    // The destinations are fixed. A path that looks like a site, or carries one in its query, is not followed anywhere else.
    for (const from of ["//example.com/home", "/home?next=https://example.com", "/profile?redirect=//example.com"]) {
      const r = await request.get(from, { maxRedirects: 0 });
      const location = r.headers()["location"] ?? "";
      expect(location.startsWith("http"), `${from} -> ${location}`).toBeFalsy();
      expect(location.startsWith("//"), `${from} -> ${location}`).toBeFalsy();
    }
  });
});

test.describe("A signed-out visitor to an old signed-in address", () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  for (const [from, to] of [["/profile", "/me/profile"], ["/resumes", "/me/resumes"], ["/network", "/me/people"], ["/portfolio", "/me/portfolio"], ["/settings", "/me/account"]] as const) {
    test(`${from} goes to sign-in and then to ${to}`, async ({ page }) => {
      await page.goto(from);
      await expect(page).toHaveURL(new RegExp(`/signin\\?next=${encodeURIComponent(to).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`));
    });
  }
});
