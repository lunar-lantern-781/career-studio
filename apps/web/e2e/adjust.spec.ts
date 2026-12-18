import { expect, test, type APIRequestContext, type Page } from "./fixtures";
import { expectNoA11yViolations, unique } from "./helpers";
import { PATH, jobTab } from "./routes";

// Sprint 03, story 4: points of a tailored resume can be taken out or put back after it is made. The server's adjust call is stood in for
// here (its rules are tested against the real API in the backend tests); what is tested is what the person sees and what the page sends.
const headers = { "X-CareerStudio-Client": "web" };
const DESCRIPTION = "Senior Backend Engineer for a banking client.\nRequirements: C#, ASP.NET Core and SQL Server.";
const created: string[] = [];
test.afterEach(async ({ request }) => {
  for (const id of created.splice(0)) await request.delete(`/api/v1/positions/${id}`, { headers });
});
async function makeJob(request: APIRequestContext) {
  const r = await request.post("/api/v1/positions", { headers, data: { title: unique("Adjust role"), clientName: "Contoso Bank", description: DESCRIPTION } });
  const id = ((await r.json()) as { id: string }).id;
  created.push(id);
  return id;
}
const json = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
const TAILORED = { id: "00000000-0000-7000-8000-00000000f001", name: "Avery Example, tailored for Contoso" };
const WHERE = ["Northwind", "Fabrikam", "Contoso"];
const change = (n: number, accepted: boolean) => ({ id: `chg_${n}`, type: "rewrite_bullet", where: WHERE[n - 1], before: `Old ${n}`, after: `New wording ${n}`, reason: "The job asks for it.", decision: accepted ? "accepted" : "rejected" });
type Setup = { accepted: boolean[]; put: (body: { accepted: string[] }) => { kept?: { id: string; reason: string }[]; reconciled?: string[]; hold?: boolean } };

/** The tailoring as the server holds it; the adjust call updates it the way the real one does, apart from what `put` says is kept. */
async function standIn(page: Page, id: string, setup: Setup) {
  const state = { accepted: [...setup.accepted] };
  const tailoring = () => ({
    id: "00000000-0000-7000-8000-00000000f100", status: "applied", method: "basic", model: null, createdAt: new Date().toISOString(),
    changes: state.accepted.map((a, i) => change(i + 1, a)), droppedCount: 0, tailoredResume: TAILORED, warnings: [],
  });
  const calls: string[][] = [];
  await page.route(`**/api/v1/positions/${id}/tailoring`, (route) => (route.request().method() === "GET" ? route.fulfill(json({ tailoring: tailoring(), aiEnabled: false })) : route.continue()));
  await page.route(`**/api/v1/positions/${id}/tailoring/*/decisions`, (route) => {
    const body = route.request().postDataJSON() as { accepted: string[] };
    calls.push(body.accepted);
    const out = setup.put(body);
    const before = [...state.accepted];
    const kept = out.kept ?? [];
    const next = state.accepted.map((_, i) => body.accepted.includes(`chg_${i + 1}`) || kept.some((k) => k.id === `chg_${i + 1}`) ? (kept.some((k) => k.id === `chg_${i + 1}`) ? before[i]! : true) : false);
    const flipped = next.map((n, i) => (n !== before[i] ? `chg_${i + 1}` : "")).filter(Boolean);
    state.accepted = next;
    return route.fulfill(json({ tailoring: tailoring(), changed: flipped, kept, reconciled: out.reconciled ?? [], revisionId: flipped.length ? "00000000-0000-7000-8000-00000000f200" : null }));
  });
  return calls;
}
const open = async (page: Page, id: string) => {
  await page.goto(PATH.job(id, "resume"));
  await page.getByTestId("adjust-open").click();
  await expect(page.getByTestId("adjust-save")).toBeVisible();
};
const box = (page: Page, n: number) => page.getByRole("checkbox", { name: `Use this change: Reworded bullet point · ${WHERE[n - 1]}` });

test.describe("Adjust the changes used", () => {
  test.beforeEach(() => test.slow());

  test("untick a point and save, then tick it back: the count follows and the server is sent the whole set", async ({ page, request }) => {
    const id = await makeJob(request);
    const calls = await standIn(page, id, { accepted: [true, true, false], put: () => ({}) });
    // (Changed on purpose, Sprint 04: the Adjust entry is in the Resume tab; the Resume block it used to be in is gone.)
    await page.goto(PATH.job(id, "resume"));
    await expect(jobTab(page, "resume")).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("resume-changes")).toContainText("2 of 3 changes used");
    await page.getByTestId("adjust-open").click();
    // The list is editable, shows what is used, and Save (the one filled button) waits for a change.
    await expect(box(page, 1)).toBeChecked();
    await expect(box(page, 3)).not.toBeChecked();
    const save = page.getByTestId("adjust-save");
    await expect(save).toBeDisabled();
    await expect(save).toHaveClass(/btn-primary/);
    await expect(page.locator(".apply-bar .btn-primary:visible")).toHaveCount(1); // Save is the one filled button of the list
    await box(page, 2).uncheck();
    await expect(page.locator(".apply-bar")).toContainText("1 of 3 used");
    await save.click();
    await expect(page.getByTestId("adjust-result")).toContainText("Saved. 1 of 3 changes used.");
    expect(calls).toEqual([["chg_1"]]);
    await expect(page.getByTestId("resume-changes")).toContainText("1 of 3 changes used");
    // Tick one back (and a point that was not used).
    await page.getByTestId("adjust-open").click();
    await box(page, 2).check();
    await box(page, 3).check();
    await page.getByTestId("adjust-save").click();
    await expect(page.getByTestId("adjust-result")).toContainText("3 of 3 changes used");
    expect(calls[1]!.sort()).toEqual(["chg_1", "chg_2", "chg_3"]);
  });

  test("the Tailor tab's own 'Adjust changes' opens it too, and Cancel leaves nothing changed", async ({ page, request }) => {
    const id = await makeJob(request);
    const calls = await standIn(page, id, { accepted: [true, false, false], put: () => ({}) });
    await page.goto(PATH.job(id, "tailor"));
    await page.getByTestId("adjust-open").click();
    await box(page, 1).uncheck();
    await page.getByTestId("adjust-cancel").click();
    await expect(page.getByTestId("adjust-save")).toHaveCount(0);
    await expect(page.getByTestId("adjust-open")).toBeVisible();
    expect(calls).toEqual([]);
  });

  test("a point edited by hand is kept and said so; a point taken out by hand is marked not used", async ({ page, request }) => {
    const id = await makeJob(request);
    await standIn(page, id, { accepted: [true, true, false], put: () => ({ kept: [{ id: "chg_1", reason: "edited_by_you" }], reconciled: ["chg_2"] }) });
    await open(page, id);
    await box(page, 1).uncheck();
    await box(page, 2).uncheck();
    await page.getByTestId("adjust-save").click();
    await expect(page.getByTestId("adjust-kept")).toContainText("Kept as you edited it: “New wording 1” (Northwind)");
    await expect(page.getByTestId("adjust-reconciled")).toContainText("Marked not used, because you took it out of the resume yourself: “New wording 2” (Fabrikam)");
    // Point 1 stays in use (the server kept it); the count says so.
    await expect(page.getByTestId("adjust-result")).toContainText("1 of 3 changes used");
  });

  test("Undo puts the previous set back after a confirmation, and goes away once used", async ({ page, request }) => {
    const id = await makeJob(request);
    const calls = await standIn(page, id, { accepted: [true, true, false], put: () => ({}) });
    await open(page, id);
    await box(page, 1).uncheck();
    await page.getByTestId("adjust-save").click();
    await expect(page.getByTestId("adjust-result")).toContainText("1 of 3 changes used");
    await page.getByTestId("adjust-undo").click();
    const dialog = page.getByRole("dialog", { name: "Put the resume back?" });
    await expect(dialog).toBeVisible();
    // Cancel is first: nothing is sent until it is confirmed.
    await dialog.getByRole("button", { name: "Cancel" }).click();
    expect(calls).toHaveLength(1);
    await page.getByTestId("adjust-undo").click();
    await dialog.getByRole("button", { name: "Undo the change" }).click();
    await expect(page.getByTestId("adjust-undo")).toHaveCount(0);
    expect(calls[1]!.sort()).toEqual(["chg_1", "chg_2"]);
    await expect(page.getByTestId("resume-changes")).toContainText("2 of 3 changes used");
  });

  test("a refused save says why and keeps the list open", async ({ page, request }) => {
    const id = await makeJob(request);
    await standIn(page, id, { accepted: [true, true, false], put: () => ({}) });
    await page.unroute(`**/api/v1/positions/${id}/tailoring/*/decisions`);
    await page.route(`**/api/v1/positions/${id}/tailoring/*/decisions`, (route) => route.fulfill({ status: 409, contentType: "application/problem+json", json: { status: 409, code: "invalid_state", title: "Conflict", detail: "The resume was deleted." } }));
    await open(page, id);
    await box(page, 1).uncheck();
    await page.getByTestId("adjust-save").click();
    await expect(page.getByRole("alert").filter({ hasText: "The resume was deleted." })).toBeVisible();
    await expect(page.getByTestId("adjust-save")).toBeVisible();
  });

  // Against the real API (the other tests stand the server in): propose and make a resume, adjust, undo, and a hand edit that is kept.
  test("real server: untick and Undo restore the order; a skill added by hand stays", async ({ page, request }) => {
    test.setTimeout(240_000);
    const entry = (id: string, fields: Record<string, string>, bullets: string[]) => ({ id, fields, bullets: bullets.map((text, i) => ({ id: `${id}_b${i}`, text })) });
    const content = {
      schemaVersion: 1,
      contact: { fullName: "Avery Example", email: "avery@example.com", phone: "", location: "", linkedin: "", portfolio: "" },
      sections: [
        { id: "sec_sk", type: "skills", title: "Skills", visible: true, entries: [entry("ent_sk", { name: "Technologies" }, ["Docker", "C#", "SQL Server", "Kubernetes"])] },
        { id: "sec_exp", type: "experience", title: "Experience", visible: true, entries: [entry("ent_1", { employer: "Northwind", title: "Lead Engineer" }, ["Rebuilt the payments ledger."])] },
      ],
    };
    expect((await request.post("/api/v1/profile/base-resume", { headers, data: { content } })).ok()).toBeTruthy();
    const made = await request.post("/api/v1/positions", { headers, data: { title: unique("Real adjust"), clientName: null, description: "We are looking for an engineer.\nRequirements: C#, SQL Server and Kubernetes in production." } });
    const id = ((await made.json()) as { id: string }).id;
    created.push(id);
    const skills = async (resumeId: string) => {
      const r = await request.get(`/api/v1/resumes/${resumeId}`);
      const body = (await r.json()) as { content: { sections: { type: string; entries: { bullets: { text: string }[] }[] }[] } };
      return body.content.sections.find((x) => x.type === "skills")!.entries[0]!.bullets.map((b) => b.text);
    };

    await page.goto(PATH.job(id, "tailor"));
    const panel = page.getByRole("region", { name: "Tailored resume" });
    await panel.getByRole("button", { name: "Propose changes" }).click();
    await panel.getByRole("button", { name: "Create and preview" }).click();
    await expect(panel.getByText("Tailored resume created", { exact: false })).toBeVisible();
    const resumeId = (((await (await request.get(`/api/v1/positions/${id}/tailoring`)).json()) as { tailoring: { tailoredResume: { id: string } } }).tailoring.tailoredResume).id;
    expect(await skills(resumeId)).toEqual(["C#", "SQL Server", "Kubernetes", "Docker"]);

    // Untick the reordering: the skills go back to the order the base resume had.
    await panel.getByTestId("adjust-open").click();
    await page.getByRole("checkbox", { name: /Use this change: Reordered skills/ }).uncheck();
    await page.getByTestId("adjust-save").click();
    await expect(page.getByTestId("adjust-result")).toContainText("0 of 1 change used");
    expect(await skills(resumeId)).toEqual(["Docker", "C#", "SQL Server", "Kubernetes"]);
    // Undo flips back what that save flipped, after a confirmation.
    await page.getByTestId("adjust-undo").click();
    await page.getByRole("dialog", { name: "Put the resume back?" }).getByRole("button", { name: "Undo the change" }).click();
    await expect(page.getByTestId("adjust-undo")).toHaveCount(0);
    await expect.poll(() => skills(resumeId)).toEqual(["C#", "SQL Server", "Kubernetes", "Docker"]);

    // The person adds a skill to that line themselves; adjusting the order leaves their addition alone.
    const got = await request.get(`/api/v1/resumes/${resumeId}`);
    const body = (await got.json()) as { name: string; content: { sections: { type: string; entries: { bullets: { text: string }[] }[] }[] }; design: unknown };
    body.content.sections.find((x) => x.type === "skills")!.entries[0]!.bullets[0]!.text = "C#, SQL Server, Kubernetes, Docker, Terraform";
    expect((await request.put(`/api/v1/resumes/${resumeId}`, { headers: { ...headers, "If-Match": got.headers()["etag"]! }, data: { name: body.name, content: body.content, design: body.design } })).ok()).toBeTruthy();
    await page.reload();
    await jobTab(page, "resume").click();
    await page.getByTestId("adjust-open").click();
    await page.getByRole("checkbox", { name: /Use this change: Reordered skills/ }).uncheck();
    await page.getByTestId("adjust-save").click();
    await expect(page.getByTestId("adjust-result")).toContainText("0 of 1 change used");
    // The order goes back, and the skill the person added is still there: their edit is not overwritten.
    expect((await skills(resumeId)).join(", ")).toContain("Terraform");
    expect((await skills(resumeId)).join(", ").startsWith("Docker")).toBeTruthy();
  });

  for (const mode of ["light", "dark"] as const) {
    for (const [label, size] of [["desktop", { width: 1360, height: 900 }], ["phone", { width: 390, height: 844 }]] as const) {
      test(`axe: adjusting, ${mode}, ${label}`, async ({ page, request }) => {
        await page.setViewportSize(size);
        await page.addInitScript((m) => localStorage.setItem("careerstudio:theme", JSON.stringify({ mode: m })), mode);
        const id = await makeJob(request);
        await standIn(page, id, { accepted: [true, true, false], put: () => ({ kept: [{ id: "chg_1", reason: "edited_by_you" }] }) });
        await page.goto(PATH.job(id, "tailor"));
        await page.getByTestId("adjust-open").click();
        await expect(page.getByTestId("adjust-save")).toBeVisible();
        await page.evaluate(() => window.scrollTo(0, 0));
        await expectNoA11yViolations(page);
        await box(page, 2).uncheck();
        await page.getByTestId("adjust-save").click();
        await expect(page.getByTestId("adjust-result")).toBeVisible();
        if (process.env.LOOK_SHOTS) {
          await page.waitForTimeout(1000);
          await page.screenshot({ path: `${process.env.LOOK_SHOTS}/adjust-result-${label}-${mode}.png` });
        }
        await page.evaluate(() => window.scrollTo(0, 0));
        await expectNoA11yViolations(page);
      });
    }
  }
});
