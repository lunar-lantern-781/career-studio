import { readFileSync } from "node:fs";
import { expect, freshAccount, test, type Page } from "./fixtures";
import { SAMPLE_RESUME, docx, docxParagraphs, expectNoA11yViolations } from "./helpers";
import { PATH, AT, bar, BACK, barLink, jobTab } from "./routes";

// The app has one local user, so these tests share one profile: run them one after another and start each from empty.
test.describe.configure({ mode: "serial" });

const headers = { "X-CareerStudio-Client": "web" };

async function resetProfile(page: Page) {
  // Sprint 02: jobs, projects, education and links belong to the profile too (another spec on this worker may have left some).
  let etag = (await page.request.get("/api/v1/profile")).headers()["etag"]!;
  const body = (await (await page.request.get("/api/v1/profile")).json()) as Record<string, { id: string }[]>;
  for (const section of ["experience", "projects", "education", "certifications"])
    for (const item of body[section] ?? []) {
      const r = await page.request.delete(`/api/v1/profile/${section}/${item.id}`, { headers: { ...headers, "If-Match": etag } });
      expect(r.ok()).toBeTruthy();
      etag = r.headers()["etag"]!;
    }
  const response = await page.request.put("/api/v1/profile", {
    headers: { ...headers, "If-Match": etag },
    data: { skills: [], links: { linkedin: "", github: "", portfolio: "", website: "" } },
  });
  expect(response.ok()).toBeTruthy();
}

const skills = (page: Page) => page.getByRole("list", { name: "Your skills" }).getByRole("listitem");
const saveButton = (page: Page) => page.getByRole("button", { name: "Save profile" });

const editButton = (page: Page) => page.getByRole("button", { name: "Edit profile" });
const editForm = (page: Page) => page.getByRole("tablist", { name: "Parts of your profile" });
/** Opens one part of the form. Suggestions is a switch inside the Skills tab (Sprint 02: seven tabs, Suggestions beside Your skills). */
/** The file box of the one "Fill from a resume" card. With a saved base resume it sits behind "or upload another resume" (Sprint 03, cut 5). */
async function resumeFile(page: Page) {
  const another = page.getByTestId("upload-another");
  if (await another.isVisible()) await another.click();
  return page.getByLabel("Resume file");
}
const go = async (page: Page, part: "Resume" | "About you" | "Target role" | "Suggestions" | "Skills") => {
  const tabName = part === "Suggestions" ? "Skills" : part;
  await page.getByRole("tablist", { name: "Parts of your profile" }).getByRole("tab", { name: tabName === "Skills" ? /^Skills/ : tabName, exact: tabName !== "Skills" }).click();
  const sw = page.getByRole("group", { name: "Your skills or suggestions" });
  if ((part === "Suggestions" || part === "Skills") && (await sw.count()) > 0) await sw.getByRole("button", { name: part === "Skills" ? "Your skills" : "Suggestions" }).click();
};
const viewSkills = (page: Page, group: string) => page.getByRole("list", { name: group }).getByRole("listitem");

/** Opens the profile in its form, on one of its parts (Skills unless said). A saved profile opens as read-only labels first, so this chooses Edit. */
async function open(page: Page, part: Parameters<typeof go>[1] = "Skills") {
  await page.goto(PATH.profile);
  // Sprint 02: the tab strip is on the labels view too, so the Edit button (not the strip) tells the two apart.
  await expect(editForm(page)).toBeVisible();
  if (await editButton(page).isVisible()) await editButton(page).click();
  await expect(editButton(page)).toBeHidden();
  await go(page, part);
}

/** After a successful save the profile is shown as labels. */
async function expectSavedView(page: Page) {
  await expect(page.getByText("Profile saved.", { exact: true }).first()).toBeVisible();
  await expect(editButton(page)).toBeFocused();
  await expect(saveButton(page)).toBeHidden();
}

async function save(page: Page) {
  const response = page.waitForResponse((r) => r.url().endsWith("/api/v1/profile") && r.request().method() === "PUT");
  await saveButton(page).click();
  await response;
}

test.describe("Profile", () => {
  test.beforeEach(async ({ page }) => {
    await resetProfile(page);
  });

  test("is reachable from the bar along the top and starts empty", async ({ page }) => {
    await page.goto(PATH.resumes);
    // Navigation is a bar across the top on a wide window, with the person's own menu (Me) as an icon at its right-hand end.
    // (Changed on purpose, Sprint 04: the Settings icon is gone; the theme is under Me, Appearance.)
    const nav = bar(page);
    const box = (await nav.boundingBox())!;
    expect(box.y).toBeLessThan(20);
    expect(box.width).toBeGreaterThan(box.height * 5);
    const [account, prepare] = await Promise.all([
      page.getByRole("button", { name: "Your account" }).boundingBox(),
      barLink(page, "prepare").boundingBox(),
    ]);
    expect(account!.x).toBeGreaterThan(prepare!.x + 300); // set apart, at the right
    expect(account!.width).toBeLessThan(50); // an icon, not a word
    await expect(page.getByRole("button", { name: "Settings" })).toHaveCount(0);
    // The profile is reached from the person's own menu.
    await page.getByRole("button", { name: "Your account" }).click();
    await page.getByRole("banner").getByRole("link", { name: "Profile", exact: true }).click();
    await expect(page).toHaveURL(AT.profile);
    // A new profile is in parts, and starts on the resume, which can fill in the rest.
    await expect(editForm(page).getByRole("tab")).toHaveText(["About you", "Target role", "Experience", "Projects", "Education & certifications", /^Skills\s*0$/, "Resume"]);
    await expect(page.getByRole("tab", { name: "Resume" })).toHaveAttribute("aria-selected", "true");
    // One card, "Fill from a resume": the saved resume first, the upload behind a link (Sprint 03, cut 5).
    await expect(page.getByRole("heading", { name: "Fill from a resume" })).toBeVisible();
    await expect(page.getByTestId("upload-another")).toBeVisible();
    await page.getByRole("tab", { name: "Resume" }).focus();
    await page.keyboard.press("Home");
    await expect(page.getByRole("tab", { name: "About you" })).toBeFocused();
    await go(page, "Skills");
    await expect(page.getByRole("heading", { name: "No skills yet" })).toBeVisible();
    await expect(page.getByText("0 skills · 0 of 10 top strengths marked")).toBeVisible();
    await expect(saveButton(page)).toBeDisabled();
    await expectNoA11yViolations(page);
  });

  test("role search suggests skills, which can be selected, rated, saved and reloaded", async ({ page }) => {
    await open(page, "Target role");

    // A title with a level word still finds the role, and the list is a dropdown under the field.
    const title = page.getByRole("combobox", { name: "Job title" });
    await title.fill("senior software engineer");
    const matches = page.getByRole("listbox", { name: "Matching roles" });
    await expect(title).toHaveAttribute("aria-expanded", "true");
    await matches.getByRole("option", { name: "Senior Software Engineer in Software Developers" }).click();
    await expect(title).toHaveValue("Senior Software Engineer");
    await expect(title).toHaveAttribute("aria-expanded", "false");
    await expect(matches).toBeHidden();
    await expect(page.getByLabel("Seniority")).toHaveValue("senior");
    await expect(page.getByText("Suggestions are for Software Developers.")).toBeVisible();
    // The suggestions are a tab of their own.
    await page.getByRole("button", { name: "See the suggested skills" }).click();
    await expect(page.getByRole("heading", { name: "Suggested skills" })).toBeFocused();

    // Choosing a suggestion moves it up into "Selected", ahead of everything still on offer.
    const tech = page.getByRole("group", { name: "Tools and technologies" });
    const selected = page.getByRole("group", { name: /^Selected \(\d+\)$/ });
    await expect(selected).toBeHidden();
    await tech.getByRole("button", { name: "Python in demand", exact: true }).click();
    await expect(selected.getByRole("button", { name: "Python", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(tech.getByRole("button", { name: "Python in demand", exact: true })).toBeHidden();
    await tech.getByRole("button", { name: "Git in demand", exact: true }).click();
    await page.getByRole("group", { name: "Professional skills" }).getByRole("button", { name: /Critical Thinking/ }).click();
    await expect(page.getByRole("tab", { name: /^Skills/ })).toHaveText(/3$/);

    await expect(page.getByRole("group", { name: "Selected (3)" }).getByRole("button")).toHaveText([/Python/, /Git/, /Critical Thinking/]);

    // Selecting it again takes it out, and it is back on offer below.
    await selected.getByRole("button", { name: "Git", exact: true }).click();
    await expect(page.getByRole("tab", { name: /^Skills/ })).toHaveText(/2$/);
    await expect(tech.getByRole("button", { name: "Git in demand", exact: true })).toBeVisible();

    // One part at a time: on this tab, only the suggestions.
    // (The Me index beside the page has its own two group headings; the page itself is what is counted.)
    expect(await page.locator(".me-content").getByRole("heading", { level: 2 }).allTextContents()).toEqual(["Suggested skills"]);

    // Only the first suggestions are shown until expanded.
    const before = await tech.getByRole("button", { pressed: false }).count();
    await tech.getByRole("button", { name: /Show all \d+/ }).click();
    expect(await tech.getByRole("button", { pressed: false }).count()).toBeGreaterThan(before);

    await go(page, "Skills");
    await page.getByLabel("Level for Python").selectOption("expert");
    await page.getByLabel("Years of experience with Python").fill("8");
    await page.getByLabel("Python is a top strength").check();
    await expect(page.getByText("2 skills · 1 of 10 top strengths marked")).toBeVisible();
    await expect(page.getByText("Unsaved changes")).toBeVisible();
    await expectNoA11yViolations(page);

    await save(page);

    // Saved: shown as labels, top strength first, with no text boxes.
    await expectSavedView(page);
    await expect(page.getByRole("textbox")).toHaveCount(0);
    await go(page, "Target role");
    await expect(page.getByText("Senior Software Engineer", { exact: true })).toBeVisible();
    await go(page, "Skills");
    // One row in full: the level, the typed years, and (new in Sprint 02) that it is not yet tied to a job or project.
    await expect(viewSkills(page, "Top strengths")).toHaveText(["PythonExpert · 8 yrs8 yrs as you enteredNot yet tied to a job or project. Add where used"]);
    await go(page, "Skills");
    await expect(viewSkills(page, "Professional skills")).toHaveText([/^Critical\ ThinkingIntermediate/]);
    await expectNoA11yViolations(page);

    // Still labels after a reload; Edit profile brings the form back with everything in place.
    await page.reload();
    await go(page, "Skills");
    await expect(viewSkills(page, "Top strengths")).toHaveCount(1);
    await editButton(page).click();
    await expect(page.getByRole("heading", { name: "Edit profile", level: 1 })).toBeFocused();
    await go(page, "Target role");
    await expect(page.getByLabel("Job title")).toHaveValue("Senior Software Engineer");
    await expect(page.getByLabel("Seniority")).toHaveValue("senior");
    await go(page, "Skills");
    await expect(skills(page)).toHaveCount(2);
    await expect(page.getByLabel("Level for Python")).toHaveValue("expert");
    await expect(page.getByLabel("Years of experience with Python")).toHaveValue("8");
    await expect(page.getByLabel("Python is a top strength")).toBeChecked();
    await go(page, "Suggestions");
    await expect(page.getByRole("group", { name: "Selected (2)" }).getByRole("button", { name: "Python", exact: true })).toBeVisible();
    await expect(page.getByRole("group", { name: "Tools and technologies" }).getByRole("button", { name: /^Python/ })).toHaveCount(0);

    await go(page, "Target role");
    await page.getByRole("button", { name: "Clear role" }).click();
    await go(page, "Suggestions");
    await expect(page.getByRole("group", { name: "Tools and technologies" })).toBeHidden();
    await expect(page.getByRole("group", { name: "Selected (2)" })).toBeVisible();
    await go(page, "Skills");
    await expect(skills(page)).toHaveCount(2);
  });

  test("the role dropdown works from the keyboard and closes without choosing", async ({ page }) => {
    await open(page, "Target role");
    const title = page.getByRole("combobox", { name: "Job title" });
    const options = page.getByRole("listbox", { name: "Matching roles" }).getByRole("option");

    await title.fill("registered nurse");
    await expect(options.first()).toBeVisible();
    await expect(title).not.toHaveAttribute("aria-activedescendant", /.+/);

    await title.press("ArrowDown");
    await expect(options.nth(0)).toHaveAttribute("aria-selected", "true");
    await title.press("ArrowDown");
    await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");
    await title.press("ArrowUp");
    await expect(options.nth(0)).toHaveAttribute("aria-selected", "true");
    await expect(title).toHaveAttribute("aria-activedescendant", "role-option-0");

    // Escape closes the list and keeps what was typed; nothing is chosen.
    await title.press("Escape");
    await expect(options.first()).toBeHidden();
    await expect(title).toHaveValue("registered nurse");
    await expect(page.getByText(/^Suggestions are for /)).toBeHidden();

    // Arrow down reopens it; Enter chooses the highlighted role and focus stays in the field.
    await title.press("ArrowDown");
    await expect(options.first()).toBeVisible();
    await title.press("ArrowDown");
    const chosen = (await options.nth(0).locator("strong").textContent())!;
    await title.press("Enter");
    await expect(title).toHaveValue(chosen);
    await expect(title).toBeFocused();
    await expect(page.getByText(/^Suggestions are for /)).toBeVisible();

    // A title with no match says so and can still be kept.
    await title.fill("zzqq wizard of nothing");
    await expect(page.getByText("No matching role. You can keep your own title and add skills by hand on the Skills tab.")).toBeVisible();
    await title.blur();
    await expect(page.locator(".combo-popup")).toBeHidden();
    await expect(title).toHaveValue("zzqq wizard of nothing");
  });

  test("skills can be added by hand, renamed and removed, with duplicates refused", async ({ page }) => {
    await open(page);
    const add = page.getByLabel("Add a skill");

    await add.fill("  Domain   driven design ");
    await add.press("Enter");
    await expect(page.getByLabel("Name of Domain driven design")).toHaveValue("Domain driven design");
    await expect(add).toHaveValue("");
    await expect(add).toBeFocused();

    await add.fill("domain driven DESIGN");
    await page.getByRole("button", { name: "Add skill" }).click();
    await expect(page.getByText("“domain driven DESIGN” is already in your skills.")).toBeVisible();
    await expect(add).toHaveAttribute("aria-invalid", "true");
    await expect(skills(page)).toHaveCount(1);

    await add.fill("Stakeholder management");
    await page.getByLabel("Type").selectOption("professional");
    await add.press("Enter");
    await expect(skills(page)).toHaveCount(2);
    await expect(skills(page).nth(1)).toContainText("Professional skills");

    await page.getByLabel("Name of Domain driven design").fill("DDD");
    await page.getByRole("button", { name: "Remove Stakeholder management" }).click();
    await expect(skills(page)).toHaveCount(1);

    await save(page);
    await expectSavedView(page);
    await page.reload();
    await go(page, "Skills");
    await expect(viewSkills(page, "Tools and technologies")).toHaveText([/^DDDIntermediate/]);
  });

  test("selecting a skill suggests the ones that go with it", async ({ page }) => {
    await open(page);
    const add = page.getByLabel("Add a skill");
    const goesWith = page.getByRole("group", { name: "Goes with your skills" });
    await go(page, "Suggestions");
    await expect(goesWith).toBeHidden();
    await expect(page.getByText(/and the skills that usually go with it are suggested here/)).toBeVisible();

    await go(page, "Skills");
    await add.fill("ASP.NET");
    await add.press("Enter");
    await go(page, "Suggestions");
    const ef = goesWith.getByRole("button", { name: "Entity Framework with ASP.NET" });
    await expect(ef).toBeVisible();
    await expect(goesWith.getByRole("button", { name: "C# with ASP.NET" })).toBeVisible();
    await expectNoA11yViolations(page);

    // Within the suggestions, what is already selected comes first, then what goes with it.
    const groups = await page.getByRole("region", { name: "Suggested skills" }).getByRole("group").evaluateAll((els) =>
      els.map((el) => el.querySelector("legend")?.textContent),
    );
    expect(groups).toEqual(["Selected (1)", "Goes with your skills"]);

    await ef.click();
    await expect(ef).toBeHidden();
    // What was added brings its own companions, and names what they go with.
    await expect(goesWith.getByRole("button", { name: /^LINQ with / })).toBeVisible();
    await go(page, "Skills");
    await expect(page.getByLabel("Name of Entity Framework", { exact: true })).toBeVisible();

    // Removing every skill removes the suggestions.
    await page.getByRole("button", { name: "Remove Entity Framework" }).click();
    await page.getByRole("button", { name: "Remove ASP.NET" }).click();
    await go(page, "Suggestions");
    await expect(goesWith).toBeHidden();
  });

  test("editing a saved profile can be cancelled, with a confirmation when there are changes", async ({ page }) => {
    const current = await page.request.get("/api/v1/profile");
    await page.request.put("/api/v1/profile", {
      headers: { ...headers, "If-Match": current.headers()["etag"]! },
      data: { targetRole: "Data Engineer", skills: [{ name: "Spark" }] },
    });
    await page.goto(PATH.profile);
    await go(page, "Skills");
    await expect(viewSkills(page, "Tools and technologies")).toHaveText([/^SparkIntermediate/]);

    // No changes: Cancel goes straight back.
    await editButton(page).click();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(editButton(page)).toBeFocused();

    // With changes: asks first, and "keep editing" keeps them.
    await editButton(page).click();
    await go(page, "Skills");
    await page.getByLabel("Name of Spark").fill("Apache Spark");
    await page.getByRole("button", { name: "Cancel" }).click();
    const dialog = page.getByRole("dialog", { name: "Discard changes?" });
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByLabel("Name of Apache Spark")).toHaveValue("Apache Spark");

    await page.getByRole("button", { name: "Cancel" }).click();
    await dialog.getByRole("button", { name: "Discard changes" }).click();
    await go(page, "Skills");
    await expect(viewSkills(page, "Tools and technologies")).toHaveText([/^SparkIntermediate/]);
    await page.reload();
    await go(page, "Skills");
    await expect(viewSkills(page, "Tools and technologies")).toHaveText([/^SparkIntermediate/]);
  });

  test("top strengths lead the list when a saved profile is edited", async ({ page }) => {
    await open(page);
    const add = page.getByLabel("Add a skill");
    for (const name of ["Alpha", "Bravo", "Charlie"]) {
      await add.fill(name);
      await add.press("Enter");
    }
    const names = () => skills(page).getByRole("textbox", { name: /^Name of / }).evaluateAll((els) => els.map((el) => (el as HTMLInputElement).value));

    // Ticking the box does not move the row while editing.
    await page.getByLabel("Charlie is a top strength").check();
    expect(await names()).toEqual(["Alpha", "Bravo", "Charlie"]);

    await save(page);
    await expectSavedView(page);
    await editButton(page).click();
    expect(await names()).toEqual(["Charlie", "Alpha", "Bravo"]);
    await go(page, "Suggestions");
    await expect(page.getByRole("group", { name: "Selected (3)" }).getByRole("button")).toHaveText([/Charlie/, /Alpha/, /Bravo/]);

    // Still first after a reload.
    await page.reload();
    await editButton(page).click();
    await go(page, "Skills");
    expect(await names()).toEqual(["Charlie", "Alpha", "Bravo"]);
  });

  test("invalid rows block saving and are marked in place", async ({ page }) => {
    await open(page);
    let puts = 0;
    page.on("request", (r) => {
      if (r.method() === "PUT" && r.url().endsWith("/api/v1/profile")) puts++;
    });
    const add = page.getByLabel("Add a skill");
    await add.fill("Go");
    await add.press("Enter");
    await add.fill("Rust");
    await add.press("Enter");

    await page.getByLabel("Years of experience with Go", { exact: true }).fill("abc");
    await page.getByLabel("Name of Rust").fill("go");
    await saveButton(page).click();

    // (Sprint 05, story 7: the notice lists each problem as a link and takes focus; the link leads to the box.)
    const notice = page.getByTestId("profile-form-errors");
    await expect(notice).toContainText("Your profile is not saved yet. 2 things to fix:");
    await expect(notice.getByRole("listitem")).toHaveText(["Years with Go: Enter whole years from 0 to 60.", "Skill go: “go” is listed more than once."]);
    await expect(page.locator("#main").getByText("Enter whole years from 0 to 60.").first()).toBeVisible();
    await expect(notice).toBeFocused();
    await notice.getByRole("link", { name: "Years with Go" }).click();
    await expect(page.getByLabel("Years of experience with Go", { exact: true })).toBeFocused();
    expect(puts).toBe(0);
    await expectNoA11yViolations(page);

    await page.getByLabel("Years of experience with Go", { exact: true }).fill("4");
    await page.getByLabel("Name of go", { exact: true }).fill("Rust");
    await save(page);
    await expectSavedView(page);
    await expect(page.getByText(/Not saved/)).toBeHidden();
    expect(puts).toBe(1);
  });

  test("no more than ten top strengths can be marked", async ({ page }) => {
    const current = await page.request.get("/api/v1/profile");
    await page.request.put("/api/v1/profile", {
      headers: { ...headers, "If-Match": current.headers()["etag"]! },
      data: { skills: Array.from({ length: 11 }, (_, i) => ({ name: `Skill ${i + 1}`, topStrength: i < 10 })) },
    });
    await open(page);

    await expect(page.getByText("11 skills · 10 of 10 top strengths marked")).toBeVisible();
    await expect(page.getByLabel("Skill 11 is a top strength")).toBeDisabled();
    await page.getByLabel("Skill 1 is a top strength", { exact: true }).uncheck();
    await expect(page.getByLabel("Skill 11 is a top strength")).toBeEnabled();
  });

  test("a change made elsewhere is not overwritten", async ({ page }) => {
    await open(page);
    await page.getByLabel("Add a skill").fill("Mine");
    await page.getByLabel("Add a skill").press("Enter");

    // Another tab saves first.
    const current = await page.request.get("/api/v1/profile");
    await page.request.put("/api/v1/profile", {
      headers: { ...headers, "If-Match": current.headers()["etag"]! },
      data: { skills: [{ name: "Theirs" }] },
    });

    await save(page);
    await expect(page.getByText("Your profile was changed elsewhere.", { exact: true })).toBeVisible();
    await expect(saveButton(page)).toBeDisabled();

    await page.getByRole("button", { name: "Reload profile" }).click();
    await go(page, "Skills");
    await expect(viewSkills(page, "Tools and technologies")).toHaveText([/^TheirsIntermediate/]);
  });

  test("a failed save keeps the edits and says so", async ({ page }) => {
    await open(page);
    await page.getByLabel("Add a skill").fill("Kept");
    await page.getByLabel("Add a skill").press("Enter");

    await page.route("**/api/v1/profile", (route) => (route.request().method() === "PUT" ? route.abort() : route.continue()));
    await saveButton(page).click();
    await expect(page.getByRole("alert").filter({ hasText: "Not saved. Could not reach the server." })).toBeVisible();
    await expect(page.getByText("Unsaved changes")).toBeVisible();
    await expect(page.getByLabel("Name of Kept")).toBeVisible();

    await page.unroute("**/api/v1/profile");
    await save(page);
    await expectSavedView(page);
    await expect(page.getByText(/Not saved/)).toBeHidden();
  });

  test("details for recruiters are kept on the profile and saved on their own", async ({ page }) => {
    // Other tests may have left answers behind: start from none.
    await page.request.put("/api/v1/reply-details", { headers, data: { workAuthorization: null, availability: null, location: null } });
    await open(page);
    await page.getByLabel("Add a skill").fill("Kept");
    await page.getByLabel("Add a skill").press("Enter");
    await save(page);
    await expectSavedView(page);
    await go(page, "About you"); // the recruiter details sit with About you

    const card = page.getByRole("region", { name: "Details for recruiters" });
    await expect(card.getByText("Your work authorization is stated in every reply")).toBeVisible();
    // Labels first, like the rest of a saved profile; the boxes come with Edit details.
    await expect(card.getByRole("textbox")).toHaveCount(0);
    await expect(card.getByText("Not set")).toHaveCount(3);
    await card.getByRole("button", { name: "Edit details" }).click();
    await expect(card.getByLabel(/Work authorization/)).toBeFocused();
    const saveDetails = card.getByRole("button", { name: "Save details" });
    await expect(saveDetails).toBeDisabled(); // nothing to save yet
    await card.getByLabel(/Work authorization/).fill("US citizen");
    await card.getByLabel(/Availability or notice/).fill("Two weeks' notice");
    await saveDetails.click();
    await expect(card.getByRole("status")).toHaveText("Details for recruiters saved.");
    await expect(card.getByRole("button", { name: "Edit details" })).toBeFocused();
    await expect(card).toContainText("US citizen");
    await expectNoA11yViolations(page);

    try {
      await page.reload();
      const again = page.getByRole("region", { name: "Details for recruiters" });
      await expect(again).toContainText("US citizen");
      await expect(again).toContainText("Two weeks' notice");
      // The same answers the Reply tab of a job uses.
      expect(await (await page.request.get("/api/v1/reply-details")).json()).toMatchObject({ workAuthorization: "US citizen" });
    } finally {
      await page.request.put("/api/v1/reply-details", { headers, data: { workAuthorization: null, availability: null, location: null } });
    }
  });

  test("a skill that Learn teaches is a link to its lesson or course; the others are plain", async ({ page }) => {
    await open(page);
    for (const name of ["JavaScript", "Load Balancing", "Underwater Basket Weaving"]) {
      await page.getByLabel("Add a skill").fill(name);
      await page.getByLabel("Add a skill").press("Enter");
    }
    await save(page);
    await expectSavedView(page);

    const skillsCard = page.getByRole("region", { name: "Skills" });
    await expect(skillsCard.getByText("A skill marked “Learn →” opens its lesson or course.")).toBeVisible();
    // Nothing is written for this one yet, so it is not a link.
    await expect(skillsCard.getByRole("link", { name: /Underwater Basket Weaving/ })).toHaveCount(0);
    await expect(skillsCard.getByText("Underwater Basket Weaving")).toBeVisible();
    await expect(skillsCard.getByRole("link", { name: "JavaScript (Course: JavaScript)" })).toHaveAttribute("href", PATH.learnAt("javascript"));
    await expectNoA11yViolations(page);

    // A skill with its own lesson goes straight to that lesson.
    await skillsCard.getByRole("link", { name: "Load Balancing (Lesson: Load balancing)" }).click();
    await expect(page).toHaveURL(/\/prepare\/learn\/system-design\/load-balancing$/);
    await expect(page.getByRole("heading", { level: 1, name: "Load balancing" })).toBeVisible();
  });

  test("load failure offers a retry", async ({ page }) => {
    let fail = true;
    await page.route("**/api/v1/profile", (route) => (fail ? route.abort() : route.continue()));
    await page.goto(PATH.profile);
    await expect(page.getByText("Your profile could not be loaded.")).toBeVisible();
    fail = false;
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(editForm(page)).toBeVisible();
  });

  test("dark mode and narrow screens pass accessibility checks with skills present", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("careerstudio:theme", JSON.stringify({ mode: "dark", theme: "ocean" })));
    await open(page, "Target role");
    await page.getByLabel("Job title").fill("registered nurse");
    await expect(page.getByRole("listbox", { name: "Matching roles" }).getByRole("option").first()).toBeVisible();
    await expectNoA11yViolations(page); // with the dropdown open
    await page.getByRole("listbox", { name: "Matching roles" }).getByRole("option").first().click();
    await go(page, "Suggestions");
    await page.getByRole("group", { name: "Tools and technologies" }).getByRole("button").first().click();
    await go(page, "Skills");
    await page.getByRole("list", { name: "Your skills" }).getByRole("checkbox").first().check();
    await expectNoA11yViolations(page);

    await page.setViewportSize({ width: 390, height: 800 });
    await expectNoA11yViolations(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();

    // The read-only view, too.
    await save(page);
    await expectSavedView(page);
    await expectNoA11yViolations(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  });

  test.describe("resume upload", () => {
    const file = (name = "avery-resume.docx", lines = SAMPLE_RESUME, embeddedHtml?: string) => ({
      name,
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      buffer: docx(lines, embeddedHtml),
    });
    // What a hostile "resume template" would carry: markup of its own, with a script.
    const HOSTILE_HTML = "<html><body><p>embedded-marker</p><script>parent.hostileRan = true; window.hostileRan = true;</script></body></html>";
    const review = (page: Page) => page.getByRole("group", { name: /^Found in / });

    test("reads a resume, lets me choose what to keep, and fills the form without saving", async ({ page }) => {
      await open(page, "Resume");
      let saves = 0;
      page.on("request", (r) => {
        if (r.method() === "PUT" && r.url().endsWith("/api/v1/profile")) saves++;
      });

      const input = await resumeFile(page); // the upload sits behind "or upload another resume" while a base resume exists
      await expect(page.getByText(/not sent anywhere or stored/)).toBeVisible(); // no AI key in tests
      await input.setInputFiles(file(undefined, undefined, HOSTILE_HTML));
      await page.getByRole("button", { name: "Read resume" }).click();

      await expect(review(page).getByRole("heading", { name: "Found in avery-resume.docx" })).toBeFocused();
      await expect(review(page).getByText("Read with basic reading", { exact: false })).toBeVisible();
      // The chosen file can be looked at here, before anything is added or saved.
      await review(page).getByRole("button", { name: "Preview this file" }).click();
      const chosen = page.getByRole("dialog", { name: "Preview of avery-resume.docx" });
      await expect(chosen.getByText("Technical Skills")).toBeVisible();
      // This file carries HTML with a script inside it. The words of the document are shown; that HTML is not, in
      // a frame or anywhere else, and its script has not run.
      await expect(chosen.locator("iframe, object, embed, script")).toHaveCount(0);
      await expect(chosen.getByText("embedded-marker")).toHaveCount(0);
      expect(await page.evaluate(() => (window as unknown as { hostileRan?: boolean }).hostileRan ?? false)).toBe(false);
      await page.keyboard.press("Escape");
      await expect(chosen).toBeHidden();
      await expect(review(page).getByRole("button", { name: "Preview this file" })).toBeFocused();
      await expect(review(page).getByRole("checkbox", { name: "Name: Avery Example" })).toBeChecked();
      await expect(review(page).getByRole("checkbox", { name: "Current position: Senior Software Engineer" })).toBeChecked();
      await expect(review(page).getByRole("checkbox", { name: "Current company: Contoso Bank" })).toBeChecked();
      for (const skill of ["C#", "TypeScript", "ASP.NET Core", "Entity Framework Core", "Docker"])
        await expect(review(page).getByRole("checkbox", { name: skill, exact: true })).toBeChecked();
      await expectNoA11yViolations(page);

      // Nothing has touched the form yet.
      await expect(editForm(page).getByRole("tab", { name: /^Skills/ })).toHaveText(/^Skills\s*0$/);

      // Leave out one detail and one skill.
      await review(page).getByRole("checkbox", { name: "Current company: Contoso Bank" }).uncheck();
      await review(page).getByRole("checkbox", { name: "Docker", exact: true }).uncheck();
      await review(page).getByRole("button", { name: "Add to profile" }).click();

      await expect(review(page)).toBeHidden();
      await expect(page.getByText(/Added 2 details and \d+ skills to your profile\./)).toBeVisible();
      await go(page, "About you");
      await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Avery Example");
      await expect(page.getByLabel("Current position")).toHaveValue("Senior Software Engineer");
      await expect(page.getByLabel("Current company")).toHaveValue("");
      await go(page, "Skills");
      await expect(page.getByLabel("Name of ASP.NET Core", { exact: true })).toBeVisible();
      await expect(page.getByLabel("Name of Docker", { exact: true })).toHaveCount(0);
      await expect(page.getByText("Unsaved changes")).toBeVisible();
      expect(saves).toBe(0);

      // Saving is still my decision; afterwards the details show as labels.
      await go(page, "About you");
      await page.getByLabel("Current company").fill("Contoso Bank");
      await save(page);
      await expectSavedView(page);
      const about = page.getByRole("region", { name: "About you" });
      await expect(about).toContainText("Avery Example");
      await expect(about).toContainText("Senior Software Engineer");
      await expect(about).toContainText("Contoso Bank");
      await expectNoA11yViolations(page);
    });

    test("the work history can be saved as the base resume, which is then shown read-only", async ({ page }) => {
      // The AI reader is what returns work history; tests have no key, so its answer is supplied here.
      const entry = (id: string, fields: Record<string, string>, bullets: string[]) => ({
        id,
        fields,
        bullets: bullets.map((text, i) => ({ id: `${id}_b${i}`, text })),
      });
      const resume = {
        schemaVersion: 1,
        contact: { fullName: "Avery Example", email: "avery@example.com", phone: "", location: "Springfield, IL", linkedin: "", portfolio: "" },
        sections: [
          { id: "sec_sum", type: "summary", title: "Summary", visible: true, entries: [entry("ent_sum", { text: "Backend engineer with ten years in financial services." }, [])] },
          { id: "sec_sk", type: "skills", title: "Skills", visible: true, entries: [entry("ent_sk", { name: "Languages" }, ["C#", "TypeScript"])] },
          {
            id: "sec_exp",
            type: "experience",
            title: "Experience",
            visible: true,
            entries: [
              entry("ent_1", { employer: "Northwind Consulting", client: "Contoso Bank", title: "Lead Backend Engineer", start: "2022-03", current: "true" }, [
                "Rebuilt the payments ledger as event-driven services.",
                "Mentored five engineers.",
              ]),
              entry("ent_2", { employer: "Fabrikam Inc", title: "Software Developer", start: "2016-06", end: "2022-02" }, ["Maintained order systems."]),
            ],
          },
          { id: "sec_edu", type: "education", title: "Education", visible: true, entries: [entry("ent_e", { institution: "State University", degree: "BSc", field: "Computer Science" }, [])] },
        ],
      };
      await page.route("**/api/v1/profile/import/resume", (route) =>
        route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            fullName: "Avery Example",
            currentTitle: "Lead Backend Engineer",
            currentClient: "Contoso Bank",
            skills: [{ name: "C#", kind: "technology" }],
            method: "ai",
            warnings: ["1 date did not include a month and was left blank. Months are never guessed."],
            resume,
          }),
        }),
      );
      await open(page, "Resume");
      await (await resumeFile(page)).setInputFiles(file());
      await page.getByRole("button", { name: "Read resume" }).click();

      await expect(review(page).getByText("Read with AI.", { exact: false })).toBeVisible();
      await expect(review(page).getByText("1 date did not include a month", { exact: false })).toBeVisible();
      const base = review(page).getByRole("checkbox", { name: /Save this resume as my base resume \(2 positions, 3 bullet points\)/ });
      await expect(base).toBeChecked();
      await expectNoA11yViolations(page);

      const saved = page.waitForResponse((r) => r.url().endsWith("/api/v1/profile/base-resume") && r.status() === 200);
      await review(page).getByRole("button", { name: "Add to profile" }).click();
      await saved;
      await expect(page.getByText("Your base resume is saved.", { exact: false })).toBeVisible();

      // Saving the base resume changed the profile on the server; the form must still save cleanly afterwards.
      await save(page);
      await expectSavedView(page);
      const baseCard = page.getByRole("region", { name: "Base resume" });
      await baseCard.getByRole("link", { name: "Base resume" }).click();

      await expect(page).toHaveURL(AT.anyResume());
      await expect(page.getByRole("heading", { name: "Base resume", level: 1 })).toBeVisible();
      await expect(page.getByText("2 positions, 3 bullet points · Updated today")).toBeVisible();
      await expect(page.getByRole("region", { name: "Download" }).getByRole("radio", { name: /Word/ })).toBeChecked();
      const sheet = page.getByRole("article", { name: "Resume content" });
      await expect(sheet.getByText("avery@example.com · Springfield, IL")).toBeVisible();
      await expect(sheet.getByRole("heading", { name: "Lead Backend Engineer · Northwind Consulting" })).toBeVisible();
      await expect(sheet.getByText("Client: Contoso Bank · Mar 2022 – Present")).toBeVisible();
      await expect(sheet.getByText("Jun 2016 – Feb 2022")).toBeVisible();
      await expect(sheet.getByRole("listitem")).toHaveText(["Rebuilt the payments ledger as event-driven services.", "Mentored five engineers.", "Maintained order systems."]);
      await expect(sheet.getByText("C#, TypeScript")).toBeVisible();
      await expect(sheet.getByRole("heading", { name: "BSc, Computer Science · State University" })).toBeVisible();
      await expectNoA11yViolations(page);
    });

    test("without the AI reader there is no base resume to save, and the page says why", async ({ page }) => {
      await open(page, "Resume");
      await (await resumeFile(page)).setInputFiles(file());
      await page.getByRole("button", { name: "Read resume" }).click();
      await expect(review(page).getByText("Basic reading cannot read your work history, so there is no base resume to save.", { exact: false })).toBeVisible();
      await expect(review(page).getByRole("checkbox", { name: /base resume/ })).toHaveCount(0);

      await page.goto(PATH.resumeEdit("00000000-0000-7000-8000-0000000000ff"));
      await expect(page.getByRole("heading", { name: "Resume not found" })).toBeVisible();
    });

    test("shows what would be replaced, what is already there, and can be discarded", async ({ page }) => {
      const current = await page.request.get("/api/v1/profile");
      await page.request.put("/api/v1/profile", {
        headers: { ...headers, "If-Match": current.headers()["etag"]! },
        data: { fullName: "Avery Example", currentTitle: "Developer", skills: [{ name: "React" }] },
      });
      await open(page, "Resume");
      await (await resumeFile(page)).setInputFiles(file());
      await page.getByRole("button", { name: "Read resume" }).click();

      await expect(review(page).getByText("Name: Avery Example (already in your profile)")).toBeVisible();
      await expect(review(page).getByRole("checkbox", { name: /Current position: Senior Software Engineer \(replaces “Developer”\)/ })).toBeChecked();
      await expect(review(page).getByText(/Already in your profile: React\./)).toBeVisible();
      await expect(review(page).getByRole("checkbox", { name: "React", exact: true })).toHaveCount(0);

      await review(page).getByRole("button", { name: "Select none" }).click();
      await review(page).getByRole("checkbox", { name: /Current position/ }).uncheck();
      await review(page).getByRole("checkbox", { name: /Current company/ }).uncheck();
      await expect(review(page).getByRole("button", { name: "Add to profile" })).toBeDisabled();

      await review(page).getByRole("button", { name: "Discard" }).click();
      await expect(review(page)).toBeHidden();
      await expect(page.getByLabel("Current position")).toHaveValue("Developer");
      await expect(page.getByText("No unsaved changes")).toBeVisible();
    });

    test("refuses the wrong kind of file before uploading and explains unreadable ones", async ({ page }) => {
      await open(page, "Resume");
      let uploads = 0;
      page.on("request", (r) => {
        if (r.url().endsWith("/api/v1/profile/import/resume")) uploads++;
      });
      const input = await resumeFile(page);
      const read = page.getByRole("button", { name: "Read resume" });

      await read.click();
      await expect(page.getByText("Choose your resume file first.")).toBeVisible();
      await expect(input).toBeFocused();

      await input.setInputFiles({ name: "resume.txt", mimeType: "text/plain", buffer: Buffer.from("Avery Example") });
      await read.click();
      await expect(page.getByText("Choose a Word document (.docx) or a PDF.")).toBeVisible();
      await expect(input).toHaveAttribute("aria-invalid", "true");
      expect(uploads).toBe(0);

      // Named like a PDF but not one: the server judges by content.
      await input.setInputFiles({ name: "resume.pdf", mimeType: "application/pdf", buffer: Buffer.from("Avery Example, engineer") });
      await read.click();
      await expect(page.getByRole("alert").filter({ hasText: "The resume could not be read." })).toContainText("Upload a Word document (.docx) or a PDF.");
      expect(uploads).toBe(1);

      await input.setInputFiles({ name: "broken.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7 not really") });
      await read.click();
      await expect(page.getByRole("alert").filter({ hasText: "The resume could not be read." })).toContainText("damaged or password-protected");

      // A good file still works afterwards.
      await input.setInputFiles(file());
      await read.click();
      await expect(review(page)).toBeVisible();
    });

    test("the review panel passes accessibility checks in dark mode and on a narrow screen", async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem("careerstudio:theme", JSON.stringify({ mode: "dark", theme: "sunset" })));
      await open(page, "Resume");
      await (await resumeFile(page)).setInputFiles(file("r.docx", ["Some unrelated text about gardening that names no skills whatsoever."]));
      await page.getByRole("button", { name: "Read resume" }).click();
      await expect(review(page).getByText("No skills were recognized. You can add them by hand.")).toBeVisible();
      await expect(review(page).getByText("Name: not found")).toBeVisible();
      await expectNoA11yViolations(page);

      await (await resumeFile(page)).setInputFiles(file());
      await page.getByRole("button", { name: "Read resume" }).click();
      await expect(review(page).getByRole("checkbox", { name: "Name: Avery Example" })).toBeVisible();
      await page.setViewportSize({ width: 390, height: 800 });
      await expectNoA11yViolations(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    });
  });

  test("a position is analysed against the saved profile end to end", async ({ page }) => {
    const current = await page.request.get("/api/v1/profile");
    await page.request.put("/api/v1/profile", {
      headers: { ...headers, "If-Match": current.headers()["etag"]! },
      data: { skills: [{ name: "Microsoft SQL Server", topStrength: true }, { name: "C#" }, { name: "Kubernetes" }] },
    });
    const created = await page.request.post("/api/v1/positions", {
      headers,
      data: {
        title: "Backend Engineer (end to end)",
        clientName: "Contoso Bank",
        description: "Senior Backend Engineer for a banking client.\nRequirements: C#, ASP.NET Core and SQL Server.\nNice to have: Kubernetes, Terraform.",
      },
    });
    const id = ((await created.json()) as { id: string }).id;
    try {
      await page.goto(PATH.job(id));
      await page.getByRole("button", { name: "Analyze against my profile" }).click();

      await expect(page.getByLabel("63 percent match")).toBeVisible();
      await expect(page.getByText(/Basic analysis \(named skills only\)/)).toBeVisible();
      await expect(page.getByRole("list", { name: "Requirements you have" }).getByRole("listitem")).toHaveText([/^C#Required/, /^SQL ServerRequired.*Covered by your skill: Microsoft SQL Server/, /^KubernetesNice to have/]);
      await expect(page.getByRole("list", { name: "Requirements you are missing" }).getByRole("listitem")).toHaveText([/^ASP\.NET CoreRequired/, /^TerraformNice to have/]);
      await expect(page.getByRole("list", { name: "Skills to lead with" }).getByRole("listitem").first()).toHaveText("Microsoft SQL Server");

      // The result is kept: it is there after a reload.
      await page.reload();
      await expect(page.getByLabel("63 percent match")).toBeVisible();

      // The app asks about the gaps. Saying yes to one saves it to the profile and the match is worked out again.
      await expect(page.getByText("Do you have any of these?")).toBeVisible();
      const save = page.getByRole("button", { name: "Save to my profile" });
      await expect(save).toBeDisabled();
      await page.getByRole("checkbox", { name: "I have this: ASP.NET Core" }).check();
      await expectNoA11yViolations(page);
      await page.getByRole("button", { name: "I have these 1: save to my profile" }).click();
      await expect(page.getByLabel("88 percent match")).toBeVisible();
      await expect(page.getByText("1 answer saved to your profile.")).toBeVisible();
      await expect(page.getByRole("list", { name: "Requirements you have" }).getByRole("listitem")).toHaveCount(4);
      await expect(page.getByRole("list", { name: "Requirements you are missing" }).getByRole("listitem")).toHaveText([/^TerraformNice to have/]);

      await page.getByRole("link", { name: `Back to ${BACK.jobs}` }).click();
      await expect(page.getByRole("listitem").filter({ hasText: "Backend Engineer (end to end)" })).toContainText("88% match");
      await page.goto(PATH.profile);
      await go(page, "Skills");
      await expect(page.getByText("ASP.NET Core", { exact: true }).first()).toBeVisible();
    } finally {
      await page.request.delete(`/api/v1/positions/${id}`, { headers });
    }
  });

  test("a resume is tailored end to end and the base resume stays as it was", async ({ page }) => {
    const entry = (id: string, fields: Record<string, string>, bullets: string[]) => ({ id, fields, bullets: bullets.map((text, i) => ({ id: `${id}_b${i}`, text })) });
    const content = {
      schemaVersion: 1,
      contact: { fullName: "Avery Example", email: "avery@example.com", phone: "", location: "", linkedin: "", portfolio: "" },
      sections: [
        { id: "sec_sk", type: "skills", title: "Skills", visible: true, entries: [entry("ent_sk", { name: "Technologies" }, ["Docker", "C#", "SQL Server", "Kubernetes"])] },
        { id: "sec_exp", type: "experience", title: "Experience", visible: true, entries: [entry("ent_1", { employer: "Northwind", title: "Lead Engineer" }, ["Rebuilt the payments ledger."])] },
      ],
    };
    const base = await page.request.post("/api/v1/profile/base-resume", { headers, data: { content } });
    const baseId = ((await base.json()) as { baseResume: { id: string } }).baseResume.id;
    const created = await page.request.post("/api/v1/positions", {
      headers,
      data: {
        title: "Platform Engineer (tailoring)",
        clientName: null,
        description: "We are looking for an engineer.\nRequirements: C#, SQL Server and Kubernetes in production.\nPlease apply with your resume.",
      },
    });
    const id = ((await created.json()) as { id: string }).id;
    try {
      await page.goto(PATH.job(id));
      await jobTab(page, "resume").click();
      const panel = page.getByRole("region", { name: "Tailored resume" });
      await panel.getByRole("button", { name: "Propose changes" }).click();

      const change = panel.getByRole("list", { name: "Wording changes for Skills · Technologies" }).getByRole("listitem");
      await expect(change).toHaveCount(1);
      await expect(change).toContainText("Reordered skills");
      await change.locator("summary").click();
      await expect(change).toContainText("NowDocker, C#, SQL Server, Kubernetes");
      await expect(change).toContainText("ProposedC#, SQL Server, Kubernetes, Docker");
      await expect(panel.getByText(/Basic tailoring \(skill order only\)/)).toBeVisible();

      // Creating it shows it first, beside the few things people change at this point. Nothing is downloaded yet.
      await panel.getByRole("button", { name: "Create and preview" }).click();
      const sheet = panel.getByRole("region", { name: "Preview of the tailored resume" });
      await expect(sheet.getByText("C#, SQL Server, Kubernetes, Docker")).toBeVisible();
      await expect(panel.getByText("This is the resume as it will be downloaded.")).toBeVisible();
      await expectNoA11yViolations(page);
      // A skill is added there, and the preview follows what is typed.
      const edit = panel.getByRole("region", { name: "Change something" });
      await edit.locator("summary").filter({ hasText: "Skills" }).click();
      await edit.getByLabel("Technologies").fill("C#, SQL Server, Kubernetes, Docker, Terraform");
      await expect(sheet.getByText("C#, SQL Server, Kubernetes, Docker, Terraform")).toBeVisible();
      await expect(panel.getByText("You have changes that are not saved yet. Downloading saves them first.")).toBeVisible();
      if (process.env.LOOK_SHOTS) await page.screenshot({ path: `${process.env.LOOK_SHOTS}/tailored-preview.png`, fullPage: true });
      await expectNoA11yViolations(page);
      // Downloading saves the change, then gives a real Word file.
      const word = page.waitForEvent("download");
      await panel.getByRole("button", { name: "Download Word" }).click();
      const wordFile = await word;
      await expect(panel.getByText("This is the resume as it will be downloaded.")).toBeVisible();
      expect(wordFile.suggestedFilename()).toBe("Platform Engineer tailoring.docx");
      const wordBytes = readFileSync(await wordFile.path());
      expect(wordBytes.subarray(0, 2).toString("latin1")).toBe("PK"); // a .docx is a zip archive
      expect(wordBytes.length).toBeGreaterThan(2_000);
      await expect(panel.getByRole("group", { name: "Keyword match" })).toContainText("Keyword match: 100% (3 of 3).");
      await panel.getByRole("link", { name: "Platform Engineer (tailoring)" }).click();

      // The same resume as a PDF, from its own page.
      const downloads = page.getByRole("region", { name: "Download" });
      await downloads.getByRole("radio", { name: /PDF/ }).check();
      const pdf = page.waitForEvent("download");
      await downloads.getByRole("button", { name: "Download PDF" }).click();
      const pdfFile = await pdf;
      expect(pdfFile.suggestedFilename()).toBe("Platform Engineer tailoring.pdf");
      expect(readFileSync(await pdfFile.path()).subarray(0, 5).toString("latin1")).toBe("%PDF-");

      // The new resume has the new order...
      await expect(page.getByRole("heading", { name: "Platform Engineer (tailoring)", level: 1 })).toBeVisible();
      await expect(page.getByRole("article", { name: "Resume content" }).getByText("C#, SQL Server, Kubernetes, Docker, Terraform")).toBeVisible();
      // ...and the base resume still has the old one.
      await page.goto(PATH.resumeEdit(baseId));
      await expect(page.getByRole("article", { name: "Resume content" }).getByText("Docker, C#, SQL Server, Kubernetes")).toBeVisible();

      // Back on the position, the outcome is remembered.
      // (Changed on purpose, Sprint 03 story 3: a job with its resume made opens on Overview, whose Resume block has the download;
      // the record of what was used is on the Tailor tab.)
      await page.goto(PATH.job(id));
      await jobTab(page, "resume").click();
      await expect(page.getByRole("region", { name: "Tailored resume" }).getByText("Tailored resume created", { exact: false })).toBeVisible();
      await expect(page.getByRole("region", { name: "Tailored resume" }).getByText("Used", { exact: true })).toBeVisible();
    } finally {
      await page.request.delete(`/api/v1/positions/${id}`, { headers });
    }
  });

  test("the uploaded Word file is kept, and a tailored copy keeps its formatting", async ({ page }) => {
    const own = ["AVERY EXAMPLE", "My skills: Docker, C#, SQL Server, Kubernetes", "Lead Engineer at Northwind", "• Rebuilt the payments ledger."];
    const entry = (id: string, fields: Record<string, string>, bullets: string[]) => ({ id, fields, bullets: bullets.map((text, i) => ({ id: `${id}_b${i}`, text })) });
    const content = {
      schemaVersion: 1,
      contact: { fullName: "Avery Example", email: "avery@example.com", phone: "", location: "", linkedin: "", portfolio: "" },
      sections: [
        { id: "sec_sk", type: "skills", title: "Skills", visible: true, entries: [entry("ent_sk", { name: "Technologies" }, ["Docker", "C#", "SQL Server", "Kubernetes"])] },
        { id: "sec_exp", type: "experience", title: "Experience", visible: true, entries: [entry("ent_1", { employer: "Northwind", title: "Lead Engineer" }, ["Rebuilt the payments ledger."])] },
      ],
    };
    const current = await page.request.get("/api/v1/profile");
    await page.request.put("/api/v1/profile", { headers: { ...headers, "If-Match": current.headers()["etag"]! }, data: { skills: [{ name: "C#" }] } });
    const base = await page.request.post("/api/v1/profile/base-resume", { headers, data: { content } });
    const baseId = ((await base.json()) as { baseResume: { id: string } }).baseResume.id;
    const created = await page.request.post("/api/v1/positions", {
      headers,
      data: { title: "Platform Engineer (own format)", clientName: null, description: "We are looking for an engineer.\nRequirements: C#, SQL Server and Kubernetes in production.\nPlease apply with your resume." },
    });
    const id = ((await created.json()) as { id: string }).id;
    try {
      // On the profile: nothing kept yet, so tailored copies would use the standard layout.
      await page.goto(PATH.profile);
      await go(page, "Resume"); // the base resume and its formatting are on the Resume tab
      const card = page.getByRole("group", { name: "Formatting of tailored resumes" });
      await expect(card.getByText("Formatting: standard layout.")).toBeVisible();
      await expect(card.getByRole("button", { name: "Remove file" })).toHaveCount(0);
      const input = card.getByLabel("File of your base resume");

      // Another kind of file is refused before anything is sent; some other Word document is refused by the server.
      await input.setInputFiles({ name: "resume.txt", mimeType: "text/plain", buffer: Buffer.from("plain text") });
      await expect(card.getByRole("alert")).toContainText("Choose a Word (.docx) or PDF file.");
      await input.setInputFiles({ name: "minutes.docx", mimeType: "application/octet-stream", buffer: docx(["Minutes of the allotment society meeting."]) });
      await expect(card.getByRole("alert")).toContainText("None of this resume's bullet points were found in that file.");

      await input.setInputFiles({ name: "Avery resume.docx", mimeType: "application/octet-stream", buffer: docx(own) });
      await expect(card.getByText("Formatting: your own.")).toBeVisible();
      await expect(card.getByText("Avery resume.docx is kept. Tailored copies will keep its formatting.")).toBeVisible();
      await expect(card.getByRole("alert")).toHaveCount(0);
      await expect(card.getByRole("button", { name: "Upload another file" })).toBeVisible();

      // The kept file can be looked at on the page before anything is downloaded.
      const toggle = card.getByRole("button", { name: "Preview file" });
      await toggle.click();
      const preview = page.getByRole("dialog", { name: "Preview of Avery resume.docx" });
      await expect(preview.getByText("AVERY EXAMPLE")).toBeVisible();
      await expect(preview.getByText("My skills: Docker, C#, SQL Server, Kubernetes")).toBeVisible();
      await expectNoA11yViolations(page);
      await preview.getByRole("button", { name: "Close" }).click();
      await expect(preview).toBeHidden();

      // Uploading another file replaces it, and the preview then shows the new one.
      await input.setInputFiles({ name: "Avery resume v2.docx", mimeType: "application/octet-stream", buffer: docx([...own, "References on request"]) });
      await expect(card.getByText("Avery resume v2.docx is kept.", { exact: false }).first()).toBeVisible();
      await card.getByRole("button", { name: "Preview file" }).click();
      const second = page.getByRole("dialog", { name: "Preview of Avery resume v2.docx" });
      await expect(second.getByText("References on request")).toBeVisible();
      await second.getByRole("button", { name: "Close" }).click();
      await input.setInputFiles({ name: "Avery resume.docx", mimeType: "application/octet-stream", buffer: docx(own) });
      await expect(card.getByText("Avery resume.docx is kept. Tailored copies will keep its formatting.")).toBeVisible();

      // Tailor: the Word download is their own file with only the skills line changed.
      await page.goto(PATH.job(id));
      await jobTab(page, "resume").click();
      const panel = page.getByRole("region", { name: "Tailored resume" });
      await panel.getByRole("button", { name: "Propose changes" }).click();
      await expect(panel.getByRole("list", { name: "Wording changes for Skills · Technologies" }).getByRole("listitem")).toHaveCount(1);
      await panel.getByRole("button", { name: "Create and preview" }).click();
      // It says what saving a change here would cost; with nothing changed, the download is their own file.
      await expect(panel.getByText("This resume keeps the formatting of your own Word file.")).toBeVisible();
      const word = page.waitForEvent("download");
      await panel.getByRole("button", { name: "Download Word" }).click();
      expect(docxParagraphs(readFileSync(await (await word).path()))).toEqual([own[0], "My skills: C#, SQL Server, Kubernetes, Docker", own[2], own[3]]);
      await expect(panel.getByText("The Word file keeps the formatting of the resume you uploaded.")).toBeVisible();
      await expect(panel.getByText("Word keeps the formatting of your own file. PDF uses the standard layout.")).toBeVisible();
      // The tailored copy can be previewed too: their layout, with the change in it.
      await panel.getByRole("button", { name: "Preview the Word file" }).click();
      const tailoredPreview = page.getByRole("dialog", { name: "Preview of the Word file" });
      await expect(tailoredPreview.getByText("My skills: C#, SQL Server, Kubernetes, Docker")).toBeVisible();
      await expect(tailoredPreview.getByText("AVERY EXAMPLE")).toBeVisible();
      await expectNoA11yViolations(page);

      // The base resume's own download is the file exactly as uploaded.
      const original = await page.request.get(`/api/v1/resumes/${baseId}/download`);
      expect(docxParagraphs(await original.body())).toEqual(own);

      // Removing the file goes back to the standard layout.
      await page.goto(PATH.profile);
      await go(page, "Resume"); // the base resume and its formatting are on the Resume tab
      await card.getByRole("button", { name: "Remove file" }).click();
      await expect(card.getByText("Formatting: standard layout.")).toBeVisible();
      expect(docxParagraphs(await (await page.request.get(`/api/v1/resumes/${baseId}/download`)).body())[0]).toBe("Avery Example");
    } finally {
      await page.request.delete(`/api/v1/positions/${id}`, { headers });
    }
  });

  test("the back arrow goes Home from the profile view, and back to the view from edit mode", async ({ page }) => {
    // A saved profile opens as the read-only view.
    const current = await page.request.get("/api/v1/profile");
    await page.request.put("/api/v1/profile", {
      headers: { ...headers, "If-Match": current.headers()["etag"]! },
      data: { targetRole: "Data Engineer", skills: [{ name: "Spark" }] },
    });
    await page.goto(PATH.profile);
    // (Changed on purpose, Sprint 04: the profile is under Me, so its arrow leads to Me, not to Home.)
    await expect(page.getByRole("heading", { level: 1, name: "Profile" })).toBeVisible();
    // (Sprint 04b: on a wide screen the Me index replaces the arrow to Me; a phone keeps the arrow.)
    await expect(page.getByRole("link", { name: `Back to ${BACK.me}` })).toBeHidden();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole("link", { name: `Back to ${BACK.me}` })).toHaveAttribute("href", PATH.me);
    await page.setViewportSize({ width: 1360, height: 900 });
    await editButton(page).click();
    await expect(page.getByRole("heading", { level: 1, name: "Edit profile" })).toBeVisible();
    // Editing: the arrow is the way back to the view, not to Home.
    await expect(page.getByRole("link", { name: `Back to ${BACK.me}` })).toHaveCount(0);
    await page.getByRole("button", { name: "Back to your profile" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Profile" })).toBeVisible();
    await expect(page).toHaveURL(AT.profile);
    // With edits not saved it asks first, as Cancel does; keeping the edits stays in the form.
    await editButton(page).click();
    await go(page, "Skills");
    await page.getByLabel("Name of Spark").fill("Apache Spark");
    await page.getByRole("button", { name: "Back to your profile" }).click();
    const dialog = page.getByRole("dialog", { name: "Discard changes?" });
    await expect(dialog).toContainText("Your unsaved edits to the profile will be lost.");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByLabel("Name of Apache Spark")).toHaveValue("Apache Spark");
    await page.getByRole("button", { name: "Back to your profile" }).click();
    await dialog.getByRole("button", { name: "Discard changes" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Profile" })).toBeVisible();
  });

  test("a new empty profile opens in edit mode with nothing to go back to, so its arrow goes Home", async ({ page }) => {
    const account = await freshAccount(page, "emptyprofile");
    await page.goto(PATH.profile);
    await expect(page.getByRole("heading", { level: 1, name: "Profile" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Back to your profile" })).toHaveCount(0);
    // (Sprint 04b: on a wide screen the Me index replaces the arrow to Me; a phone keeps the arrow.)
    await expect(page.getByRole("link", { name: `Back to ${BACK.me}` })).toBeHidden();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole("link", { name: `Back to ${BACK.me}` })).toHaveAttribute("href", PATH.me);
    await page.context().request.post("/api/v1/auth/delete-account", { headers: { "X-CareerStudio-Client": "web" }, data: { password: account.password } }).catch(() => undefined);
  });
});
