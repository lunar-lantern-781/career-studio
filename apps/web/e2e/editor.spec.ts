import { expect, test } from "./fixtures";
import { createResume, expectNoA11yViolations, getResume, unique } from "./helpers";
import { PATH } from "./routes";

test.describe("Resume editor", () => {
  test("a resume is edited, saved and shown with the changes; unsaved changes are not lost by accident", async ({ page, request }) => {
    const name = unique("Editable");
    const id = await createResume(request, name);

    // A resume with nothing in it yet opens straight in the editor.
    await page.goto(PATH.resumeEdit(id));
    await expect(page.getByRole("heading", { level: 1, name: "Edit resume" })).toBeVisible();

    // There is no Save button: changes are saved a moment after the typing stops.
    await expect(page.getByRole("button", { name: "Save changes" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Done" })).toBeVisible();
    const saves: string[] = [];
    page.on("request", (r) => {
      if (r.method() === "PUT" && r.url().endsWith(`/api/v1/resumes/${id}`)) saves.push(r.url());
    });

    await page.getByLabel("Full name").fill("Avery Example");
    await page.getByLabel("Email").fill("avery@example.com");
    await page.getByRole("region", { name: "Summary" }).getByLabel("Text").fill("Backend engineer who builds payment systems.");
    await expect(page.getByText("All changes saved.")).toBeVisible();
    expect(saves.length).toBeGreaterThan(0);

    // A position with its dates and points.
    const experience = page.getByRole("region", { name: "Experience" });
    await experience.getByRole("button", { name: "Add a role" }).click();
    await expect(experience.getByLabel("Job title")).toBeFocused();
    await experience.getByLabel("Job title").fill("Lead Engineer");
    await experience.getByLabel("Employer").fill("Northwind");
    const role = experience.getByRole("group", { name: "Lead Engineer · Northwind" });
    await role.getByLabel("Start").fill("not a month");
    await role.getByLabel("Start").blur();
    await expect(role.getByText("Enter a month as MM/YYYY, for example 03/2024.")).toBeVisible();
    await role.getByLabel("Start").fill("3/2022");
    await role.getByLabel("Start").blur();
    await expect(role.getByLabel("Start")).toHaveValue("03/2022");
    await role.getByLabel("Current role").check();
    await expect(role.getByLabel("End")).toBeDisabled();

    await role.getByRole("button", { name: /^Add a point/ }).click();
    await expect(role.getByLabel("Point 1 of Lead Engineer · Northwind")).toBeFocused();
    await role.getByLabel("Point 1 of Lead Engineer · Northwind").fill("Mentored five engineers.");
    await role.getByRole("button", { name: /^Add a point/ }).click();
    await role.getByLabel("Point 2 of Lead Engineer · Northwind").fill("Rebuilt the payments ledger.");
    await role.getByRole("button", { name: /^Add a point/ }).click(); // left blank: not saved
    await role.getByRole("button", { name: "Move Point 2 of Lead Engineer · Northwind up" }).click();
    await expect(role.getByLabel("Point 1 of Lead Engineer · Northwind")).toHaveValue("Rebuilt the payments ledger.");

    // Skills are short, one per line.
    const skills = page.getByRole("region", { name: "Skills" });
    await skills.getByRole("button", { name: "Add a skill group" }).click();
    await skills.getByLabel("Group name").fill("Technologies");
    await skills.getByRole("button", { name: "Add a skill to Technologies" }).click();
    await skills.getByLabel("Skill 1 of Technologies").fill("C#");
    await expectNoA11yViolations(page);

    // Done sends whatever is still waiting, then leaves: nothing typed is lost by leaving quickly.
    await skills.getByLabel("Skill 1 of Technologies").fill("C# and .NET");
    await page.getByRole("button", { name: "Done" }).click();

    // Back on the resume as it reads, with the changes.
    const sheet = page.getByRole("article", { name: "Resume content" });
    await expect(sheet).toContainText("Avery Example");
    await expect(sheet).toContainText("Backend engineer who builds payment systems.");
    await expect(sheet).toContainText("Lead Engineer · Northwind");
    await expect(sheet).toContainText("Mar 2022 – Present");
    await expect(sheet.getByRole("listitem")).toHaveText(["Rebuilt the payments ledger.", "Mentored five engineers."]);

    const stored = (await getResume(request, id)).body as { content: { contact: { email: string }; sections: { type: string; entries: { bullets: unknown[] }[] }[] } };
    expect(stored.content.contact.email).toBe("avery@example.com");
    expect(stored.content.sections.find((s) => s.type === "experience")!.entries[0]!.bullets).toHaveLength(2);

    // Removing a position with content asks first.
    await page.getByRole("button", { name: "Edit resume" }).click();
    await page.getByRole("button", { name: "Remove this role (Lead Engineer · Northwind)" }).click();
    await page.getByRole("dialog", { name: "Remove this role?" }).getByRole("button", { name: "Remove" }).click();
    await expect(page.getByRole("group", { name: "Lead Engineer · Northwind" })).toHaveCount(0);
    // It is saved like any change, and Undo brings it back and saves that too.
    await expect(page.getByText("All changes saved.")).toBeVisible();
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(page.getByRole("group", { name: "Lead Engineer · Northwind" })).toBeVisible();
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.getByRole("article", { name: "Resume content" })).toContainText("Lead Engineer · Northwind");

    await page.setViewportSize({ width: 390, height: 800 });
    await page.getByRole("button", { name: "Edit resume" }).click();
    await expectNoA11yViolations(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  });

  test("sections are added, moved, hidden and removed, and every change can be undone", async ({ page, request }) => {
    const id = await createResume(request, unique("Sections"));
    await page.goto(PATH.resumeEdit(id));
    await expect(page.getByRole("heading", { level: 1, name: "Edit resume" })).toBeVisible();
    const sectionNames = () => page.locator("section.card .edit-section-head h2").allTextContents();
    const before = await sectionNames();
    const undo = page.getByRole("button", { name: "Undo", exact: true });
    const redo = page.getByRole("button", { name: "Redo", exact: true });
    await expect(undo).toBeDisabled();
    await expect(redo).toBeDisabled();

    // A new section goes at the end, with the cursor in its heading box.
    const add = page.getByRole("region", { name: "Add a section" });
    await expect(add.getByRole("button", { name: "Add section" })).toBeDisabled();
    await add.getByLabel("Kind of section").selectOption("custom");
    await add.getByRole("button", { name: "Add section" }).click();
    expect(await sectionNames()).toHaveLength(before.length + 1);
    const heading = page.locator("section.card").filter({ has: page.locator(".edit-section-head") }).last().getByLabel("Heading shown in the resume");
    await expect(heading).toBeFocused();
    await heading.fill("Volunteering");
    const added = page.getByRole("region", { name: "Volunteering" });

    // Moved to the top, then hidden: it stays in the editor, marked as left out of the resume.
    for (let i = 0; i < before.length; i++) await added.getByRole("button", { name: "Move up the Volunteering section" }).click();
    expect((await sectionNames())[0]).toBe("Volunteering");
    await expect(added.getByRole("button", { name: "Move up the Volunteering section" })).toBeDisabled();
    await added.getByRole("button", { name: "Hide the Volunteering section from the resume" }).click();
    await expect(added.getByText("Hidden: not in the resume")).toBeVisible();
    await expectNoA11yViolations(page);

    // Undo takes back the last step, redo puts it back; the keyboard does the same.
    await undo.click();
    await expect(added.getByText("Hidden: not in the resume")).toHaveCount(0);
    await expect(page.getByRole("status").filter({ hasText: "Undone." })).toBeVisible();
    await redo.click();
    await expect(added.getByText("Hidden: not in the resume")).toBeVisible();
    await heading.press("ControlOrMeta+z");
    await expect(added.getByText("Hidden: not in the resume")).toHaveCount(0);

    // Something in it: removing asks first. Empty: it just goes.
    await added.getByRole("button", { name: /^Add a/ }).first().click();
    await added.getByRole("textbox").nth(1).fill("Food bank coordinator");
    await added.getByRole("button", { name: "Remove the Volunteering section" }).click();
    const dialog = page.getByRole("dialog", { name: "Remove this section?" });
    await expect(dialog).toContainText("Undo brings it back");
    await dialog.getByRole("button", { name: "Remove section" }).click();
    expect(await sectionNames()).toEqual(before);
    await undo.click();
    await expect(page.getByRole("region", { name: "Volunteering" })).toBeVisible();

    // Saved with Ctrl or Cmd+S; the order, the heading and what was typed are there after a reload.
    await page.getByLabel("Full name").fill("Avery Example");
    await page.getByLabel("Full name").press("ControlOrMeta+s");
    await expect(page.getByRole("status").filter({ hasText: "All changes saved." })).toBeVisible();
    const saved = (await getResume(request, id)).body;
    const first = saved.content.sections.find((s: { id: string }) => s.id === saved.design.sectionOrder[0]);
    expect(first.title).toBe("Volunteering");
    expect(JSON.stringify(first.entries)).toContain("Food bank coordinator");
  });

  test("points are reordered by dragging, the preview follows the form, and an earlier version can be brought back", async ({ page, request }) => {
    const id = await createResume(request, unique("Versions"));
    await page.goto(PATH.resumeEdit(id));
    await expect(page.getByRole("heading", { level: 1, name: "Edit resume" })).toBeVisible();
    const status = page.locator(".save-status");

    await page.getByLabel("Full name").fill("Avery Example");
    const experience = page.getByRole("region", { name: "Experience" });
    await experience.getByRole("button", { name: "Add a role" }).click();
    await experience.getByLabel("Job title").fill("Lead Engineer");
    await experience.getByLabel("Employer").fill("Northwind");
    const role = experience.getByRole("group", { name: "Lead Engineer · Northwind" });
    for (const [n, text] of [[1, "First point."], [2, "Second point."], [3, "Third point."]] as const) {
      await role.getByRole("button", { name: /^Add a point/ }).click();
      await role.getByLabel(`Point ${n} of Lead Engineer · Northwind`).fill(text);
    }
    await expect(status).toContainText("All changes saved.");

    // Dragging the third point's handle onto the first puts it first.
    const items = role.getByRole("list", { name: "Responsibilities for Lead Engineer · Northwind" }).getByRole("listitem");
    await items.nth(2).locator(".drag-handle").dragTo(items.nth(0));
    await expect(role.getByLabel("Point 1 of Lead Engineer · Northwind")).toHaveValue("Third point.");
    await expect(role.getByLabel("Point 2 of Lead Engineer · Northwind")).toHaveValue("First point.");
    await expect(status).toContainText("All changes saved.");

    // On a narrow window the form and the preview take turns; the preview reads as the form does now.
    await page.getByRole("group", { name: "Show" }).getByRole("button", { name: "Preview" }).click();
    const preview = page.getByRole("article", { name: "Preview of the resume" });
    await expect(preview).toContainText("Avery Example");
    await expect(preview.getByRole("listitem")).toHaveText(["Third point.", "First point.", "Second point."]);
    await expect(page.getByLabel("Full name")).toBeHidden();
    await expectNoA11yViolations(page);
    await page.getByRole("group", { name: "Show" }).getByRole("button", { name: "Edit" }).click();

    // On a wide window they sit side by side and the tabs are gone.
    await page.setViewportSize({ width: 1700, height: 900 });
    await expect(page.getByLabel("Full name")).toBeVisible();
    await expect(preview).toBeVisible();
    await expect(page.getByRole("group", { name: "Show" })).toBeHidden();
    await page.setViewportSize({ width: 1280, height: 720 });

    // Earlier versions: the first one had no name in it; it can be looked at and brought back, and that can be undone.
    await page.getByRole("button", { name: "Earlier versions" }).click();
    const dialog = page.getByRole("dialog", { name: "Earlier versions" });
    const versions = dialog.getByRole("list", { name: "Versions" }).getByRole("listitem");
    await expect(versions.first()).toContainText("the latest saved");
    expect(await versions.count()).toBeGreaterThan(2);
    await versions.last().getByRole("button", { name: "Version 1" }).click();
    await expect(dialog.getByRole("heading", { level: 3, name: /^Version 1,/ })).toBeFocused();
    await expect(dialog.getByRole("article", { name: "Version 1" })).toContainText("This resume has no content yet.");
    await expectNoA11yViolations(page);
    await dialog.getByRole("button", { name: "Bring this version back" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByLabel("Full name")).toHaveValue("");
    await expect(status).toContainText("Version 1 is back.");
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(page.getByLabel("Full name")).toHaveValue("Avery Example");
    await expect(role.getByLabel("Point 1 of Lead Engineer · Northwind")).toHaveValue("Third point.");
  });

  test("what the server says about a save is shown at the place it is about", async ({ page, request }) => {
    const id = await createResume(request, unique("Issues"));
    // The real save, with two remarks added to its answer: one about a field, one about the resume as a whole.
    await page.route(`**/api/v1/resumes/${id}`, async (route) => {
      if (route.request().method() !== "PUT") return route.continue();
      const response = await route.fetch();
      const json = await response.json();
      const sent = route.request().postDataJSON() as { content: { sections: { id: string; type: string; entries: { id: string }[] }[] } };
      const experience = sent.content.sections.find((s) => s.type === "experience");
      json.issues = [{ code: "whole", severity: "warning", message: "This resume has no summary." }];
      if (experience?.entries[0])
        json.issues.push({ code: "field", severity: "warning", message: "This employer name is unusually long.", sectionId: experience.id, entryId: experience.entries[0].id, field: "employer" });
      await route.fulfill({ response, json });
    });
    await page.goto(PATH.resumeEdit(id));
    const experience = page.getByRole("region", { name: "Experience" });
    await experience.getByRole("button", { name: "Add a role" }).click();
    await experience.getByLabel("Job title").fill("Lead Engineer");
    await experience.getByLabel("Employer").fill("Northwind");
    await expect(page.locator(".save-status")).toContainText("All changes saved.");

    // Under the box it is about, and announced with it; the other one in the list at the end.
    const employer = experience.getByLabel("Employer");
    await expect(employer).toHaveAccessibleDescription("Check: This employer name is unusually long.");
    const general = page.locator(".notice.warning").filter({ hasText: "Worth checking" });
    await expect(general).toContainText("This resume has no summary.");
    await expect(general).not.toContainText("unusually long");
    await expectNoA11yViolations(page);

  });

  test("when the server cannot be reached nothing is called saved, and the changes are sent when it is back", async ({ page, request }) => {
    const id = await createResume(request, unique("Offline"));
    await page.goto(PATH.resumeEdit(id));
    await expect(page.getByRole("heading", { level: 1, name: "Edit resume" })).toBeVisible();

    let down = true;
    await page.route(`**/api/v1/resumes/${id}`, (route) => (route.request().method() === "PUT" && down ? route.abort() : route.continue()));
    await page.getByLabel("Full name").fill("Avery Example");
    const status = page.locator(".save-status");
    await expect(status).toContainText("Could not reach the server. Your changes are kept on this device");
    await expect(status).not.toContainText("All changes saved.");
    expect(((await getResume(request, id)).body as { content: { contact: { fullName: string | null } } }).content.contact.fullName ?? "").toBe("");

    // Done does not leave while the changes are not on the server.
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Edit resume" })).toBeVisible();
    // Measured from the top of the page: further down, the bar that stays at the foot of the editor covers some of the buttons.
    await page.evaluate(() => window.scrollTo(0, 0));
    await expectNoA11yViolations(page);

    // Closing the page now: what was typed is offered back next time, and can be brought back.
    await page.reload();
    const found = page.getByRole("region", { name: "Unsaved changes found" });
    await expect(found).toContainText("were not saved");
    await expect(page.getByLabel("Full name")).toHaveValue("");
    down = false;
    await found.getByRole("button", { name: "Bring them back" }).click();
    await expect(page.getByLabel("Full name")).toHaveValue("Avery Example");
    await expect(status).toContainText("All changes saved.");
    expect(((await getResume(request, id)).body as { content: { contact: { fullName: string } } }).content.contact.fullName).toBe("Avery Example");

    // Saved, so there is nothing to offer back any more.
    await page.reload();
    await page.getByRole("button", { name: "Edit resume" }).click(); // a resume with content opens as it reads
    await expect(page.getByLabel("Full name")).toHaveValue("Avery Example");
    await expect(page.getByRole("region", { name: "Unsaved changes found" })).toHaveCount(0);

    // Offline again, then back: "Try again now" sends it without waiting.
    down = true;
    await page.getByLabel("Email").fill("avery@example.com");
    await expect(status).toContainText("Could not reach the server.");
    down = false;
    await status.getByRole("button", { name: "Try again now" }).click();
    await expect(status).toContainText("All changes saved.");
  });

  test("a resume changed elsewhere while typing is not overwritten, and the latest can be loaded", async ({ page, request }) => {
    const id = await createResume(request, unique("Elsewhere"));
    await page.goto(PATH.resumeEdit(id));
    await expect(page.getByRole("heading", { level: 1, name: "Edit resume" })).toBeVisible();

    const current = await getResume(request, id);
    const other = await request.patch(`/api/v1/resumes/${id}`, { headers: { "X-CareerStudio-Client": "web", "If-Match": current.etag }, data: { name: "Renamed elsewhere" } });
    expect(other.ok()).toBeTruthy();

    await page.getByLabel("Full name").fill("Avery Example");
    const alert = page.getByRole("alert").filter({ hasText: "changed somewhere else" });
    await expect(alert).toBeVisible();
    await expect(page.getByLabel("Full name")).toHaveValue("Avery Example"); // still there to copy
    await expect(page.getByRole("button", { name: "Done" })).toBeDisabled();
    expect(((await getResume(request, id)).body as { name: string }).name).toBe("Renamed elsewhere");

    await alert.getByRole("button", { name: "Load the latest version" }).click();
    await expect(page.getByLabel("Name of this resume in your library")).toHaveValue("Renamed elsewhere");
    await expect(page.getByLabel("Full name")).toHaveValue("");
    await expect(alert).toHaveCount(0);

    // Editing carries on from the latest version and saves again.
    await page.getByLabel("Full name").fill("Avery Example");
    await expect(page.locator(".save-status")).toContainText("All changes saved.");
    expect(((await getResume(request, id)).body as { name: string }).name).toBe("Renamed elsewhere");
  });

  test("a resume changed elsewhere is not overwritten, and one that keeps its Word formatting warns first", async ({ page, request }) => {
    const id = await createResume(request, unique("Conflict"));
    await page.route(`**/api/v1/resumes/${id}/source-file`, (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ sourceFile: { fileName: "Mine.docx", kind: "docx", current: true, createdAt: new Date().toISOString() } }) }),
    );
    await page.goto(PATH.resumeEdit(id));
    await expect(page.getByText("This resume keeps the formatting of your own Word file.")).toBeVisible();

    // Someone (another tab) saves the resume after this page opened it.
    const current = await getResume(request, id);
    const other = await request.patch(`/api/v1/resumes/${id}`, { headers: { "X-CareerStudio-Client": "web", "If-Match": current.etag }, data: { name: "Renamed elsewhere" } });
    expect(other.ok()).toBeTruthy();

    await page.getByLabel("Full name").fill("Avery Example");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "changed somewhere else" })).toBeVisible();
    await expect(page.getByLabel("Full name")).toHaveValue("Avery Example"); // what was typed is still there
    expect(((await getResume(request, id)).body as { name: string }).name).toBe("Renamed elsewhere");
  });
});
