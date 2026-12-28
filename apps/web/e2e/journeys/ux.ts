// Shared recorder for the baseline UX journeys. Counts clicks, keystrokes, scrolls, fields, words and primary
// actions the way .squadwright/ux-budgets.json -> _counting_rules says, and writes raw numbers to .squadwright/tmp/ux/raw.
import AxeBuilder from "@axe-core/playwright";
import { type Locator, type Page, test } from "@playwright/test";
import * as fs from "node:fs";

export const headers = { "X-CareerStudio-Client": "web" };
export const SHOTS = process.env.UX_SHOTS ?? "../../.squadwright/sprints/sprint-04b/shots";
export const MODE = process.env.UX_MODE === "dark" ? "dark" : "light";
const RAW = process.env.UX_RAW ?? (MODE === "dark" ? "../../.squadwright/tmp/ux4b/raw-dark" : "../../.squadwright/tmp/ux4b/raw");

export type ScreenRec = {
  name: string;
  primary_actions: number;
  primary_action_above_fold: boolean;
  words_above_fold: number;
  fields: number;
  /** Informational: fields not inside a closed <details> (the written rules do not say whether those count; `fields` counts them, the gate uses `fields`). */
  fields_visible?: number;
  primary_label: string;
  /** What the screen's main next action (or first field) was taken to be, when the journey names it. */
  main_action?: string;
  /** Informational: the form's submit button fully visible without scrolling. */
  submit_above_fold?: boolean;
};

// Visible words in the first viewport, and the filled buttons in the page's main area (nav, header, footer excluded).
const measure = () => {
  const vh = window.innerHeight;
  const vw = window.innerWidth;
  let words = 0;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    if (!el || ["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"].includes(el.tagName)) continue;
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0) continue;
    if (el.closest("[hidden],[aria-hidden='true'],details:not([open]) > :not(summary)")) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    const r = range.getBoundingClientRect();
    if (r.width === 0 || r.height === 0 || r.top >= vh || r.bottom <= 0 || r.left >= vw || r.right <= 0) continue;
    words += (n.textContent ?? "").trim().split(/\s+/).filter(Boolean).length;
  }
  const visible = (e: Element) => {
    const r = e.getBoundingClientRect();
    const cs = getComputedStyle(e);
    return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none";
  };
  const root = document.querySelector("main") ?? document.body;
  const prim = [...root.querySelectorAll(".btn-primary,.btn-ink")].filter((e) => visible(e) && !e.closest("nav,footer,header.sidebar"));
  const fields = [...root.querySelectorAll("input,select,textarea")].filter(
    (e) => visible(e) && (e as HTMLInputElement).type !== "hidden",
  ).length;
  const fieldsVisible = [...root.querySelectorAll("input,select,textarea")].filter((e) => visible(e) && (e as HTMLInputElement).type !== "hidden" && !e.closest("details:not([open])")).length;
  const first = prim[0] ?? [...root.querySelectorAll("input:not([type=hidden]),select,textarea")].find(visible);
  const r = first?.getBoundingClientRect();
  const aboveFold = !!r && r.top >= 0 && r.bottom <= vh;
  return { words, primary: prim.length, aboveFold, fields, fieldsVisible, label: (first?.textContent || (first as HTMLInputElement | undefined)?.name || "").trim().slice(0, 50) };
};

export class Rec {
  clicks = 0;
  keystrokes = 0;
  scrolls = 0;
  screens: ScreenRec[] = [];
  steps: string[] = [];
  failedAt: string | null = null;
  a11yCritical = new Set<string>();
  a11ySerious = new Set<string>();
  firstValueMs: number | null = null;
  atFirst: { clicks: number; keystrokes: number; scrolls: number; screens: number } | null = null;
  private start = Date.now();
  /** Time spent measuring (settling animations, axe, screenshots) is not the app's time and is taken off. */
  private overheadMs = 0;
  private vp: string;
  constructor(public page: Page, public journey: string) {
    this.vp = page.viewportSize()!.width >= 1000 ? "desktop" : "mobile";
    if (MODE === "dark") void page.addInitScript(() => window.localStorage.setItem("careerstudio:theme", JSON.stringify({ mode: "dark", theme: "persimmon" })));
  }
  /** Scrolling is counted when the thing to act on is not fully visible. */
  private async need(l: Locator) {
    await l.first().waitFor({ state: "visible", timeout: 12_000 });
    const box = await l.first().boundingBox();
    const vh = this.page.viewportSize()!.height;
    if (box && (box.y < 0 || box.y + box.height > vh)) this.scrolls++;
  }
  async click(l: Locator, label: string) {
    await this.need(l);
    this.clicks++;
    this.steps.push(`click: ${label}`);
    await l.first().click();
  }
  async type(l: Locator, text: string, label: string) {
    await this.need(l);
    this.keystrokes += text.length;
    this.steps.push(`type ${text.length}: ${label}`);
    await l.first().fill(text);
  }
  async select(l: Locator, value: string, label: string) {
    await this.need(l);
    this.clicks++;
    this.steps.push(`select: ${label}`);
    await l.first().selectOption(value);
  }
  async upload(l: Locator, file: { name: string; mimeType: string; buffer: Buffer }, label: string) {
    this.clicks++;
    this.steps.push(`upload (counted as 1 click): ${label}`);
    await l.first().setInputFiles(file);
  }
  /** Mark a settled screen: measure it, check accessibility, take a viewport screenshot. */
  async screen(name: string, main?: Locator, submit?: Locator) {
    const p = this.page;
    const t0 = Date.now();
    const dbg = (m: string) => { if (process.env.UX_DEBUG) console.log(`DBG ${this.journey} ${name}: ${m} +${Date.now() - t0}ms`); };
    dbg("start");
    await p.waitForLoadState("domcontentloaded");
    await p.waitForTimeout(900); // entrance animations
    await p.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
    dbg("animations done");
    const m = await p.evaluate(measure);
    dbg("measured");
    const vh = p.viewportSize()!.height;
    // Above the fold = fully inside the first screen AND not covered by anything (on a phone the bar along the bottom can sit over it).
    const inView = async (l: Locator) => {
      if ((await l.first().count()) === 0) return false;
      const b = await l.first().boundingBox({ timeout: 3000 }).catch(() => null);
      if (!b || b.y < 0 || b.y + b.height > vh) return false;
      return l.first().evaluate((e) => {
        const r = e.getBoundingClientRect();
        const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return !!top && (top === e || e.contains(top) || top.contains(e));
      }).catch(() => false);
    };
    const rec: ScreenRec = { name, primary_actions: m.primary, primary_action_above_fold: main ? await inView(main) : m.aboveFold, words_above_fold: m.words, fields: m.fields, fields_visible: m.fieldsVisible, primary_label: m.label };
    dbg("inView done");
    if (main) rec.main_action = (await main.first().evaluate((e) => (e.textContent || (e as HTMLInputElement).name || (e.getAttribute("aria-label") ?? "")).trim().slice(0, 50), undefined, { timeout: 3000 }).catch(() => "")) || "(field)";
    if (submit) rec.submit_above_fold = await inView(submit);
    dbg("main_action done");
    this.screens.push(rec);
    this.steps.push(`screen: ${name}`);
    dbg("before axe");
    const axe = await new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    dbg("axe done");
    for (const v of axe.violations) {
      const tag = `${name}: ${v.id} (${v.nodes.length})`;
      if (v.impact === "critical") this.a11yCritical.add(tag);
      else if (v.impact === "serious") this.a11ySerious.add(tag);
    }
    fs.mkdirSync(SHOTS, { recursive: true });
    await p.screenshot({ path: `${SHOTS}/${this.journey}-${this.vp}${MODE === "dark" ? "-dark" : ""}-${this.screens.length}-${name.replace(/\W+/g, "-").toLowerCase()}.png` });
    this.overheadMs += Date.now() - t0;
  }
  firstValue() {
    if (this.firstValueMs === null) {
      this.firstValueMs = Date.now() - this.start - this.overheadMs;
      this.atFirst = { clicks: this.clicks, keystrokes: this.keystrokes, scrolls: this.scrolls, screens: this.screens.length };
    }
  }
  /** Run the journey; a step that cannot be done is a dead end (recorded, not hidden). */
  async run(body: () => Promise<void>) {
    try {
      await body();
    } catch (e) {
      this.failedAt = `${this.steps[this.steps.length - 1] ?? "start"} :: ${String((e as Error).message).split("\n")[0]}`;
      try { await this.page.screenshot({ path: `${SHOTS}/${this.journey}-${this.vp}${MODE === "dark" ? "-dark" : ""}-DEAD-END.png` }); } catch { /* page gone */ }
    }
    this.write();
  }
  write() {
    fs.mkdirSync(RAW, { recursive: true });
    fs.writeFileSync(`${RAW}/${this.journey}.${this.vp}.json`, JSON.stringify({
      journey: this.journey, viewport: this.vp, clicks: this.clicks, keystrokes: this.keystrokes, scrolls: this.scrolls,
      machine_time_s: (this.firstValueMs ?? Date.now() - this.start - this.overheadMs) / 1000, reached_first_value: this.firstValueMs !== null, at_first_value: this.atFirst,
      failed_at: this.failedAt, a11y_critical: [...this.a11yCritical], a11y_serious: [...this.a11ySerious], screens: this.screens, steps: this.steps,
    }, null, 2));
  }
}

export const rec = (page: Page, journey: string) => new Rec(page, journey);
export { test };

// ---- Stand-ins for what the blanked test API cannot answer (fictional data only) ----
export const DESCRIPTION =
  "We are looking for a Senior Backend Engineer to build REST APIs with C# and ASP.NET Core, work with SQL Server and Docker, and mentor engineers on a payments team at Contoso Bank.";

export const listing = (id: string, more: object = {}) => ({
  id, title: "Senior Backend Engineer", company: "Contoso Mutual", location: "Chicago, IL, US", remote: true,
  postedAt: new Date(Date.now() - 3 * 3_600_000).toISOString(), source: "LinkedIn", applyUrl: `https://jobs.example/apply/${id}`,
  description: DESCRIPTION + "\n\nDeploy to Azure in Docker containers and tune SQL Server queries for the policy platform.",
  employmentType: "FULLTIME", salary: "$120,000 to 150,000 a year", matchedSkills: ["C#", "ASP.NET Core"], matchedTopStrengths: 1,
  sources: ["LinkedIn"], categories: ["linkedin", "direct"], ...more,
});

export async function standInJobSearch(page: Page, items: object[]) {
  await page.route("**/api/v1/job-search/defaults", (r) => r.fulfill({ json: { configured: true, keywords: "Backend Engineer", location: "Chicago, IL", skillWords: "C#, SQL Server", searchesLeftToday: 15, skills: 6 } }));
  await page.route("**/api/v1/job-search?*", (r) => r.fulfill({ json: { configured: true, items, fromKept: false, fetchedAt: new Date().toISOString(), searchesLeftToday: 14, page: 1, hasMore: false, skillsCompared: 6 } }));
  // Opening a listing page keeps a copy on the server (POST .../listings/{id}/open); the listings service is blanked here, so it is answered from the listing.
  await page.route("**/api/v1/job-search/listings/*/open", (r) => {
    const id = decodeURIComponent(new URL(r.request().url()).pathname.split("/")[5] ?? "");
    const i: any = items.find((x: any) => x.id === id) ?? items[0];
    return r.fulfill({ json: { listing: i, capturedAt: new Date().toISOString(), mayBeClosed: false, positionId: null, dismissedAt: null } });
  });
  await page.route("**/api/v1/job-search/preview/listing?*", (r) => {
    const id = new URL(r.request().url()).searchParams.get("id");
    const i: any = items.find((x: any) => x.id === id) ?? items[0];
    return r.fulfill({ json: { id: i.id, title: i.title, company: i.company, location: i.location, remote: i.remote, postedAt: i.postedAt, source: i.source, applyUrl: i.applyUrl, description: i.description, employmentType: i.employmentType, salary: i.salary, opensLeft: 1 } });
  });
  await page.route("**/api/v1/job-search/preview?*", (r) => r.fulfill({ json: { configured: true, total: 14, fromKept: false, opensLeft: 2, items: items.map((i: any) => ({ id: i.id, title: i.title, company: i.company, location: i.location, remote: i.remote, postedAt: i.postedAt, source: i.source, employmentType: i.employmentType, salary: i.salary, opened: false })) } }));
}

export const proposal = () => ({
  id: "00000000-0000-7000-8000-00000000b001", status: "proposed", method: "ai", model: "example-model", createdAt: new Date().toISOString(),
  droppedCount: 0, tailoredResume: null, warnings: [],
  changes: [
    { id: "chg_1", type: "rewrite_bullet", where: "Lead Engineer · Northwind", before: "Mentored 5 engineers.", after: "Coached and mentored 5 engineers on backend design.", reason: "The job asks for coaching.", decision: null },
    { id: "chg_2", type: "reorder_skills", where: "Skills · Technologies", before: "Docker, C#, SQL Server", after: "C#, SQL Server, Docker", reason: "Puts the required skills first.", decision: null },
  ],
});

/** AI-dependent tailoring answered with a proposal, as the project's own e2e tests do. */
export async function standInTailoring(page: Page) {
  let proposed = false;
  await page.route("**/api/v1/positions/*/tailoring", (r) => {
    if (r.request().method() === "GET") return r.fulfill({ json: { tailoring: proposed ? proposal() : null, aiEnabled: true } });
    proposed = true;
    return r.fulfill({ json: proposal() });
  });
  await page.route("**/api/v1/positions/*/tailoring/*/apply", (r) =>
    r.fulfill({ json: { ...proposal(), status: "applied", tailoredResume: { id: "00000000-0000-7000-8000-00000000c002", name: "Tailored resume" }, changes: proposal().changes.map((c) => ({ ...c, decision: "accepted" })) } }));
}

/** Reading an uploaded resume needs the AI reader (blanked here): answered as if it had worked. */
export async function standInResumeReader(page: Page) {
  const chosen = new Set<string>();
  const baseResume = { id: "00000000-0000-7000-8000-00000000b001", name: "Avery Example – uploaded resume", forThisJob: true };
  await page.route("**/api/v1/positions/*/base-resume", async (r) => {
    if (r.request().method() !== "POST") return r.fallback();
    const id = new URL(r.request().url()).pathname.split("/")[4]!;
    chosen.add(id);
    const pos = await (await page.request.get(`/api/v1/positions/${id}`)).json();
    await r.fulfill({ json: { ...pos, baseResume } });
  });
  // The job's page then shows the resume that was read, as it does once the real reader has kept one (the set-up folds away).
  await page.route(/\/api\/v1\/positions\/[0-9a-f-]{36}$/, async (r) => {
    if (r.request().method() !== "GET") return r.fallback();
    const id = new URL(r.request().url()).pathname.split("/")[4]!;
    if (!chosen.has(id)) return r.fallback();
    const response = await r.fetch();
    await r.fulfill({ response, json: { ...(await response.json()), baseResume } });
  });
}

export async function standInPrep(page: Page) {
  let made = false;
  const prep = {
    roleFocus: "You will build and run payment APIs for a banking client.",
    expectations: [{ area: "APIs", why: "The role owns the REST services.", evidence: "REST APIs with C#" }],
    topics: [{ topic: "ASP.NET Core", priority: "high", status: "refresh", profileSkill: "C#", whatToKnow: ["Middleware pipeline", "Dependency injection"], evidence: "ASP.NET Core" }],
    questions: [{ question: "How would you design an idempotent payment endpoint?", kind: "system_design", topic: "ASP.NET Core", goodAnswer: ["Idempotency keys"] }],
    stories: [], method: "ai", model: "example-model", createdAt: new Date().toISOString(), warnings: [],
  };
  await page.route("**/api/v1/positions/*/prep", (r) => {
    if (r.request().method() === "POST") { made = true; return r.fulfill({ json: prep }); }
    return r.fulfill({ json: { prep: made ? prep : null } });
  });
}

/** Opens a popup to a posting without leaving the app: the posting is another site and is not opened. */
export async function standInPostings(page: Page) {
  await page.context().route("https://jobs.example/**", (r) => r.fulfill({ body: "posting" }));
}
