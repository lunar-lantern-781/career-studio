import { expect, test } from "./fixtures";
import { createResume, expectNoA11yViolations, row, unique } from "./helpers";
import { PATH, AT, at } from "./routes";

test.describe("Resume library", () => {
  test("create dialog validates, creates once and opens the editor", async ({ page }) => {
    const name = unique("Senior Engineer");
    let posts = 0;
    page.on("request", (r) => {
      if (r.method() === "POST" && r.url().endsWith("/api/v1/resumes")) posts++;
    });

    await page.goto(PATH.resumes);
    await page.getByRole("link", { name: "+ New resume" }).first().click();
    await expect(page).toHaveURL(at(PATH.resumeNew));

    const dialog = page.getByRole("dialog", { name: "Create resume" });
    const nameInput = dialog.getByLabel("Resume name");
    await expect(nameInput).toHaveValue("Untitled resume");
    await expect(nameInput).toBeFocused();
    await expect(dialog.getByRole("link", { name: "profile" })).toHaveAttribute("href", PATH.profile); // where an existing resume is uploaded
    await expect(dialog.getByRole("radio", { name: /Compact ATS/ })).toBeChecked();

    // Empty name is rejected in place, with the error tied to the field.
    await nameInput.fill("   ");
    await dialog.getByRole("button", { name: "Create & edit" }).click();
    await expect(dialog.getByText("Enter a name for this resume.")).toBeVisible();
    await expect(nameInput).toHaveAttribute("aria-invalid", "true");
    expect(posts).toBe(0);

    await nameInput.fill(name);
    await dialog.getByLabel(/Target role/).fill("Platform");
    await dialog.getByRole("radio", { name: /Classic ATS/ }).check();
    await dialog.getByRole("button", { name: "Create & edit" }).dblclick();

    await expect(page).toHaveURL(AT.anyResume());

    // Double click produced exactly one resume.
    await page.goto(PATH.resumes);
    await page.getByLabel("Search resumes").fill(name);
    await expect(row(page, name)).toHaveCount(1);
    await expect(row(page, name)).toContainText("Platform");
  });

  test("search, sort, rename, duplicate, archive, restore and delete", async ({ page, request }) => {
    const tag = unique("Lib");
    const alpha = `${tag} Alpha`;
    const zeta = `${tag} Zeta`;
    await createResume(request, zeta);
    await createResume(request, alpha, "Data Platform");

    await page.goto(PATH.resumes);
    await page.getByLabel("Search resumes").fill(tag);
    await expect(page.getByRole("listitem").filter({ hasText: tag })).toHaveCount(2);

    // Search also matches the target role.
    await page.getByLabel("Search resumes").fill("Data Platform");
    await expect(row(page, alpha)).toBeVisible();
    await page.getByLabel("Search resumes").fill(tag);
    // The search is debounced: let it settle so a late response cannot re-render rows mid-interaction.
    await expect(page.getByRole("listitem").filter({ hasText: tag })).toHaveCount(2);

    // Sort by name.
    const sorted = page.waitForResponse((r) => r.url().includes("sort=name") && r.url().includes("search="));
    await page.getByLabel("Sort").selectOption("name");
    await sorted;
    await expect(page.getByRole("listitem").filter({ hasText: tag }).first()).toContainText(alpha);

    // Rename through the More menu, driven by keyboard.
    await row(page, zeta).getByRole("button", { name: `More actions for ${zeta}` }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menuitem", { name: "Rename" })).toBeFocused();
    await page.keyboard.press("Enter");
    const renamed = `${tag} Omega`;
    const rename = page.getByRole("dialog", { name: "Rename resume" });
    await rename.getByLabel("Resume name").fill(renamed);
    await rename.getByRole("button", { name: "Rename" }).click();
    await expect(row(page, renamed)).toBeVisible();
    await expect(row(page, zeta)).toHaveCount(0);

    // Duplicate: a new row appears, the source stays.
    await row(page, alpha).first().getByRole("button", { name: /More actions/ }).click();
    await page.getByRole("menuitem", { name: "Duplicate" }).click();
    await expect(row(page, `${alpha} (copy)`)).toBeVisible();
    await expect(page.getByRole("listitem").filter({ hasText: alpha })).toHaveCount(2);

    // Archive moves it out of the active list; restore brings it back.
    await row(page, renamed).getByRole("button", { name: /More actions/ }).click();
    await page.getByRole("menuitem", { name: "Archive" }).click();
    await expect(row(page, renamed)).toHaveCount(0);
    await page.getByRole("button", { name: "Archived" }).click();
    await expect(row(page, renamed)).toBeVisible();
    await row(page, renamed).getByRole("button", { name: /^Restore/ }).click();
    await expect(row(page, renamed)).toHaveCount(0);
    await page.getByRole("button", { name: "Active" }).click();
    await expect(row(page, renamed)).toBeVisible();

    // Permanent delete needs confirmation, from the active list as well as from the archive.
    await row(page, renamed).getByRole("button", { name: /More actions/ }).click();
    await page.getByRole("menuitem", { name: /Delete permanently/ }).click();
    const confirm = page.getByRole("dialog", { name: "Delete permanently?" });
    await expect(confirm.getByRole("button", { name: "Cancel" })).toBeFocused();
    await confirm.getByRole("button", { name: "Cancel" }).click();
    await expect(row(page, renamed)).toBeVisible();
    await row(page, renamed).getByRole("button", { name: /More actions/ }).click();
    await page.getByRole("menuitem", { name: /Delete permanently/ }).click();
    await confirm.getByRole("button", { name: "Delete permanently" }).click();
    await expect(row(page, renamed)).toHaveCount(0);

    // The same from the archive.
    const copy = `${alpha} (copy)`;
    await row(page, copy).getByRole("button", { name: /More actions/ }).click();
    await page.getByRole("menuitem", { name: "Archive" }).click();
    await page.getByRole("button", { name: "Archived" }).click();
    await row(page, copy).getByRole("button", { name: /More actions/ }).click();
    await page.getByRole("menuitem", { name: /Delete permanently/ }).click();
    await confirm.getByRole("button", { name: "Delete permanently" }).click();
    await expect(row(page, copy)).toHaveCount(0);
  });

  test("shows empty, filtered-empty, error and retry states", async ({ page }) => {
    // First-run empty state.
    await page.route("**/api/v1/resumes?*", (route) =>
      route.fulfill({ json: { items: [], page: 1, pageSize: 20, total: 0 } }),
    );
    await page.goto(PATH.resumes);
    await expect(page.getByRole("heading", { name: "Create your first resume" })).toBeVisible();
    await page.unroute("**/api/v1/resumes?*");

    // Filtered empty state.
    await page.getByLabel("Search resumes").fill(unique("no-such-resume"));
    await expect(page.getByRole("heading", { name: /No resumes match/ })).toBeVisible();
    // Clearing is debounced: wait for the unfiltered reload so it cannot race the steps below.
    const unfiltered = page.waitForResponse((r) => r.url().includes("/api/v1/resumes?") && !r.url().includes("search="));
    await page.getByRole("button", { name: "Clear search" }).click();
    await unfiltered;

    // Network failure → error with retry; retry recovers.
    await page.route("**/api/v1/resumes?*", (route) => route.abort("connectionrefused"));
    await page.getByLabel("Sort").selectOption("name");
    const loadError = page.getByRole("alert").filter({ hasText: "Your resumes could not be loaded." });
    await expect(loadError).toBeVisible();
    await page.unroute("**/api/v1/resumes?*");
    await page.getByRole("button", { name: "Retry" }).click();
    await expect(loadError).toHaveCount(0);
  });

  test("library and create dialog pass automated accessibility checks", async ({ page, request }) => {
    await createResume(request, unique("A11y"));
    await page.goto(PATH.resumes);
    await expect(page.getByRole("heading", { name: "My resumes" })).toBeVisible();
    await expect(page.locator(".resume-row").first()).toBeVisible();
    await expectNoA11yViolations(page);

    await page.goto(PATH.resumeNew);
    await expect(page.getByRole("dialog", { name: "Create resume" })).toBeVisible();
    await expect(page.getByRole("radio", { name: /Compact ATS/ })).toBeVisible();
    await expectNoA11yViolations(page);

    await page.goto(PATH.settings);
    await expectNoA11yViolations(page);
  });

  test("the library pins the base resume and lists tailored resumes under their job, newest first", async ({ page }) => {
    const id = (n: number) => `00000000-0000-7000-8000-0000000000${n.toString().padStart(2, "0")}`;
    const resume = (n: number, name: string) => ({ id: id(n), name, targetRole: "Lead Engineer", status: "draft", revisionNo: 1, updatedAt: "2026-11-30T10:00:00Z", etag: "e", latestExport: null });
    const items = [resume(1, "Lead Engineer – Contoso"), resume(2, "My base"), resume(3, "Lead Engineer – Contoso"), resume(4, "Side project CV"), resume(5, "Sent by recruiter"), resume(6, "Architect – Fabrikam")];
    await page.route("**/api/v1/resumes?*", (route) => {
      const url = new URL(route.request().url());
      const search = url.searchParams.get("search");
      const found = search ? items.filter((r) => r.name.includes(search)) : items;
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ items: found, page: 1, pageSize: Number(url.searchParams.get("pageSize")), total: found.length }) });
    });
    const link = (n: number, job: number, title: string, clientName: string | null, kind: string, at: string) => ({ resumeId: id(n), positionId: id(90 + job), title, clientName, kind, at });
    await page.route("**/api/v1/resume-links", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          baseResumeId: id(2),
          links: [
            link(1, 1, "Lead Engineer", "Contoso", "tailored", "2026-11-28T09:15:00"),
            link(3, 1, "Lead Engineer", "Contoso", "tailored", "2026-11-29T16:40:00"),
            link(5, 1, "Lead Engineer", "Contoso", "source", "2026-11-27T08:00:00"),
            link(6, 2, "Architect", null, "tailored", "2026-11-30T11:05:00"),
          ],
        }),
      }),
    );

    await page.goto(PATH.resumes);
    const base = page.getByRole("list", { name: "Base resume" }).getByRole("listitem");
    await expect(base).toHaveCount(1);
    await expect(base).toContainText("My base");
    await expect(base).toContainText("Base");

    // Jobs newest first; within a job the newest resume first, numbered because there are two, then the uploaded one.
    await expect(page.getByRole("heading", { level: 3 })).toHaveText([/^Architect1 resume$/, /^Lead Engineer · Contoso3 resumes$/]);
    const contoso = page.getByRole("list", { name: "Resumes for Lead Engineer · Contoso" }).getByRole("listitem");
    await expect(contoso).toHaveText([/v2.*Created Nov 29, 4:40 PM/, /v1.*Created Nov 28, 9:15 AM/, /Sent by recruiter.*Uploaded for this job.*Uploaded Nov 27, 8:00 AM/]);
    await expect(page.getByRole("heading", { level: 3 }).getByRole("link", { name: "Lead Engineer" })).toHaveAttribute("href", PATH.job(id(91)));
    await expect(page.getByRole("list", { name: "Other resumes" }).getByRole("listitem")).toHaveText([/Side project CV/]);

    // Open and Download are in view on each row; the rest is under More.
    const first = contoso.first();
    await expect(first.getByRole("link", { name: /^Open/ })).toHaveAttribute("href", PATH.resumeEdit(id(3)));
    await expect(first.getByRole("link", { name: /^Download/ })).toHaveAttribute("href", `/api/v1/resumes/${id(3)}/download?format=docx`);
    await first.getByRole("button", { name: /More actions/ }).click();
    await expect(page.getByRole("menuitem")).toHaveText(["Rename", "Duplicate", "Archive", "Download PDF", "Delete permanently…"]);
    await page.keyboard.press("Escape");
    // The base resume cannot be deleted from here.
    await base.getByRole("button", { name: /More actions/ }).click();
    await expect(page.getByRole("menuitem", { name: /Delete permanently/ })).toHaveCount(0);
    await page.keyboard.press("Escape");
    // Back to the top first: the test tool's scroll for the menu clicks above ignores the bar's scroll padding and can leave the
    // search box under the fixed top bar, which axe reads as a covered target (Sprint 02; same as jobs.spec).
    await page.evaluate(() => window.scrollTo(0, 0));
    await expectNoA11yViolations(page);

    // A search is a flat list, with each resume labelled by what it is for.
    await page.getByLabel("Search resumes").fill("Lead Engineer");
    const flat = page.getByRole("region", { name: "Resumes" }).getByRole("listitem");
    await expect(flat).toHaveCount(2);
    await expect(flat.first()).toContainText("Tailored for Lead Engineer · Contoso");
    await expect(page.getByRole("heading", { name: "Tailored for jobs" })).toHaveCount(0);

    await page.setViewportSize({ width: 390, height: 800 });
    await page.getByLabel("Search resumes").fill("");
    await expect(page.getByRole("heading", { name: "Tailored for jobs" })).toBeVisible();
    await expectNoA11yViolations(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  });
});
