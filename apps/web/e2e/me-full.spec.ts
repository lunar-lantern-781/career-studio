import { expect, freshAccount, test } from "./fixtures";
import { DESKTOP, PHONE, createResume, expectFoldAndWords, expectNoA11yViolations, expectTargets44, inFirstScreen, seedBaseResume, wordsAboveFold, WORD_BUDGET } from "./helpers";
import { standInMail } from "./journeys/audit";
import { AT, BACK, PATH, accountMenu, backLink, barLink, meIndex, meLink } from "./routes";

// Sprint 04b, story 4: Me in full (layout A, the side index), Profile and People. Fictional data only.
const headers = { "X-CareerStudio-Client": "web" };
const index = meIndex;

const THINGS = ["Profile", "Resumes", "People", "Portfolio"] as const;
const SETTINGS = ["Email settings", "Appearance", "Account"] as const;
const HREF: Record<string, string> = { Profile: PATH.profile, Resumes: PATH.resumes, People: PATH.people, Portfolio: PATH.portfolio, "Email settings": PATH.settingsEmail, Appearance: PATH.appearance, Account: PATH.settings };

test.describe("Me on a wide screen", () => {
  test.use({ viewport: DESKTOP });

  test("the bar's Me opens Me on Profile, with the index beside it; People is one click on", async ({ page }) => {
    test.slow();
    await page.goto(PATH.today);
    await meLink(page).click();
    await accountMenu(page).getByRole("link", { name: "All of Me" }).click(); // the menu's "All of Me" opens Me (on a wide screen, on Profile)
    await expect(page).toHaveURL(AT.profile);
    await expect(page.getByRole("heading", { level: 1, name: "Profile" })).toBeVisible();
    const nav = index(page);
    await expect(nav.getByRole("heading", { level: 2 })).toHaveText(["Your things", "Settings"]);
    await expect(nav.getByRole("link")).toHaveText([...THINGS, ...SETTINGS].map((n) => new RegExp(`^${n}`)));
    for (const name of [...THINGS, ...SETTINGS]) await expect(nav.getByRole("link", { name, exact: true })).toHaveAttribute("href", HREF[name]!);
    await expect(nav.getByRole("link", { name: "Profile", exact: true })).toHaveAttribute("aria-current", "page");
    await expect(nav.getByText(/^Signed in as /)).toBeVisible();
    await expect(nav.getByRole("button", { name: "Sign out" })).toBeVisible();
    // The index sits beside the page, not above it, and the arrow to Me is not drawn (the index is the way back).
    // (Changed on purpose, last review round: the same check, polled. The heading is drawn again once the profile has loaded, and a box read in that moment is null.)
    await expect
      .poll(async () => {
        const [navBox, mainBox] = await Promise.all([nav.boundingBox(), page.getByRole("heading", { level: 1, name: "Profile" }).boundingBox()]);
        return navBox && mainBox ? navBox.x + navBox.width <= mainBox.x : null;
      })
      .toBe(true);
    await expect(backLink(page, BACK.me)).toBeHidden();
    await expectNoA11yViolations(page);

    await nav.getByRole("link", { name: "People", exact: true }).click();
    await expect(page).toHaveURL(AT.people);
    await expect(nav.getByRole("link", { name: "People", exact: true })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { level: 1, name: "People" })).toBeVisible();
  });

  test("/me opens on Profile, every old address still works, and Google's return to Email is left as it is", async ({ page }) => {
    await page.goto(PATH.me);
    await expect(page).toHaveURL(AT.profile);
    for (const [from, heading] of [[PATH.settings, "Settings"], [PATH.appearance, "Appearance"], [PATH.portfolio, "Portfolio"], [PATH.resumes, "My resumes"]] as const) {
      await page.goto(from);
      await expect(page).toHaveURL(new RegExp(from.replace("/", "\\/") + "$"));
      await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    }
    // Google's return address still works: the page says how it went, then takes the word out of the address (as it always did).
    await page.goto(`${PATH.settingsEmail}?gmail=connected`);
    await expect(page.getByRole("heading", { level: 1, name: "Email" })).toBeVisible();
    await expect(page.getByText(/Gmail is connected\./)).toBeVisible();
    await expect(page).toHaveURL(AT.settingsEmail);
    await page.goto("/me/account#email");
    await expect(page).toHaveURL(/\/me\/email$/);
  });

  test("the resume editor keeps the full width, without the index, and has an arrow back to Resumes", async ({ page, request }) => {
    const id = await createResume(request, `Index resume ${Date.now().toString(36)}`);
    try {
      // An empty resume opens straight in the editor; its arrow leads back to the library, whose index then shows Resumes.
      await page.goto(PATH.resumeEdit(id));
      await expect(page.getByRole("heading", { level: 1, name: "Edit resume" })).toBeVisible();
      await expect(index(page)).toHaveCount(0);
      const box = (await page.getByRole("heading", { level: 1, name: "Edit resume" }).boundingBox())!;
      expect(box.x, "the editor starts at the left of the page, not beside an index").toBeLessThan(200);
      await expect(page.getByRole("link", { name: `Back to ${BACK.resumes}` })).toBeVisible();
      await expectNoA11yViolations(page);
      // New resume is a dialog over the library: no index beside it either.
      await page.goto(PATH.resumeNew);
      await expect(page.getByRole("dialog")).toBeVisible();
      await expect(index(page)).toHaveCount(0);
      await page.goto(PATH.resumeEdit(id));
      await page.getByRole("link", { name: `Back to ${BACK.resumes}` }).click();
      await expect(page).toHaveURL(AT.resumes);
      await expect(index(page).getByRole("link", { name: "Resumes", exact: true })).toHaveAttribute("aria-current", "page");
    } finally {
      await request.delete(`/api/v1/resumes/${id}`, { headers });
    }
  });

  test("nothing in Me is lost: every part is one click from the index, and its own features are there", async ({ page }) => {
    test.slow();
    // A profile with a name opens as a view, with Edit profile at its top.
    const got = await page.request.get("/api/v1/profile");
    const put = await page.request.put("/api/v1/profile", { headers: { ...headers, "If-Match": got.headers()["etag"]! }, data: { skills: [], links: { linkedin: "", github: "", portfolio: "", website: "" }, fullName: "Avery Example", currentTitle: "Backend engineer", currentClient: null, targetRole: "Backend Engineer" } });
    expect(put.ok(), `PUT /profile ${put.status()}`).toBeTruthy();
    await page.goto(PATH.profile);
    const nav = index(page);
    const go = async (name: string) => {
      await nav.getByRole("link", { name, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(HREF[name]!.replace(/\//g, "\\/") + "$"));
    };
    // Profile: its seven parts, and the three things done from its top.
    await go("Profile");
    await expect(page.getByRole("tablist", { name: "Parts of your profile" }).getByRole("tab")).toHaveText(["About you", "Target role", "Experience", "Projects", "Education & certifications", /^Skills/, "Resume"]);
    await expect(page.getByRole("button", { name: "Edit profile" })).toBeVisible();
    await expect(page.getByTestId("profile-fill")).toBeVisible(); // the worker's account has a base resume
    await expect(page.getByTestId("profile-add-experience")).toBeVisible();
    // Resumes: the library, new, and (by its own address) the editor.
    await go("Resumes");
    await expect(page.getByRole("heading", { level: 1, name: "My resumes" })).toBeVisible();
    await expect(page.getByRole("link", { name: /New resume|Create a resume|New/ }).first()).toBeVisible();
    // People: its four parts.
    await go("People");
    await expect(page.getByRole("tablist", { name: "People" }).getByRole("tab")).toHaveText([/^Contacts/, "Find recruiters", "Messages", "Reminders"]);
    // Portfolio.
    await go("Portfolio");
    await expect(page.getByRole("heading", { level: 1, name: "Portfolio" })).toBeVisible();
    // Email: Gmail, forwarding and what is kept; the automatic replies and the morning email.
    await go("Email settings");
    await expect(page.getByRole("tablist", { name: "Email settings" }).getByRole("tab")).toHaveText(["Connect", "Automatic"]);
    await expect(page.getByRole("heading", { level: 2, name: "What is kept, and deleting it" })).toBeVisible();
    await page.getByRole("tab", { name: "Automatic" }).click();
    await expect(page.getByRole("heading", { level: 2, name: "Prepare replies automatically" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "Morning email" })).toBeVisible();
    // Appearance: light or dark, and the color theme.
    await go("Appearance");
    await expect(page.getByRole("radio")).not.toHaveCount(0);
    await expect(page.getByText("Color theme")).toBeVisible();
    // Account: the details, the password, the AI allowance, and the way to delete the account.
    await go("Account");
    await expect(page.getByRole("heading", { level: 2, name: "Account" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Change password|Change my password/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /Delete (my )?account/i })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "Your allowances" })).toBeVisible();
    // Sign out is at the foot of the index (not pressed here).
    await expect(nav.getByTestId("me-sign-out")).toBeVisible();
    // The job emails the old account menu held are the tab of Jobs, as ever.
    await barLink(page, "jobs").click();
    await page.getByRole("tab", { name: /^From your email/ }).click();
    await expect(page).toHaveURL(AT.jobsEmail);
  });
});

test.describe("Me on a phone", () => {
  test.use({ viewport: PHONE, hasTouch: true });

  test("Me is the list; Profile and People are one tap each; the page has an arrow back", async ({ page }) => {
    test.slow();
    await page.goto(PATH.today);
    await barLink(page, "me").click();
    await expect(page).toHaveURL(AT.me);
    await expect(page.getByRole("heading", { level: 1, name: "Me" })).toBeVisible();
    const nav = index(page);
    await expect(nav.getByRole("link")).toHaveText([...THINGS, ...SETTINGS].map((n) => new RegExp(`^${n}`)));
    await expect(nav.getByRole("button", { name: "Sign out" })).toBeVisible();
    await expect(nav.getByText("Your public page")).toBeVisible(); // the hints are on the phone
    expect(await inFirstScreen(page, nav.getByRole("link", { name: "Profile", exact: true }))).toBe(true);
    expect(await inFirstScreen(page, nav.getByRole("link", { name: "People", exact: true }))).toBe(true);
    expect(await wordsAboveFold(page), "words on Me").toBeLessThanOrEqual(WORD_BUDGET);
    await expectTargets44(nav, "Me list");
    await expectNoA11yViolations(page);
    await page.emulateMedia({ colorScheme: "dark" });
    await expectNoA11yViolations(page);
    await page.emulateMedia({ colorScheme: "light" });

    await nav.getByRole("link", { name: "People", exact: true }).click();
    await expect(page).toHaveURL(AT.people);
    await expect(index(page)).toBeHidden(); // a page below Me is the page, with its arrow back
    await expect(backLink(page, BACK.me)).toBeVisible();
    await backLink(page, BACK.me).click();
    await expect(page).toHaveURL(AT.me);
    await nav.getByRole("link", { name: "Profile", exact: true }).click();
    await expect(page).toHaveURL(AT.profile);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

for (const [name, size] of [["phone", PHONE], ["desktop", DESKTOP]] as const) {
  test.describe(`Email in short form on a ${name}`, () => {
    test.use({ viewport: size, hasTouch: name === "phone" });

    test("Connect Gmail stays in view, the approved meaning is kept, and each part stays within the word budget", async ({ page }) => {
      test.slow();
      // Gmail not connected: the one filled button is Connect Gmail, above the fold.
      await page.route("**/api/v1/mail", (route) =>
        route.request().method() === "GET"
          ? route.fulfill({ json: { forwardAddress: "abcdefghijklmnop@in.example.test", forwardConfirm: null, gmail: { available: true, connected: false, address: null, checkedAt: null, problem: null, canDraft: false }, auto: { on: false, minTopStrengths: 1 }, digest: { on: false, hour: 8, timeZone: "UTC" }, canEmail: true, newCount: 0, readByAi: true } })
          : route.fallback(),
      );
      await page.goto(PATH.settingsEmail);
      const connect = page.getByRole("button", { name: "Connect Gmail" });
      await expectFoldAndWords(page, "Settings > Email: Connect (not connected)", connect);
      // (Changed on purpose, last review round: the visible line says sending is not on yet; the approved sentence is kept word for word under "What this means".)
      await expect(page.getByRole("region", { name: "Connect Gmail" }).getByText("Sending from Career Studio is not switched on yet. Until it is, you send replies yourself: from the draft left in your Gmail, or by copying the reply.", { exact: false })).toBeVisible();
      await page.getByText("What this means", { exact: true }).first().click();
      await expect(page.getByText("It sends only the one reply you preview and press Send on, and never applies for jobs.", { exact: false })).toBeVisible();
      // The unverified-app warning is one visible line, above the button (not only behind "What this means").
      const warning = page.getByTestId("unverified-warning");
      await expect(warning).toBeVisible();
      await expect(warning).toContainText("unverified-app warning");
      expect((await warning.boundingBox())!.y).toBeLessThan((await connect.boundingBox())!.y);
      // What a person agrees to is on show above the button, without opening anything.
      const section = page.getByRole("region", { name: "Connect Gmail" });
      for (const text of ["reads your inbox to find job emails", "can leave a reply as a draft in your Gmail", "Sending from Career Studio is not switched on yet. Until it is, you send replies yourself: from the draft left in your Gmail, or by copying the reply."]) {
        const at = section.getByText(text, { exact: false }).first();
        await expect(at).toBeVisible();
        expect((await at.boundingBox())!.y).toBeLessThan((await connect.boundingBox())!.y);
      }
      await expectNoA11yViolations(page);
      await page.unrouteAll({ behavior: "ignoreErrors" });

      // Gmail connected: Connect and Automatic, each within the budget; Save is in view on Automatic.
      await standInMail(page, "00000000-0000-7000-8000-0000000000aa");
      await page.goto(PATH.settingsEmail);
      const tabs = page.getByRole("tablist", { name: "Email settings" });
      await expect(tabs).toBeVisible();
      if (name === "phone") expect(await wordsAboveFold(page), "words on Email > Connect").toBeLessThanOrEqual(WORD_BUDGET);
      await expectNoA11yViolations(page);
      await tabs.getByRole("tab", { name: /^Automatic/ }).click();
      await expect(page.getByRole("heading", { level: 2, name: "Prepare replies automatically" })).toBeVisible();
      await expectFoldAndWords(page, "Settings > Email: Automatic", page.getByRole("button", { name: "Save", exact: true }));
      await expectNoA11yViolations(page);
    });
  });
}

test("a window made wider while Me is the list goes on to Profile", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto(PATH.me);
  await expect(page).toHaveURL(AT.me);
  await expect(page.getByRole("heading", { level: 1, name: "Me" })).toBeVisible();
  await page.setViewportSize(DESKTOP);
  await expect(page).toHaveURL(AT.profile);
});

test("'Add an experience' never throws away a form that is open: it is brought into focus with what was typed", async ({ page }) => {
  test.slow();
  await page.setViewportSize(DESKTOP);
  const got = await page.request.get("/api/v1/profile");
  const put = await page.request.put("/api/v1/profile", { headers: { ...headers, "If-Match": got.headers()["etag"]! }, data: { skills: [], links: { linkedin: "", github: "", portfolio: "", website: "" }, fullName: "Avery Example", currentTitle: "Backend engineer", currentClient: null, targetRole: "Backend Engineer" } });
  expect(put.ok(), `PUT /profile ${put.status()}`).toBeTruthy();
  await page.goto(PATH.profile);
  await page.getByTestId("profile-add-experience").click();
  const form = page.getByTestId("experience-form");
  await expect(form).toBeVisible();
  await form.getByLabel("Employer").fill("Contoso Bank");
  await page.getByTestId("profile-add-experience").click();
  await expect(form.getByLabel("Employer"), "the typing is still there").toHaveValue("Contoso Bank");
  await expect(form.getByRole("heading").first()).toBeFocused();
});

async function clearContacts(request: import("@playwright/test").APIRequestContext) {
  const items = ((await (await request.get("/api/v1/network/contacts", { headers })).json()) as { items: { id: string }[] }).items;
  for (const c of items) await request.delete(`/api/v1/network/contacts/${c.id}`, { headers });
}
const published = (id: string, name: string | null, more: object = {}) => ({
  id, name, title: name ? "Recruiter" : "Recruiting team", company: "Fabrikam Robotics", kind: name ? "job_contact" : "company_recruiter", email: name ? null : "careers@fabrikam.example", phone: null,
  profileUrl: null, location: "Austin, TX", industry: "Manufacturing", specialization: "Engineering", source: "posting", sourceUrl: "https://careers.example/fabrikam/1",
  firstSeenAt: new Date().toISOString(), lastVerifiedAt: new Date().toISOString(), openJobs: 2, savedId: null, ...more,
});

for (const [name, size] of [["phone", PHONE], ["desktop", DESKTOP]] as const) {
  test.describe(`People on a ${name}`, () => {
    test.use({ viewport: size, hasTouch: name === "phone" });
    test.beforeEach(async ({ request }) => clearContacts(request));
    test.afterEach(async ({ request }) => clearContacts(request));

    test("all four tabs are in view, and with no one yet the page says what to do", async ({ page }) => {
      test.slow();
      await page.goto(PATH.people);
      const tabs = page.getByRole("tablist", { name: "People" }).getByRole("tab");
      await expect(tabs).toHaveCount(4);
      for (const tab of await tabs.all()) {
        const box = (await tab.boundingBox())!;
        expect(box.x + box.width, `${await tab.textContent()} fits inside the screen`).toBeLessThanOrEqual(size.width);
        expect(box.x).toBeGreaterThanOrEqual(0);
      }
      if (name === "phone") await expectTargets44(page.getByRole("tablist", { name: "People" }), "People tabs");
      // Empty: no contacts.
      await expect(page.getByText("No one yet.")).toBeVisible();
      // Changed on purpose (Sprint 04b): the eight-field form opens when it is asked for, and can be put away again.
      const add = page.getByRole("region", { name: "Add someone" });
      await expect(add).toHaveCount(0);
      await expect(page.getByRole("tabpanel", { name: /^Contacts/ }).getByRole("textbox")).toHaveCount(0);
      await expectNoA11yViolations(page);
      await page.getByRole("button", { name: "Add someone" }).click();
      await expect(add).toBeVisible();
      await expectNoA11yViolations(page);
      await add.getByRole("button", { name: "Cancel" }).click();
      await expect(add).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Add someone" })).toBeFocused();
      await expect(page.getByText("No one yet.")).toBeVisible();
    });

    test("recruiter results keep the main action in view within the word budget; none found says what to try; a failed search says why", async ({ page }) => {
      test.slow();
      await page.route("**/api/v1/network/search?**", (route) =>
        route.fulfill({ json: { contacts: [published("c1", "Dana Lee"), published("c2", null)], total: 2, fromEmail: [], search: [{ label: "Recruiters on LinkedIn", url: "https://www.linkedin.com/search/results/people/?keywords=recruiter%20Fabrikam" }], industries: ["Manufacturing", "Technology"] } }),
      );
      await page.goto(PATH.peopleAt("find"));
      const find = page.getByRole("tabpanel", { name: "Find recruiters" });
      await find.getByLabel("Company").fill("Fabrikam");
      await find.getByLabel("Role they hire for").fill("Robotics Engineer");
      await find.getByRole("button", { name: "Search" }).click();
      const results = find.getByRole("list", { name: "Recruiters named by employers" }).getByRole("listitem");
      await expect(results).toHaveCount(2);
      await expectFoldAndWords(page, "Recruiter results", results.nth(0).getByRole("button", { name: "Save Dana Lee" }));
      await expectNoA11yViolations(page);
      // The provenance is still there (where and when it was published), one press away.
      await expect(results.nth(0).getByRole("link", { name: /the job posting/ })).toHaveAttribute("href", "https://careers.example/fabrikam/1");

      await page.unroute("**/api/v1/network/search?**");
      await page.route("**/api/v1/network/search?**", (route) => route.fulfill({ json: { contacts: [], total: 0, fromEmail: [], search: [{ label: "Recruiters on LinkedIn", url: "https://www.linkedin.com/search/results/people/?keywords=recruiter" }], industries: [] } }));
      await find.getByRole("button", { name: "Search" }).click();
      await expect(find.getByText("None found. Try fewer words, or open a LinkedIn search.")).toBeVisible();
      await expect(find.getByRole("link", { name: /Recruiters on LinkedIn/ })).toBeVisible();
      await expectNoA11yViolations(page);

      await page.unroute("**/api/v1/network/search?**");
      await page.route("**/api/v1/network/search?**", (route) => route.fulfill({ status: 503, json: { code: "unavailable", message: "Recruiter search is not available right now." } }));
      await find.getByRole("button", { name: "Search" }).click();
      await expect(find.getByRole("alert")).toBeVisible();
      await expect(find.getByLabel("Company")).toHaveValue("Fabrikam"); // what was typed is kept
    });

    test("a written message has its actions in view (sticky), the pane shows only the last message, earlier ones are one press away", async ({ page, request }) => {
      test.slow();
      const made = await request.post("/api/v1/network/contacts", { headers, data: { name: "Dana Lee", title: "Recruiter", company: "Fabrikam Robotics", kind: "job_contact", email: "dana@fabrikam.example" } });
      expect(made.ok()).toBeTruthy();
      await page.goto(PATH.people);
      const card = page.getByRole("region", { name: "Dana Lee" });
      await expect(card).toBeVisible();
      const compose = card.getByRole("group", { name: "Write a message to Dana Lee" });
      await compose.getByRole("button", { name: "Write it" }).click();
      await expect(card.getByRole("article")).toHaveCount(1);
      await expectFoldAndWords(page, "Message written", card.getByRole("article").first().getByRole("button", { name: "Copy" }), 140);
      await expectNoA11yViolations(page);
      await compose.getByLabel("Message").selectOption("follow_up");
      await compose.getByRole("button", { name: "Write it" }).click();
      await expect(card.getByRole("article")).toHaveCount(1); // still only the last one
      await expect(card.getByRole("article").first()).toContainText("Follow-up email");
      await expect(card.getByRole("button", { name: "Copy" }).first()).toBeVisible();
      expect(await inFirstScreen(page, card.getByRole("article").first().getByRole("button", { name: "Copy" })), "Copy stays in view").toBe(true);
      await card.getByRole("button", { name: "Show 1 earlier message" }).click();
      await expect(card.getByRole("article")).toHaveCount(2);
      await card.getByRole("button", { name: "Show only the last message" }).click();
      await expect(card.getByRole("article")).toHaveCount(1);
      // All of them are under Messages.
      await page.getByRole("tab", { name: "Messages" }).click();
      await expect(page.getByRole("tabpanel", { name: "Messages" }).getByRole("article")).toHaveCount(2);
    });
  });
}

test.describe("Profile on a phone", () => {
  test.use({ viewport: PHONE, hasTouch: true });

  test("the main action is in the first screen, with no profile yet and with one; the new account's profile page says what to do", async ({ page }) => {
    test.slow();
    await freshAccount(page, "profile-fold");
    await page.goto(PATH.profile);
    // No profile yet: the page opens to fill it in, from a resume or by hand.
    await expect(page.getByRole("heading", { level: 1, name: "Profile" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Resume" })).toHaveAttribute("aria-selected", "true");
    await expectNoA11yViolations(page);
    await seedBaseResume(page.context().request);
    await page.reload();
    await expectFoldAndWords(page, "Profile (no profile yet, with a resume)", page.getByRole("tab", { name: "Resume" }));
  });

  test("Fill from my resume takes four taps from the bar (Me, Profile, Fill, Add), and adding an experience five", async ({ page }) => {
    test.slow();
    await freshAccount(page, "profile-clicks");
    await seedBaseResume(page.context().request);
    // A profile with a name so that it opens as a view.
    const got = await page.request.get("/api/v1/profile");
    const put = await page.request.put("/api/v1/profile", { headers: { ...headers, "If-Match": got.headers()["etag"]! }, data: { skills: [], links: { linkedin: "", github: "", portfolio: "", website: "" }, fullName: "Avery Example", currentTitle: "Backend engineer", currentClient: null, targetRole: "Backend Engineer" } });
    expect(put.ok(), `PUT /profile ${put.status()}`).toBeTruthy();
    await page.goto(PATH.today);
    let taps = 0;
    const tap = async (l: import("@playwright/test").Locator) => { taps++; await l.click(); };
    await tap(barLink(page, "me"));
    await tap(index(page).getByRole("link", { name: "Profile", exact: true }));
    await expect(page.getByRole("heading", { level: 1, name: "Profile" })).toBeVisible();
    await expectFoldAndWords(page, "Profile (view)", page.getByRole("button", { name: "Edit profile" }));
    expect(await inFirstScreen(page, page.getByTestId("profile-fill"))).toBe(true);
    expect(await inFirstScreen(page, page.getByTestId("profile-add-experience"))).toBe(true);
    await expectNoA11yViolations(page);
    await tap(page.getByTestId("profile-fill"));
    await expect(page.getByTestId("records-review")).toBeVisible();
    await tap(page.getByTestId("fill-apply"));
    await expect(page.getByTestId("fill-done")).toContainText("Added");
    expect(taps, "taps for Fill from my resume").toBeLessThanOrEqual(4);

    taps = 2; // Me and Profile again
    await page.goto(PATH.profile);
    await tap(page.getByTestId("profile-add-experience"));
    const form = page.getByTestId("experience-form");
    await expect(form).toBeVisible();
    await form.getByLabel("Employer").fill("Contoso Bank");
    await form.getByLabel("Job title").fill("Platform Engineer");
    taps++;
    await form.getByLabel("Start month").selectOption("03");
    await form.getByLabel("Start year").fill("2022");
    await tap(page.getByTestId("experience-save"));
    await expect(page.getByTestId("experience-row").filter({ hasText: "Platform Engineer, Contoso Bank" })).toBeVisible();
    expect(taps, "taps for adding an experience").toBeLessThanOrEqual(5);
  });
});

