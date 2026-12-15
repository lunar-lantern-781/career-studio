import { expect, test } from "@playwright/test";
import { Audit, headers, standInMail, standInRealTailoring } from "./audit";
import { listing, standInJobSearch, standInPostings, standInPrep, DESCRIPTION } from "./ux";

// Sprint 02 flow audit: each flow is walked as a signed-in person would, at 1440x900 and 390x844.
const ids = async (page: import("@playwright/test").Page) => {
  const items = ((await (await page.request.get("/api/v1/positions", { headers })).json()) as { items: { id: string; title: string }[] }).items;
  return Object.fromEntries(items.map((p) => [p.title, p.id])) as Record<string, string>;
};
const card = async (a: Audit, page: import("@playwright/test").Page, n: number) => {
  const link = page.getByRole("list", { name: "Jobs found" }).locator("a.row-main").nth(n);
  await expect(link).toBeVisible();
  await page.waitForTimeout(1200);
  await a.click(link, "open the listing");
  await page.waitForURL(/\/find-jobs\/[^/]+$/, { timeout: 6000 }).catch(async () => { await link.click(); await page.waitForURL(/\/find-jobs\/[^/]+$/, { timeout: 8000 }); });
};
const nav = (page: import("@playwright/test").Page, name: string) => page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name, exact: true });

test("F1 Find jobs: card, listing, tailor, prepare, apply", async ({ page }) => {
  const a = new Audit(page, "f1-find-jobs");
  await standInJobSearch(page, [listing("f1"), listing("f2", { title: "Platform Engineer", company: "Fabrikam" })]);
  await standInRealTailoring(page); await standInPrep(page); await standInPostings(page);
  await a.step("results", async () => { await page.goto("/home"); await a.click(nav(page, "Find jobs"), "nav"); a.navigated(); await expect(page.getByRole("list", { name: "Jobs found" })).toBeVisible(); await page.waitForTimeout(1500); await a.mark("Find jobs results"); });
  await a.step("listing", async () => { await card(a, page, 0); a.navigated(); await expect(page.getByRole("button", { name: "Tailor my resume", exact: true })).toBeVisible(); await a.mark("Listing page"); });
  await a.step("back from listing", async () => { const to = await a.backArrow("listing"); await a.mark("After back from listing: are the results still there?", `lands ${to}`); });
  await a.step("tailor", async () => {
    await card(a, page, 0); a.navigated();
    await a.click(page.getByRole("button", { name: "Tailor my resume", exact: true }), "Tailor my resume (listing)"); a.navigated();
    await expect(page.getByLabel("Job title")).not.toHaveValue("");
    await a.mark("Tailor form (My jobs, panel open)");
    await a.click(page.getByRole("button", { name: "Tailor my resume" }), "Tailor my resume (form)");
    await expect(page.getByRole("group", { name: "Proposed changes" })).toBeVisible({ timeout: 30_000 });
    await a.mark("Job page, proposed changes");
  });
  await a.step("apply", async () => {
    await a.click(page.getByRole("region", { name: "Tailored resume" }).getByRole("button", { name: "Create and preview" }), "Create and preview");
    await expect(page.getByRole("link", { name: /Tailored resume/ }).first()).toBeVisible({ timeout: 20_000 });
    await a.mark("Job page, tailored resume made (preview, download, edit?)");
  });
  await a.step("resume", async () => {
    const jobUrl = page.url();
    await a.click(page.locator("a[href^='/resumes/']").first(), "open tailored resume"); a.navigated();
    await a.mark("Resume opened from job page");
    const to = await a.backArrow("resume opened from the job");
    await a.mark("After back from resume", `lands ${to}; job was ${jobUrl.replace(/^https?:\/\/[^/]+/, "")}`);
    if (to === "none" || !/\/jobs\//.test(to)) { await page.goto(jobUrl); }
  });
  await a.step("browser back after resume", async () => {
    const jobUrl = page.url();
    await page.locator("a[href^='/resumes/']").first().click();
    await page.waitForTimeout(800);
    await a.browserBack("resume");
    void jobUrl;
  });
  await a.step("prepare", async () => {
    await page.goto("/home"); await nav(page, "Find jobs").click(); await expect(page.getByRole("list", { name: "Jobs found" })).toBeVisible();
    await card(a, page, 1); a.navigated();
    await a.click(page.getByRole("button", { name: /^(Prepare for the interview|See my interview preparation)$/ }), "Prepare for the interview"); a.navigated();
    await expect(page.getByRole("heading", { name: "Your preparation" })).toBeVisible({ timeout: 30_000 });
    await a.mark("Prepare from listing: job page, Interview prep tab");
    const to = await a.backArrow("prep from listing");
    await a.mark("After back from prepare", `lands ${to}`);
  });
  a.save();
});

test("F2 Job emails: new email job, add, prepare, open the job, reply", async ({ page }) => {
  const a = new Audit(page, "f2-job-emails");
  const all = await ids(page);
  await standInMail(page, all["Platform Engineer"]!);
  await standInRealTailoring(page); await standInPostings(page);
  await a.step("find the page", async () => {
    await page.goto("/home"); await a.mark("Home: is Job emails visible?");
    await a.click(nav(page, "My jobs"), "nav My jobs"); a.navigated();
    await a.mark("My jobs: link to Job emails");
    await a.click(page.getByRole("link", { name: "From your email" }), "From your email"); a.navigated();
    await expect(page.getByRole("heading", { level: 1, name: "Job emails" })).toBeVisible();
    await a.mark("Job emails page (Check button, Promotions switch)");
    const sizes = await page.evaluate(() => {
      const box = (e: Element | null | undefined) => { if (!e) return null; const r = e.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), area: Math.round(r.width * r.height) }; };
      const btn = [...document.querySelectorAll("main button")].find((b) => /Check my email now/.test(b.textContent ?? ""));
      const promo = document.querySelector(".mail-promo");
      const head = document.querySelector("main .head-actions");
      const font = btn ? getComputedStyle(btn).fontSize : "";
      const vh = window.innerHeight;
      const heading = document.querySelector("main .page-head")?.getBoundingClientRect();
      const firstLead = document.querySelector(".lead")?.getBoundingClientRect();
      return { btn: box(btn), promo: box(promo), head: box(head), font, pageHead: heading ? { h: Math.round(heading.height) } : null, firstLeadTop: firstLead ? Math.round(firstLead.top) : null, vh };
    });
    await a.mark("Sizes", JSON.stringify(sizes));
  });
  await a.step("add", async () => {
    await a.mark("Job emails with one new lead (row actions)");
    await a.click(page.getByRole("button", { name: /Add to My jobs/ }), "Add to My jobs");
    await a.mark("After Add to My jobs: the row leaves the New list");
    await a.click(page.getByRole("button", { name: /already dealt with/ }), "Show the 1 already dealt with");
    await expect(page.getByRole("link", { name: /Open the job/ })).toBeVisible();
    await a.mark("Folded list opened: Open the job is here (stays on Job emails)");
  });
  await a.step("prepare", async () => {
    await a.click(page.getByRole("button", { name: /Prepare a reply/ }), "Prepare a reply");
    await expect(page.getByRole("group", { name: /The reply prepared for/ })).toBeVisible();
    await a.mark("After Prepare a reply (stays on Job emails; 'See the reply' link)");
  });
  await a.step("see the reply", async () => {
    await a.click(page.getByRole("link", { name: /See the reply/ }), "See the reply"); a.navigated();
    await a.mark("Job page, Reply tab (from See the reply)");
    const to = await a.backArrow("job opened from Job emails");
    await a.mark("After back from the job (came from Job emails)", `lands ${to}`);
  });
  await a.step("open the job", async () => {
    await page.goto("/job-emails");
    await page.getByRole("button", { name: /already dealt with/ }).click();
    await a.click(page.getByRole("link", { name: /Open the job/ }), "Open the job"); a.navigated();
    await a.mark("Job page from Open the job (#tailor)");
    await a.click(page.getByRole("button", { name: "Reply to the recruiter" }), "Reply to the recruiter");
    await a.mark("Reply tab after 'Reply to the recruiter' (same page, tab switch)");
  });
  a.save();
});

test("F3 Pasted job: Tailor panel, result, job page, resume, edit, back", async ({ page }) => {
  const a = new Audit(page, "f3-pasted-job");
  await standInRealTailoring(page); await standInPostings(page);
  const title = `Backend Engineer ${Date.now().toString(36)}`;
  await a.step("panel", async () => {
    await page.goto("/home"); await a.click(nav(page, "My jobs"), "nav My jobs"); a.navigated();
    await a.mark("My jobs history");
    await a.click(page.getByRole("button", { name: "Tailor a resume" }), "Tailor a resume");
    await a.mark("Tailor panel open");
    await a.type(page.getByLabel("Job title"), title);
    await a.type(page.getByLabel(/Job description|Paste/).first(), DESCRIPTION);
    await a.mark("Tailor panel filled");
    await a.click(page.getByRole("button", { name: "Tailor my resume" }), "Tailor my resume"); a.navigated();
    await expect(page.getByRole("group", { name: "Proposed changes" })).toBeVisible({ timeout: 30_000 });
    await a.mark("Job page with proposed changes");
  });
  await a.step("apply", async () => {
    await a.click(page.getByRole("region", { name: "Tailored resume" }).getByRole("button", { name: "Create and preview" }), "Create and preview");
    await expect(page.getByRole("link", { name: /Tailored resume/ }).first()).toBeVisible({ timeout: 20_000 });
    await a.mark("Tailored resume made: what can the person do here?");
    const labels = await page.getByRole("region", { name: "Tailored resume" }).locator("button, a").allInnerTexts();
    await a.mark("Controls in the tailoring region after apply", labels.map((l) => l.trim().replace(/\s+/g, " ")).filter(Boolean).join(" | "));
  });
  await a.step("edit", async () => {
    const job = page.url();
    await a.click(page.locator("a[href$='/edit']").first(), "tailored resume name link (opens editor)"); a.navigated();
    await a.mark("Resume editor opened from the job's notice");
    const to = await a.backArrow("editor opened from job");
    await a.mark("After back from the editor", `lands ${to}; job was ${job.replace(/^https?:\/\/[^/]+/, "")}`);
    if (!/\/jobs\//.test(to)) { await page.goto(job); }
    await a.browserBack("after going via the back arrow (history check)");
  });
  a.save();
});

test("F4 Home: New for you and Needs you", async ({ page }) => {
  const a = new Audit(page, "f4-home");
  const all = await ids(page);
  await page.request.put(`/api/v1/positions/${all["Platform Engineer"]}/stage`, { headers, data: { stage: "interviewing" } });
  const contact = (await (await page.request.post("/api/v1/network/contacts", { headers, data: { name: "Dana Lee", title: "Recruiter", company: "Fabrikam Robotics", kind: "job_contact", email: "dana@fabrikam.example" } })).json()) as { id: string };
  await page.request.post(`/api/v1/network/contacts/${contact.id}/reminders`, { headers, data: { dueAt: new Date().toISOString(), note: "Ask about the interview date." } });
  await standInJobSearch(page, [listing("h1"), listing("h2", { title: "Platform Engineer", company: "Fabrikam" })]);
  await page.route("**/api/v1/job-search/latest", (r) => r.fulfill({ json: { configured: true, canSearch: true, items: [listing("h1"), listing("h2", { title: "Platform Engineer", company: "Fabrikam" })], fetchedAt: new Date().toISOString(), searchesLeftToday: 15, total: 14 } }));
  await standInRealTailoring(page); await standInPrep(page);
  await a.step("home", async () => { await page.goto("/home"); await expect(page.getByRole("heading", { name: /Needs you|things? needs? you/i }).first()).toBeVisible({ timeout: 15000 }); await a.mark("Home: Needs you and New for you"); });
  const needRows = () => page.locator("a.row-main[href^='/jobs/'], a.row-main[href^='/network']");
  await a.step("needs: interviewing", async () => {
    await a.click(needRows().filter({ hasText: /Interviewing/ }), "Needs you: Interviewing item"); a.navigated();
    await a.mark("Needs you -> interviewing job");
    const to = await a.backArrow("job opened from Needs you");
    await a.mark("After back from the job", `lands ${to}`);
  });
  await a.step("needs: reminder", async () => {
    await page.goto("/home");
    await a.click(page.locator("a.row-main[href^='/network']").first(), "Needs you: follow-up"); a.navigated();
    await a.mark("Needs you -> follow-up (Network contact)");
    const to = await a.backArrow("network opened from Needs you");
    await a.mark("After back from Network", `lands ${to}`);
  });
  await a.step("needs: untailored", async () => {
    await page.goto("/home");
    const row = page.locator("a.row-main[href^='/jobs/']").filter({ hasText: /no tailored resume/ }).first();
    await a.click(row, "Needs you: saved job, 'Tailor my resume'"); a.navigated();
    await a.mark("Needs you -> saved job (which tab opens?)", `active tab: ${await page.getByRole("tablist", { name: "Parts of this job" }).locator("[aria-selected=true]").innerText().catch(() => "?")}`);
    const to = await a.backArrow("job opened from Needs you (saved)");
    await a.mark("After back", `lands ${to}`);
  });
  await a.step("new for you", async () => {
    await page.goto("/home");
    if (page.viewportSize()!.width < 800) await page.getByRole("tab", { name: /New for you/ }).click();
    await a.click(page.locator("a[href^='/find-jobs/']").first(), "New for you: listing"); a.navigated();
    await a.mark("New for you -> listing page");
    const to = await a.backArrow("listing opened from Home");
    await a.mark("After back from listing opened on Home", `lands ${to}`);
  });
  a.save();
});

test("F5 Network: a recruiter from a job, a message, back", async ({ page }) => {
  const a = new Audit(page, "f5-network");
  const all = await ids(page);
  await a.step("recruiters tab", async () => {
    await page.goto(`/jobs/${all["Data Engineer"]}`);
    await a.click(page.getByRole("button", { name: "Find recruiters" }), "Find recruiters");
    await a.mark("Job page, Recruiters tab");
  });
  await a.step("add someone", async () => {
    await a.click(page.getByRole("button", { name: "Add someone you found" }), "Add someone you found");
    await a.mark("Add someone form (on the job page)");
    const f = page.getByRole("region", { name: "Add someone" });
    await a.type(f.getByRole("textbox", { name: "Name", exact: true }), "Sam Ortiz");
    await a.mark("Recruiter form filled");
    const save = f.getByRole("button", { name: /^(Save|Add)/ }).first();
    await a.click(save, "Save the recruiter");
    await a.mark("After saving the recruiter on the job page");
  });
  await a.step("open in network", async () => {
    const link = page.getByRole("tabpanel", { name: "Recruiters" }).getByRole("link").filter({ hasText: /Open in Network/ }).first();
    await a.click(link, "link to the contact in Network"); a.navigated();
    await a.mark("Network after leaving the job");
    const to = await a.backArrow("network opened from a job");
    await a.mark("After back from Network", `lands ${to}`);
  });
  await a.step("message", async () => {
    await page.goto("/network"); await a.mark("Network Contacts");
    await a.click(page.getByRole("list", { name: "Your contacts" }).getByRole("button", { name: /Dana Lee/ }), "pick Dana");
    await a.mark("Contact open (message compose)");
  });
  a.save();
});

test("F6 Profile and Resumes: view, edit, an entry, back", async ({ page }) => {
  const a = new Audit(page, "f6-profile");
  await a.step("profile", async () => { await page.goto("/home"); await a.click(page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Profile" }).or(page.getByRole("banner").getByRole("button", { name: "Your account" })).first(), "Profile"); await page.goto("/profile"); a.navigated(); await a.mark("Profile (view)"); });
  await a.step("edit", async () => {
    await a.click(page.getByRole("button", { name: "Edit profile" }), "Edit profile");
    await a.mark("Profile edit mode (back arrow = discard)");
    await a.click(page.getByRole("tablist", { name: "Parts of your profile" }).getByRole("tab", { name: "Experience" }), "tab Experience");
    await a.click(page.getByTestId("add-experience"), "Add experience");
    await a.mark("Add job form (RecordSection back arrow)");
    const formBack = page.getByTestId("experience-back");
    await a.mark("Two arrows on one screen", `arrows visible: ${await page.locator("main .back-link").count()}; form arrow label: ${await formBack.getAttribute("title")}`);
    await formBack.click(); await page.waitForTimeout(800);
    await a.mark("After the Add job form's own arrow: back to the jobs list, still in edit mode");
    const to2 = await a.backArrow("edit mode");
    await a.mark("After back from edit mode", `lands ${to2}`);
  });
  await a.step("resumes", async () => {
    await page.goto("/profile");
    await a.click(page.getByRole("link", { name: "Your resumes" }), "Your resumes"); a.navigated();
    await a.mark("Resumes list");
    const to = await a.backArrow("resumes list");
    await a.mark("After back from resumes list", `lands ${to}`);
    await page.goto("/resumes");
    await a.click(page.locator("main a[href$='/edit']").first(), "Open Base resume"); a.navigated();
    await a.mark("Resume editor");
    const to2 = await a.backArrow("resume editor");
    await a.mark("After back from resume editor", `lands ${to2}`);
    await page.goto("/resumes/new"); await a.mark("New resume");
    await a.mark("New resume: back arrow is the fixed parent", "href /profile (AppShell PROFILE_PAGES)");
  });
  a.save();
});

test("F7 Interview prep: from a job and from the hub", async ({ page }) => {
  const a = new Audit(page, "f7-prep");
  const all = await ids(page);
  await standInPrep(page);
  await a.step("from job", async () => {
    await page.goto(`/jobs/${all["Senior Backend Engineer"]}`);
    await a.click(page.getByRole("tab", { name: /Interview prep/ }), "tab Interview prep");
    await a.mark("Job page, Interview prep tab");
    const gen = page.getByRole("button", { name: /Prepare me|Prepare/ }).first();
    await a.click(gen, "Prepare");
    await a.mark("Prep made on the job page");
  });
  await a.step("hub", async () => {
    await page.goto("/home"); await a.click(nav(page, "Interview prep"), "nav Interview prep"); a.navigated();
    await a.mark("Interview prep hub");
    const to = await a.backArrow("hub");
    await a.mark("After back from the hub", `lands ${to}`);
    await page.goto("/interview-prep");
    const row = page.locator("main a[href^='/jobs/']").first();
    if (await row.isVisible().catch(() => false)) { await a.click(row, "open a prep"); a.navigated(); await a.mark("Prep opened from the hub"); const t = await a.backArrow("job opened from the hub"); await a.mark("After back from the job", `lands ${t}`); }
    else { await page.getByRole("tab", { name: /My preparations/ }).click(); await a.mark("My preparations tab"); }
  });
  a.save();
});
