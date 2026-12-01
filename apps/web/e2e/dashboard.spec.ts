import { expect, test } from "@playwright/test";
import { createResume, expectNoA11yViolations, row, unique } from "./helpers";

test.describe("Resume library", () => {
  test("create dialog validates, creates once and opens the editor", async ({ page }) => {
    const name = unique("Senior Engineer");
    let posts = 0;
    page.on("request", (r) => {
      if (r.method() === "POST" && r.url().endsWith("/api/v1/resumes")) posts++;
    });

    await page.goto("/resumes");
    await page.getByRole("link", { name: "+ New resume" }).first().click();
    await expect(page).toHaveURL(/\/resumes\/new$/);

    const dialog = page.getByRole("dialog", { name: "Create resume" });
    const nameInput = dialog.getByLabel("Resume name");
    await expect(nameInput).toHaveValue("Untitled resume");
    await expect(nameInput).toBeFocused();
    await expect(dialog.getByRole("radio", { name: /Existing resume/ })).toBeDisabled();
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

    await expect(page).toHaveURL(/\/resumes\/[0-9a-f-]{36}\/edit$/);

    // Double click produced exactly one resume.
    await page.goto("/resumes");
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

    await page.goto("/resumes");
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
    await row(page, alpha).first().getByRole("button", { name: /^Duplicate/ }).click();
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

    // Permanent delete is only offered for archived resumes and needs confirmation.
    await row(page, renamed).getByRole("button", { name: /More actions/ }).click();
    await expect(page.getByRole("menuitem", { name: /Delete permanently/ })).toHaveCount(0);
    await page.getByRole("menuitem", { name: "Archive" }).click();
    await page.getByRole("button", { name: "Archived" }).click();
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
  });

  test("shows empty, filtered-empty, error and retry states", async ({ page }) => {
    // First-run empty state.
    await page.route("**/api/v1/resumes?*", (route) =>
      route.fulfill({ json: { items: [], page: 1, pageSize: 20, total: 0 } }),
    );
    await page.goto("/resumes");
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
    await page.goto("/resumes");
    await expect(page.getByRole("heading", { name: "My resumes" })).toBeVisible();
    await expect(page.locator(".resume-row").first()).toBeVisible();
    await expectNoA11yViolations(page);

    await page.goto("/resumes/new");
    await expect(page.getByRole("dialog", { name: "Create resume" })).toBeVisible();
    await expect(page.getByRole("radio", { name: /Compact ATS/ })).toBeVisible();
    await expectNoA11yViolations(page);

    await page.goto("/settings");
    await expectNoA11yViolations(page);
  });
});
