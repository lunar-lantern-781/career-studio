import path from "node:path";
import { expect, test, type Page } from "./fixtures";
import { expectNoA11yViolations } from "./helpers";
import { PATH } from "./routes";

// Sprint 05, story 8 (ADR 0057): suggestions while typing for university, degree and field of study. The list only suggests:
// whatever is typed is kept and saved exactly as typed.

const headers = { "X-CareerStudio-Client": "web" };
const SHOTS = path.resolve(__dirname, "../../../.squadwright/sprints/sprint-05/shots/education");

async function emptyEducation(page: Page) {
  const get = await page.request.get("/api/v1/profile");
  const body = (await get.json()) as { education: { id: string }[] };
  for (const item of body.education) {
    const etag = (await page.request.get("/api/v1/profile")).headers()["etag"]!;
    const r = await page.request.delete(`/api/v1/profile/education/${item.id}`, { headers: { ...headers, "If-Match": etag } });
    expect(r.ok(), "an earlier education entry is removed").toBeTruthy();
  }
}

const form = (page: Page) => page.getByTestId("education-form");
const institution = (page: Page) => form(page).getByLabel("Institution");
const degree = (page: Page) => form(page).getByLabel("Degree");
const field = (page: Page) => form(page).getByLabel("Field of study");
const list = (page: Page, name: string) => page.getByRole("listbox", { name });
const optionsOf = (page: Page, name: string) => list(page, name).getByRole("option");

async function openForm(page: Page) {
  await page.goto(PATH.profile);
  await page.getByRole("tablist", { name: "Parts of your profile" }).getByRole("tab", { name: "Education & certifications" }).click();
  await page.getByTestId("add-education").click();
  await expect(form(page)).toBeVisible();
}

test.describe("Education suggestions", () => {
  test.beforeEach(async ({ page }) => {
    await emptyEducation(page);
  });

  test("typing a short name lists universities with the country, and a click fills the full name", async ({ page }) => {
    await openForm(page);
    await institution(page).fill("MIT");
    const options = optionsOf(page, "Matching universities");
    await expect(options.first()).toContainText("Massachusetts Institute of Technology");
    await expect(options.first()).toContainText("United States");
    expect(await options.count()).toBeLessThanOrEqual(10);
    await options.first().click();
    await expect(institution(page)).toHaveValue("Massachusetts Institute of Technology");
    await expect(list(page, "Matching universities")).toBeHidden();
    await expect(institution(page)).toBeFocused();
  });

  test("keyboard: arrows move, Enter chooses only a highlighted option, Esc closes only the list", async ({ page }) => {
    await openForm(page);
    await institution(page).fill("Oxford Brookes");
    await field(page).focus();
    await degree(page).focus();
    await degree(page).pressSequentially("btech");
    await expect(optionsOf(page, "Matching qualifications").first()).toContainText("Bachelor of Technology");
    await expect(degree(page)).toHaveAttribute("aria-expanded", "true");

    // Enter with nothing highlighted does not choose; the form keeps what was typed.
    await degree(page).press("Enter");
    await expect(degree(page)).toHaveValue("btech");

    await degree(page).press("ArrowDown");
    await expect(degree(page)).toHaveAttribute("aria-activedescendant", /degree-suggestion-0$/);
    await expect(optionsOf(page, "Matching qualifications").first()).toHaveAttribute("aria-selected", "true");
    await degree(page).press("Escape");
    await expect(list(page, "Matching qualifications")).toBeHidden();
    await expect(form(page)).toBeVisible(); // Esc did not close the form
    await expect(degree(page)).toHaveValue("btech");

    await degree(page).press("ArrowDown"); // opens again
    await expect(list(page, "Matching qualifications")).toBeVisible();
    await degree(page).press("ArrowDown"); // first option
    await degree(page).press("ArrowDown"); // second
    await degree(page).press("ArrowUp"); // back to the first
    await degree(page).press("Enter");
    await expect(degree(page)).toHaveValue("Bachelor of Technology");
    await expect(list(page, "Matching qualifications")).toBeHidden();
  });

  test("a mouse resting on the list does not make Enter replace what was typed", async ({ page }) => {
    await openForm(page);
    await institution(page).fill("MIT");
    const options = optionsOf(page, "Matching universities");
    await expect(options.first()).toBeVisible();
    await options.nth(1).hover();
    await expect(institution(page)).not.toHaveAttribute("aria-activedescendant", /.+/);
    await institution(page).press("Enter");
    await expect(institution(page)).not.toHaveValue("Myanmar Institute of Theology");
  });

  test("short names that used to rank wrong: USC, TU Munich, King's College", async ({ page }) => {
    await openForm(page);
    for (const [text, first] of [["USC", "University of Southern California"], ["TU Munich", "Technical University of Munich"], ["King's College", "King's College London"]] as const) {
      await institution(page).fill(text);
      await expect(optionsOf(page, "Matching universities").first()).toContainText(first);
    }
  });

  test("other spellings find the same degree and subject", async ({ page }) => {
    await openForm(page);
    for (const text of ["b.tech", "b tech", "bachelor of tech"]) {
      await degree(page).fill(text);
      await expect(optionsOf(page, "Matching qualifications").first()).toContainText("Bachelor of Technology");
    }
    await field(page).fill("comp sci");
    await expect(optionsOf(page, "Matching fields of study").first()).toContainText("Computer Science");
  });

  test("own text is kept and saved exactly as typed; no match says so in a plain line", async ({ page }) => {
    await openForm(page);
    await institution(page).fill("Riverside Evening Institute zqxj");
    await expect(page.getByText("Not in the list? Keep what you typed.")).toBeVisible();
    await expect(list(page, "Matching universities")).toBeHidden();
    await degree(page).fill("Diploma (own wording)");
    await field(page).fill("Basket weaving zqxj");
    await form(page).getByTestId("education-save").click();
    const row = page.getByTestId("education-row");
    await expect(row).toContainText("Diploma (own wording), Basket weaving zqxj");
    await expect(row).toContainText("Riverside Evening Institute zqxj");
  });

  test("a chosen value is saved with its full name", async ({ page }) => {
    await openForm(page);
    await institution(page).fill("UCLA");
    await optionsOf(page, "Matching universities").first().click();
    await degree(page).fill("bsc");
    await optionsOf(page, "Matching qualifications").first().click();
    await field(page).fill("mech");
    await optionsOf(page, "Matching fields of study").first().click();
    await form(page).getByTestId("education-save").click();
    const row = page.getByTestId("education-row");
    await expect(row).toContainText("Bachelor of Science, Mechanical Engineering");
    await expect(row).toContainText("University of California, Los Angeles");
  });

  test("opening a saved entry does not open a list; the list opens only when typing", async ({ page }) => {
    await openForm(page);
    await institution(page).fill("Stanford University");
    await form(page).getByTestId("education-save").click();
    await page.getByTestId("education-row").click();
    await expect(institution(page)).toHaveValue("Stanford University");
    await institution(page).focus();
    await page.waitForTimeout(600);
    await expect(list(page, "Matching universities")).toBeHidden();
    await expect(page.getByText("Not in the list?")).toBeHidden();
    await institution(page).press("Escape");
    await expect(form(page)).toBeVisible();
  });

  test("when suggestions cannot be loaded typing and saving carry on, with no error", async ({ page }) => {
    await page.route("**/api/v1/institutions*", (route) => route.fulfill({ status: 500, contentType: "application/problem+json", body: '{"title":"boom"}' }));
    await page.route("**/api/v1/degrees*", (route) => route.abort());
    await openForm(page);
    await institution(page).fill("Harvard");
    await degree(page).fill("MBA");
    await page.waitForTimeout(700);
    await expect(page.locator(".suggest-popup:visible")).toHaveCount(0);
    await expect(form(page).locator(".field-msg.error")).toHaveCount(0);
    await expect(form(page).getByRole("alert")).toHaveCount(0);
    await form(page).getByTestId("education-save").click();
    await expect(page.getByTestId("education-row")).toContainText("MBA");
  });

  test("a slow answer to older text never replaces the answer to what is in the box now", async ({ page }) => {
    await page.route("**/api/v1/institutions*", async (route) => {
      const q = new URL(route.request().url()).searchParams.get("search");
      if (q === "ha") {
        await new Promise((r) => setTimeout(r, 1500));
        await route.fulfill({ json: { items: [{ name: "Slow Old Answer College", detail: "Nowhere" }] } }).catch(() => undefined);
      } else await route.fulfill({ json: { items: [{ name: "Harvard University", detail: "United States" }] } });
    });
    await openForm(page);
    await institution(page).pressSequentially("ha");
    await page.waitForTimeout(450); // the question for "ha" is on its way
    await institution(page).pressSequentially("rv");
    await expect(optionsOf(page, "Matching universities")).toHaveText([/Harvard University/]);
    await page.waitForTimeout(1600);
    await expect(optionsOf(page, "Matching universities")).toHaveText([/Harvard University/]);
    await expect(page.getByText("Slow Old Answer College")).toHaveCount(0);
  });

  test("the credit for the university list is shown with its links", async ({ page }) => {
    await openForm(page);
    const credit = page.getByTestId("education-credit");
    await expect(credit).toContainText("CC0");
    await expect(credit).toContainText("Creative Commons Attribution");
    await expect(credit.getByRole("link", { name: /ROR/ })).toHaveAttribute("href", "https://ror.org");
    await expect(credit.getByRole("link", { name: "Creative Commons Attribution" })).toHaveAttribute("href", "https://creativecommons.org/licenses/by/4.0/");
    await expect(credit.getByRole("link", { name: "GeoNames" })).toHaveAttribute("href", "https://www.geonames.org");
  });

  test("a phone at 320 wide: no sideways scroll, options at least 44px, the list clear of the bottom bar", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await openForm(page);
    await institution(page).scrollIntoViewIfNeeded();
    await institution(page).fill("University of");
    const options = optionsOf(page, "Matching universities");
    await expect(options.first()).toBeVisible();
    for (const box of await options.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) expect(box).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const pop = await page.locator(".suggest-popup:visible").boundingBox();
    expect(pop!.x).toBeGreaterThanOrEqual(0);
    expect(pop!.x + pop!.width).toBeLessThanOrEqual(320);
    expect(pop!.y + pop!.height, "above the 58px bar along the bottom").toBeLessThanOrEqual(640 - 58);
    // The same for the last box on the form.
    await field(page).scrollIntoViewIfNeeded();
    await field(page).fill("engineering");
    const pop2 = await page.locator(".suggest-popup:visible").boundingBox();
    expect(pop2!.y + pop2!.height).toBeLessThanOrEqual(640 - 58);
    expect(pop2!.y).toBeGreaterThanOrEqual(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });

  for (const mode of ["light", "dark"] as const)
    test(`no accessibility violations with a list open, ${mode}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: mode });
      await openForm(page);
      await institution(page).fill("univ");
      await expect(optionsOf(page, "Matching universities").first()).toBeVisible();
      await optionsOf(page, "Matching universities").nth(1).hover();
      await expectNoA11yViolations(page);
      await institution(page).fill("Riverside Evening zqxj");
      await expect(page.getByText("Not in the list? Keep what you typed.")).toBeVisible();
      await expectNoA11yViolations(page);
    });

  test.describe("screenshots for review", () => {
    for (const mode of ["light", "dark"] as const)
      test(`ocean ${mode}`, async ({ page }) => {
        await page.addInitScript(([m, t]) => localStorage.setItem("careerstudio:theme", JSON.stringify({ mode: m, theme: t })), [mode, "ocean"]);
        await page.setViewportSize({ width: 1280, height: 900 });
        await page.emulateMedia({ reducedMotion: "reduce" });
        await openForm(page);
        await institution(page).fill("MIT");
        await expect(optionsOf(page, "Matching universities").first()).toBeVisible();
        await page.waitForTimeout(700);
        await page.screenshot({ path: path.join(SHOTS, `desktop-ocean-${mode}-university-list.png`) });
        await expectNoA11yViolations(page);
      });

    for (const [size, viewport] of [["desktop", { width: 1280, height: 900 }], ["phone", { width: 390, height: 780 }]] as const)
      for (const mode of ["light", "dark"] as const)
        test(`${size} ${mode}`, async ({ page }) => {
          await page.setViewportSize(viewport);
          await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
          await openForm(page);
          const shot = async (name: string) => {
            await page.waitForTimeout(400);
            await page.screenshot({ path: path.join(SHOTS, `${size}-${mode}-${name}.png`) });
          };
          await institution(page).fill("MIT");
          await expect(optionsOf(page, "Matching universities").first()).toBeVisible();
          await optionsOf(page, "Matching universities").nth(1).hover();
          await shot("university-list");
          await institution(page).press("Escape");
          await degree(page).fill("b tech");
          await expect(optionsOf(page, "Matching qualifications").first()).toBeVisible();
          await degree(page).press("ArrowDown");
          await shot("degree-list");
          await degree(page).press("Escape");
          await field(page).fill("Underwater basket weaving");
          await expect(page.getByText("Not in the list? Keep what you typed.")).toBeVisible();
          await shot("no-match");
        });
  });
});
