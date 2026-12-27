import { expect } from "@playwright/test";
import { headers, rec, test } from "./ux";
import { PATH, barLink, meLink } from "../routes";
import { toMe } from "./nav";

// New in Sprint 02: the profile's record tabs. A fresh account (one saved base resume, an empty profile) per test:
//   Journey 6: Fill from my resume (Profile -> Experience -> Fill from my resume -> add what was found).
//   Journey 7: add an experience by hand (required fields only).
//   Journey 8: add a project by hand (name only).
test.use({ storageState: { cookies: [], origins: [] } });

async function fresh(browser: import("@playwright/test").Browser, viewport: { width: number; height: number }, baseURL: string, label: string) {
  const context = await browser.newContext({ viewport, baseURL, hasTouch: viewport.width < 800 });
  const account = { email: `avery.${label}.${Date.now().toString(36)}@example.test`, password: "Correct-horse-9" };
  expect((await context.request.post("/api/v1/auth/register", { headers, data: account })).status()).toBe(200);
  const entry = (id: string, fields: Record<string, string>, bullets: string[]) => ({ id, fields, bullets: bullets.map((text, i) => ({ id: `${id}_b${i}`, text })) });
  const content = {
    schemaVersion: 1,
    contact: { fullName: "Avery Example", email: "avery@example.test", phone: "", location: "Chicago, IL", linkedin: "", portfolio: "" },
    sections: [
      { id: "sec_sk", type: "skills", title: "Skills", visible: true, entries: [entry("ent_sk", { name: "Technologies" }, ["Docker", "C#"])] },
      { id: "sec_exp", type: "experience", title: "Experience", visible: true, entries: [entry("ent_1", { employer: "Northwind", title: "Lead Engineer" }, ["Rebuilt the payments ledger."])] },
    ],
  };
  expect((await context.request.post("/api/v1/profile/base-resume", { headers, data: { content } })).status()).toBe(200);
  // Sprint 04b: Profile opens as the saved-profile view (Edit profile, Fill from my resume, Add an experience at its top) once a profile has been saved, as
  // it has for a person who has been through the first-run set-up; an account that never saved one is shown the edit form on its Resume tab instead.
  const prof = await context.request.get("/api/v1/profile", { headers });
  const put = await context.request.put("/api/v1/profile", { headers: { ...headers, "If-Match": prof.headers()["etag"] ?? "" }, data: { fullName: "Avery Example", currentTitle: "Lead Engineer", targetRole: "Senior Backend Engineer", skills: [], links: { linkedin: "", github: "", portfolio: "", website: "" } } });
  expect(put.ok(), await put.text()).toBeTruthy();
  const page = await context.newPage();
  return { page, context, account };
}
const cleanup = async (c: Awaited<ReturnType<typeof fresh>>) => { await c.context.request.post("/api/v1/auth/delete-account", { headers, data: { password: c.account.password } }).catch(() => undefined); await c.context.close(); };
const tab = (page: import("@playwright/test").Page, name: string) => page.getByRole("tablist", { name: "Parts of your profile" }).getByRole("tab", { name });

test("profile-fill-from-resume", async ({ browser, baseURL }, info) => {
  const c = await fresh(browser, info.project.use.viewport as { width: number; height: number }, baseURL!, "fill");
  const { page } = c;
  const r = rec(page, "profile-fill-from-resume");
  try {
    await r.run(async () => {
      await page.goto(PATH.today);
      await r.screen("Home (signed in)", meLink(page).or(barLink(page, "me")).first());
      await toMe(r, page, PATH.profile, "Profile");
      await r.screen("Profile (view)", page.getByRole("button", { name: "Edit profile" }));
      // Sprint 04b: Fill from my resume is at the top of Profile (it used to be under the Experience tab).
      await r.click(page.getByTestId("profile-fill"), "Fill from my resume");
      await expect(page.getByTestId("records-review")).toBeVisible();
      await r.screen("Fill review (what the resume holds)", page.getByTestId("fill-apply"));
      await r.click(page.getByTestId("fill-apply"), "Add what was found");
      await expect(page.getByTestId("fill-done")).toContainText("Added");
      r.firstValue();
      await r.screen("Fill done", page.getByTestId("fill-done"));
    });
  } finally { await cleanup(c); }
});

test("profile-add-experience", async ({ browser, baseURL }, info) => {
  const c = await fresh(browser, info.project.use.viewport as { width: number; height: number }, baseURL!, "exp");
  const { page } = c;
  const r = rec(page, "profile-add-experience");
  try {
    await r.run(async () => {
      await page.goto(PATH.today);
      await toMe(r, page, PATH.profile, "Profile");
      await r.screen("Profile (view)", page.getByRole("button", { name: "Edit profile" }));
      // Sprint 04b: Add an experience is at the top of Profile, and opens the form on the Experience tab.
      await r.click(page.getByTestId("profile-add-experience"), "Add an experience");
      const f = page.getByTestId("experience-form");
      await expect(f).toBeVisible();
      await r.screen("Add job form", f.getByLabel("Employer"), page.getByTestId("experience-save"));
      await r.type(f.getByLabel("Employer"), "Contoso Bank", "employer");
      await r.type(f.getByLabel("Job title"), "Platform Engineer", "job title");
      await r.select(f.getByLabel("Start month"), "03", "start month");
      await r.type(f.getByLabel("Start year"), "2022", "start year");
      await r.screen("Add job form, filled", page.getByTestId("experience-save"));
      await r.click(page.getByTestId("experience-save"), "Save");
      await expect(page.getByTestId("experience-row")).toContainText("Platform Engineer, Contoso Bank");
      r.firstValue();
      await r.screen("Experience list with the new job", page.getByTestId("add-experience"));
    });
  } finally { await cleanup(c); }
});

test("profile-add-project", async ({ browser, baseURL }, info) => {
  const c = await fresh(browser, info.project.use.viewport as { width: number; height: number }, baseURL!, "prj");
  const { page } = c;
  const r = rec(page, "profile-add-project");
  try {
    await r.run(async () => {
      await page.goto(PATH.today);
      await toMe(r, page, PATH.profile, "Profile");
      await r.screen("Profile (view)", tab(page, "Projects"));
      await r.click(tab(page, "Projects"), "tab Projects");
      await r.click(page.getByTestId("add-projects"), "Add project");
      const f = page.getByTestId("projects-form");
      await expect(f).toBeVisible();
      await r.screen("Add project form", f.getByLabel("Project name"), page.getByTestId("projects-save"));
      await r.type(f.getByLabel("Project name"), "Invoice tool", "project name");
      // Sprint 03: Type defaults to Personal, so it is left alone.
      await r.screen("Add project form, filled", page.getByTestId("projects-save"));
      await r.click(page.getByTestId("projects-save"), "Save");
      await expect(page.getByTestId("projects-row")).toContainText("Invoice tool");
      r.firstValue();
      await r.screen("Projects list with the new project", page.getByTestId("add-projects"));
    });
  } finally { await cleanup(c); }
});
