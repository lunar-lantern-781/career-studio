import { expect, test, type APIRequestContext, type Page } from "./fixtures";
import { expectNoA11yViolations, unique } from "./helpers";
import { PATH, jobTab } from "./routes";

// Sprint 04: change the wording of a suggested point in place, before the resume is made. The test API has no AI key, so its own proposals only
// reorder skills (nothing to edit): the proposal and the apply call are stood in for here. What the server does with `edits` is tested
// against the real server in the backend suite; here it is what the person sees and what the page sends. The resume the stood-in apply
// "makes" is a real resume, so the preview is the real preview.
const headers = { "X-CareerStudio-Client": "web" };
const DESCRIPTION = "Senior Backend Engineer for a banking client.\nRequirements: C#, ASP.NET Core and SQL Server.";
const created: string[] = [];
const resumes: string[] = [];
test.afterEach(async ({ request }) => {
  for (const id of created.splice(0)) await request.delete(`/api/v1/positions/${id}`, { headers });
  for (const id of resumes.splice(0)) await request.delete(`/api/v1/resumes/${id}?active=true`, { headers });
});

const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });
const TID = "00000000-0000-7000-8000-00000000f100";
const change = (id: string, type: string, where: string, before: string, after: string, extra: object = {}) => ({ id, type, where, before, after, reason: "The job asks for it.", decision: null, ...extra });
const SUGGESTED_1 = "Led the move of 14 services to containers on Azure.";
const SUGGESTED_2 = "Backend engineer who ships payments systems.";
const proposal = () => ({
  id: TID, status: "proposed", method: "basic", model: null, createdAt: new Date().toISOString(), droppedCount: 0, tailoredResume: null, warnings: [],
  changes: [change("chg_1", "rewrite_bullet", "Northwind", "Moved services to containers.", SUGGESTED_1), change("chg_2", "rewrite_summary", "Summary", "Engineer.", SUGGESTED_2), change("chg_3", "reorder_skills", "Skills", "C#, SQL", "SQL, C#")],
});

async function setUp(page: Page, request: APIRequestContext, opts: { applyStatus?: number; newPoint?: boolean; perRow?: boolean } = {}) {
  const made = await request.post("/api/v1/positions", { headers, data: { title: unique("Edit role"), clientName: "Contoso Bank", description: DESCRIPTION } });
  const id = ((await made.json()) as { id: string }).id;
  created.push(id);
  // The resume the stood-in apply "makes": a real one that already holds the person's wording.
  const resume = await request.post("/api/v1/resumes", { headers, data: { name: unique("Edited resume") } });
  const resumeId = ((await resume.json()) as { id: string }).id;
  resumes.push(resumeId);
  const base = proposal();
  if (opts.newPoint) base.changes.push(change("chg_4", "add_bullet", "Fabrikam", "", "Built an event pipeline on Azure Event Hubs.", { forNewPoints: false }));
  const sent: { accepted: string[]; edits?: Record<string, string> }[] = [];
  let applied = false;
  const result = (edits: Record<string, string> = {}) => ({
    ...base, status: "applied", tailoredResume: { id: resumeId, name: "Edited resume" },
    changes: base.changes.map((c) => ({ ...c, decision: "accepted", ...(edits[c.id] ? { after: edits[c.id], edited: true, suggested: c.after } : {}) })),
  });
  let last: ReturnType<typeof result> | null = null;
  await page.route(`**/api/v1/positions/${id}/tailoring`, (route) => (route.request().method() === "GET" ? route.fulfill(json({ tailoring: applied ? last : base, aiEnabled: false })) : route.continue()));
  await page.route(`**/api/v1/positions/${id}/tailoring/*/apply`, (route) => {
    const body = route.request().postDataJSON() as { accepted: string[]; edits?: Record<string, string> };
    sent.push(body);
    if (opts.perRow) return route.fulfill({ status: 422, contentType: "application/problem+json", body: JSON.stringify({ status: 422, code: "validation_failed", title: "Validation failed", detail: "Check the wording.", errors: { "edits.chg_2": ["The summary can be at most 4000 characters."] } }) });
    if (opts.applyStatus === 422) return route.fulfill({ status: 422, contentType: "application/problem+json", body: JSON.stringify({ status: 422, code: "validation_failed", title: "Validation failed", detail: "That wording is not allowed.", errors: { edits: ["A point can be at most 1000 characters."] } }) });
    last = result(body.edits);
    applied = true;
    return route.fulfill(json(last));
  });
  await page.goto(PATH.job(id, "resume"));
  await expect(jobTab(page, "resume")).toHaveAttribute("aria-selected", "true");
  return { id, resumeId, sent };
}
const editBtn = (page: Page, where: string) => page.getByRole("button", { name: new RegExp(`^Edit this point at ${where}`) });
const row = (page: Page, text: string) => page.getByRole("listitem").filter({ hasText: text }).first();

test.describe("Edit a suggested point in place", () => {
  test.beforeEach(() => test.slow());

  test("only wording can be edited: a reworded point and the summary have Edit, the skills order does not", async ({ page, request }) => {
    await setUp(page, request);
    await expect(editBtn(page, "Northwind")).toBeVisible();
    await expect(editBtn(page, "Summary")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Edit this point/ })).toHaveCount(2); // the skills order (a third change) has none
  });

  test("edit, save, create: the page sends the wording for the ticked change, the row says Edited, and the made resume shows it", async ({ page, request }) => {
    const { sent, resumeId } = await setUp(page, request);
    // The resume the stood-in apply makes holds the person's wording (checked below in its preview).
    const got = await request.get(`/api/v1/resumes/${resumeId}`);
    const body = (await got.json()) as { name: string; content: { sections: unknown[]; contact: Record<string, string> }; design: unknown };
    body.content.contact.fullName = "Avery Example";
    body.content.sections = [{ id: "sec_exp", type: "experience", title: "Experience", visible: true, entries: [{ id: "ent_1", fields: { employer: "Northwind", title: "Lead Engineer" }, bullets: [{ id: "b1", text: "Led the move of 14 services, my own wording." }] }] }];
    expect((await request.put(`/api/v1/resumes/${resumeId}`, { headers: { ...headers, "If-Match": got.headers()["etag"]! }, data: { name: body.name, content: body.content, design: body.design } })).ok()).toBeTruthy();

    // Unticked first: saving an edit ticks the change.
    await page.getByRole("checkbox", { name: /^Use this change: Reworded bullet point · Northwind/ }).uncheck();
    await editBtn(page, "Northwind").click();
    const box = page.getByLabel("Your wording at Northwind");
    await expect(box).toBeFocused();
    await expect(box).toHaveValue(SUGGESTED_1);
    await box.fill("Led the move of 14 services, my own wording.");
    await page.getByTestId("edit-save-chg_1").click();
    await expect(editBtn(page, "Northwind")).toBeFocused(); // focus returns to the button
    await expect(page.getByTestId("edited-chg_1")).toHaveText("Edited");
    await expect(page.getByRole("checkbox", { name: /^Use this change: Reworded bullet point · Northwind/ })).toBeChecked();
    await expect(page.getByText("Led the move of 14 services, my own wording.").first()).toBeVisible();
    expect(sent).toHaveLength(0); // nothing is sent until Create

    await page.getByRole("button", { name: "Create and preview" }).click();
    await expect(page.getByText("Tailored resume created", { exact: false }).first()).toBeVisible();
    expect(sent).toHaveLength(1);
    expect(sent[0]!.accepted.sort()).toEqual(["chg_1", "chg_2", "chg_3"]);
    expect(sent[0]!.edits).toEqual({ chg_1: "Led the move of 14 services, my own wording." }); // only the edited, ticked change
    // After the resume is made, the used list still says Edited, and the preview is of the resume that holds the wording.
    await expect(page.getByTestId("edited-chg_1")).toHaveText("Edited");
    await expect(page.getByRole("region", { name: "Preview of the tailored resume" }).getByText("Led the move of 14 services, my own wording.")).toBeVisible();
    // Adjust lists it as Edited too, and offers no editing there.
    await page.getByTestId("adjust-open").click();
    await expect(page.getByTestId("edited-chg_1")).toHaveText("Edited");
    await expect(page.getByRole("button", { name: /^Edit this point/ })).toHaveCount(0);
  });

  test("a new point can be edited too: edit it, cancel another edit, create; the page sends the wording and the point is answered", async ({ page, request }) => {
    const { sent } = await setUp(page, request, { newPoint: true });
    await expect(page.getByRole("button", { name: /^Edit this point/ })).toHaveCount(3);
    await editBtn(page, "Fabrikam").click();
    await page.getByLabel("Your wording at Fabrikam").fill("Built an event pipeline of my own design.");
    await page.getByTestId("edit-save-chg_4").click();
    await expect(page.getByTestId("edited-chg_4")).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: "Edited. Your wording is used for this point at Fabrikam." })).toBeAttached();
    // A second edit is begun and cancelled: the suggestion stays.
    await editBtn(page, "Northwind").click();
    await page.getByLabel("Your wording at Northwind").fill("Dropped.");
    await page.getByTestId("edit-cancel-chg_1").click();
    await expect(page.getByTestId("edited-chg_1")).toHaveCount(0);
    await page.getByRole("button", { name: "Create and preview" }).click();
    await expect(page.getByText("Tailored resume created", { exact: false }).first()).toBeVisible();
    expect(sent[0]!.edits).toEqual({ chg_4: "Built an event pipeline of my own design." });
    await expect(page.getByTestId("edited-chg_4")).toHaveText("Edited");
  });

  test("Cancel and Esc leave the suggestion", async ({ page, request }) => {
    await setUp(page, request);
    await editBtn(page, "Northwind").click();
    await page.getByLabel("Your wording at Northwind").fill("Something else entirely.");
    await page.getByTestId("edit-cancel-chg_1").click();
    await expect(editBtn(page, "Northwind")).toBeFocused();
    await expect(page.getByTestId("edited-chg_1")).toHaveCount(0);
    await expect(page.getByText("Something else entirely.")).toHaveCount(0);
    await editBtn(page, "Northwind").click();
    await page.getByLabel("Your wording at Northwind").fill("Another try.");
    await page.keyboard.press("Escape");
    await expect(page.getByLabel("Your wording at Northwind")).toHaveCount(0);
    await expect(editBtn(page, "Northwind")).toBeFocused();
    await expect(page.getByTestId("edited-chg_1")).toHaveCount(0);
  });

  test("'Use the suggestion' goes back to what was suggested, and Create then sends no wording", async ({ page, request }) => {
    const { sent } = await setUp(page, request);
    await editBtn(page, "Summary").click();
    await page.getByLabel("Your wording at Summary").fill("My own summary.");
    await page.getByTestId("edit-save-chg_2").click();
    await expect(page.getByTestId("edited-chg_2")).toBeVisible();
    await page.getByTestId("revert-chg_2").click();
    await expect(page.getByTestId("edited-chg_2")).toHaveCount(0);
    await expect(page.getByTestId("revert-chg_2")).toHaveCount(0);
    await page.getByRole("button", { name: "Create and preview" }).click();
    await expect(page.getByText("Tailored resume created", { exact: false }).first()).toBeVisible();
    expect(sent[0]!.edits).toBeUndefined();
  });

  test("an empty wording is refused with the reason, and one that is too long too", async ({ page, request }) => {
    await setUp(page, request);
    await editBtn(page, "Northwind").click();
    const box = page.getByLabel("Your wording at Northwind");
    await box.fill("   ");
    await page.getByTestId("edit-save-chg_1").click();
    await expect(page.getByRole("alert").filter({ hasText: "Write the wording" })).toBeVisible();
    await expect(box).toHaveAttribute("aria-invalid", "true");
    await expect(box).toHaveAttribute("aria-describedby", /-error$/); // the reason is read with the box, not only announced once
    await expect(page.getByTestId("edited-chg_1")).toHaveCount(0);
    await box.fill("x".repeat(901));
    await expect(page.getByTestId("edit-counter")).toContainText("901 of 1,000 characters");
    await box.fill("x".repeat(1001));
    await page.getByTestId("edit-save-chg_1").click();
    await expect(page.getByRole("alert").filter({ hasText: "1 characters too long" })).toBeVisible();
    await box.fill("Short again.");
    await page.getByTestId("edit-save-chg_1").click();
    await expect(page.getByTestId("edited-chg_1")).toBeVisible();
  });

  test("a wording the server refuses is said on its row, and the proposal stays", async ({ page, request }) => {
    await setUp(page, request, { applyStatus: 422 });
    await editBtn(page, "Northwind").click();
    await page.getByLabel("Your wording at Northwind").fill("A wording the server will refuse.");
    await page.getByTestId("edit-save-chg_1").click();
    await page.getByRole("button", { name: "Create and preview" }).click();
    await expect(page.getByRole("listitem").filter({ hasText: "Reworded bullet point" }).getByRole("alert").filter({ hasText: "A point can be at most 1000 characters." })).toBeVisible();
    await expect(page.getByTestId("edited-chg_1")).toBeVisible(); // the edit is still there to change
    await expect(page.getByRole("button", { name: "Create and preview" })).toBeVisible();
  });

  test("each refused wording is said on its own row only", async ({ page, request }) => {
    await setUp(page, request, { perRow: true });
    for (const [where, id] of [["Northwind", "chg_1"], ["Summary", "chg_2"]] as const) {
      await editBtn(page, where).click();
      await page.getByLabel(`Your wording at ${where}`).fill(`My wording for ${where}.`);
      await page.getByTestId(`edit-save-${id}`).click();
    }
    await page.getByRole("button", { name: "Create and preview" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "The summary can be at most 4000 characters." })).toHaveCount(1);
    await expect(page.getByRole("listitem").filter({ hasText: "Reworded summary" }).getByRole("alert").filter({ hasText: "4000 characters" })).toBeVisible();
    await expect(page.getByRole("listitem").filter({ hasText: "Reworded bullet point" }).getByRole("alert").filter({ hasText: "4000 characters" })).toHaveCount(0);
  });

  for (const mode of ["light", "dark"] as const) {
    for (const [label, size] of [["desktop", { width: 1360, height: 900 }], ["phone", { width: 390, height: 844 }]] as const) {
      test(`axe, with an editor open: ${mode}, ${label}`, async ({ page, request }) => {
        await page.setViewportSize(size);
        await page.addInitScript((m) => localStorage.setItem("careerstudio:theme", JSON.stringify({ mode: m })), mode);
        await setUp(page, request);
        await editBtn(page, "Northwind").click();
        await expect(page.getByLabel("Your wording at Northwind")).toBeFocused();
        await expectNoA11yViolations(page);
        await page.getByLabel("Your wording at Northwind").fill("My own wording for this point.");
        await page.getByTestId("edit-save-chg_1").click();
        await expect(page.getByTestId("edited-chg_1")).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
        if (label === "phone") for (const b of await page.locator(".rv-edit .btn").all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
        await expectNoA11yViolations(page);
      });
    }
  }
});
