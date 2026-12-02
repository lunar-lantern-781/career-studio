import { expect, test } from "@playwright/test";
import { createResume, expectNoA11yViolations, getResume, unique } from "./helpers";

test.describe("Resume editor", () => {
  test("a resume is edited, saved and shown with the changes; unsaved changes are not lost by accident", async ({ page, request }) => {
    const name = unique("Editable");
    const id = await createResume(request, name);

    // A resume with nothing in it yet opens straight in the editor.
    await page.goto(`/resumes/${id}/edit`);
    await expect(page.getByRole("heading", { level: 1, name: "Edit resume" })).toBeVisible();

    // Nothing to save until something changes.
    const save = page.getByRole("button", { name: "Save changes" });
    await expect(save).toBeDisabled();
    await expect(page.getByRole("button", { name: "Done" })).toBeVisible();

    await page.getByLabel("Full name").fill("Avery Example");
    await page.getByLabel("Email").fill("avery@example.com");
    await page.getByRole("region", { name: "Summary" }).getByLabel("Text").fill("Backend engineer who builds payment systems.");
    await expect(page.getByText("You have unsaved changes.")).toBeVisible();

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

    // Cancel asks before throwing the changes away.
    await page.getByRole("button", { name: "Cancel" }).click();
    const discard = page.getByRole("dialog", { name: "Discard your changes?" });
    await expect(discard.getByRole("button", { name: "Cancel" })).toBeFocused();
    await discard.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByLabel("Full name")).toHaveValue("Avery Example");

    await save.click();
    await expect(page.getByText("Saved.")).toBeVisible();
    await expect(save).toBeDisabled();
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
    await page.getByRole("button", { name: "Cancel" }).click();
    await page.getByRole("dialog", { name: "Discard your changes?" }).getByRole("button", { name: "Discard changes" }).click();
    await expect(page.getByRole("article", { name: "Resume content" })).toContainText("Lead Engineer · Northwind"); // nothing was saved

    await page.setViewportSize({ width: 390, height: 800 });
    await page.getByRole("button", { name: "Edit resume" }).click();
    await expectNoA11yViolations(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  });

  test("a resume changed elsewhere is not overwritten, and one that keeps its Word formatting warns first", async ({ page, request }) => {
    const id = await createResume(request, unique("Conflict"));
    await page.route(`**/api/v1/resumes/${id}/source-file`, (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ sourceFile: { fileName: "Mine.docx", kind: "docx", current: true, createdAt: new Date().toISOString() } }) }),
    );
    await page.goto(`/resumes/${id}/edit`);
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
