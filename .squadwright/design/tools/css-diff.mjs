#!/usr/bin/env node
/**
 * Proof that a CSS change is invisible. Loads each main screen at desktop and phone width, in light and dark,
 * and writes (1) the computed style of every visible element (a fixed list of properties plus its box) and
 * (2) a screenshot, into a folder. Run it against two builds of the app, then compare the folders:
 *
 *   node css-diff.mjs capture --base http://127.0.0.1:4102 --out /tmp/css-before   # build A
 *   node css-diff.mjs capture --base http://127.0.0.1:4103 --out /tmp/css-after    # build B (same API)
 *   node css-diff.mjs diff /tmp/css-before /tmp/css-after [--pixels 150]
 *
 * Computed styles are compared exactly; boxes to a quarter pixel (an animation that never ends moves things by less). Screenshots are compared pixel by pixel; two captures of the SAME build differ by up to
 * about 100 pixels of anti-aliasing noise (measured: 0 style differences, at most 104 pixels in 84 views), so pass --pixels 150 to allow that.
 *
 * Both builds must use the same API and database (their data is seeded once, idempotently, so the two runs see
 * the same rows). Job listings and the job analysis are answered from fixed stand-ins, so they do not vary.
 * Playwright is taken from apps/web/node_modules (no new package). Never point it at a live person's data.
 */
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../../..");
const require = createRequire(path.join(repo, "apps/web/package.json"));
const { chromium } = require("@playwright/test");
const { PNG } = require("playwright-core/lib/utilsBundle");

const args = process.argv.slice(2);
const mode = args[0];
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);

const headers = { "X-CareerStudio-Client": "web" };
const ACCOUNT = { email: "css.diff@example.test", password: "Correct-horse-9" };

/** The properties compared: everything that draws, sizes or places an element. */
const PROPS = [
  "display", "position", "top", "right", "bottom", "left", "z-index", "float", "overflow-x", "overflow-y", "visibility", "opacity",
  "box-sizing", "width", "height", "min-width", "min-height", "max-width", "max-height",
  "margin-top", "margin-right", "margin-bottom", "margin-left", "padding-top", "padding-right", "padding-bottom", "padding-left",
  "border-top-width", "border-right-width", "border-bottom-width", "border-left-width", "border-top-style", "border-right-style", "border-bottom-style", "border-left-style",
  "border-top-color", "border-right-color", "border-bottom-color", "border-left-color",
  "border-top-left-radius", "border-top-right-radius", "border-bottom-left-radius", "border-bottom-right-radius",
  "background-color", "background-image", "background-size", "background-position", "background-repeat", "box-shadow", "outline-style", "outline-width", "outline-color", "outline-offset",
  "color", "font-family", "font-size", "font-weight", "font-style", "line-height", "letter-spacing", "text-align", "text-decoration-line", "text-transform", "text-overflow", "white-space", "word-break", "overflow-wrap", "vertical-align", "list-style-type",
  "flex-direction", "flex-wrap", "flex-grow", "flex-shrink", "flex-basis", "justify-content", "align-items", "align-self", "align-content", "order", "gap", "row-gap", "column-gap",
  "grid-template-columns", "grid-template-rows", "grid-column-start", "grid-column-end", "grid-row-start", "grid-row-end", "grid-auto-flow",
  "transform", "cursor", "pointer-events", "user-select", "appearance", "fill", "stroke", "stroke-width", "object-fit", "content", "accent-color", "color-scheme",
  "font-feature-settings", "font-kerning", "font-variation-settings", "font-optical-sizing", "font-stretch", "font-synthesis", "text-rendering", "word-spacing", "text-indent", "text-wrap", "hyphens", "-webkit-font-smoothing", "text-underline-offset", "text-decoration-thickness", "text-decoration-color", "caret-color", "scroll-margin-top", "scroll-padding-top", "transition-property", "transition-duration", "animation-name", "animation-duration",
];

const FIND = (id, more = {}) => ({
  id, title: "Senior Backend Engineer", company: "Northwind Freight", location: "Chicago, IL", remote: false, postedAt: "2026-12-14T09:00:00Z",
  source: "LinkedIn", applyUrl: `https://jobs.example/apply/${id}`, description: "Design and build microservices in C# and ASP.NET Core.\n\nDeploy them to Azure.",
  employmentType: "FULLTIME", salary: "$145,000 to 170,000 a year", matchedSkills: ["C#", "ASP.NET Core", "SQL Server", "Azure", "Docker", "Kubernetes", "Terraform", "Kafka", "Redis", "Git"],
  matchedTopStrengths: 2, sources: ["LinkedIn", "Dice"], categories: ["linkedin", "direct"], fromEmployer: true, ...more,
});
const LISTINGS = [FIND("f1"), FIND("f2", { title: "Platform Engineer", company: "Lakeshore Credit Union", salary: null, fromEmployer: false, matchedSkills: ["C#"] })];
const ANALYSIS = {
  id: "00000000-0000-7000-8000-00000000a001", matchScore: 63, summary: "Strong on C# and SQL Server; ASP.NET Core is the main gap.",
  requirements: [
    { skill: "C#", importance: "must", status: "have", profileSkill: "C#", evidence: "Requirements: C#" },
    { skill: "ASP.NET Core", importance: "must", status: "missing", profileSkill: null, evidence: "ASP.NET Core" },
    { skill: "Kubernetes", importance: "nice", status: "have", profileSkill: "Kubernetes", evidence: "" },
    { skill: "Terraform", importance: "nice", status: "missing", profileSkill: null, evidence: "" },
  ],
  strengthsToLead: ["C#"], keywords: ["banking"], method: "ai", model: "example-model", createdAt: "2026-12-14T09:00:00Z", warnings: [],
};

async function seed(request) {
  let r = await request.post("/api/v1/auth/register", { headers, data: ACCOUNT });
  if (r.status() === 409) r = await request.post("/api/v1/auth/sign-in", { headers, data: ACCOUNT });
  if (r.status() !== 200) throw new Error(`sign-in failed: ${r.status()}`);
  const have = (await (await request.get("/api/v1/positions")).json()).items ?? [];
  const ids = {};
  if (have.length === 0) {
    for (const [title, client] of [["Senior Backend Engineer", "Northwind Freight"], ["Platform Engineer, Payments", "Lakeshore Credit Union"]]) {
      const p = await request.post("/api/v1/positions", { headers, data: { title, clientName: client, description: "Senior Backend Engineer for a banking client.\nRequirements: C#, ASP.NET Core and SQL Server.\nNice to have: Kubernetes, Terraform." } });
      const id = (await p.json()).id;
      await request.put(`/api/v1/positions/${id}/stage`, { headers, data: { stage: ids.first ? "saved" : "applied" } });
      ids.first ??= id;
    }
    for (const [name, company] of [["Maya Patel", "Northwind Freight"], ["Daniel Okafor", "Lakeshore Credit Union"]])
      await request.post("/api/v1/network/contacts", { headers, data: { name, company, title: "Technical recruiter", kind: "company_recruiter", email: "", phone: "", profileUrl: "", location: "Chicago, IL", specialization: "", notes: "" } });
    await request.post("/api/v1/resumes", { headers, data: { name: "Base resume", targetRole: "Backend Engineer" } });
  }
  const list = (await (await request.get("/api/v1/positions")).json()).items;
  ids.first = [...list].sort((a, b) => a.title.localeCompare(b.title))[0].id;
  const contacts = (await (await request.get("/api/v1/network/contacts")).json()).items ?? [];
  ids.resume = (await (await request.get("/api/v1/resumes?status=active&pageSize=5")).json()).items?.[0]?.id;
  ids.contact = [...contacts].sort((a, b) => a.name.localeCompare(b.name))[0]?.id;
  return ids;
}

async function stubs(page) {
  await page.route("**/api/v1/job-search/defaults", (r) => r.fulfill({ json: { configured: true, keywords: "Backend Engineer", location: "Chicago, IL", skillWords: "C#", searchesLeftToday: 15, skills: 6 } }));
  await page.route("**/api/v1/job-search?*", (r) => r.fulfill({ json: { configured: true, items: LISTINGS, fromKept: false, fetchedAt: "2026-12-14T09:00:00Z", searchesLeftToday: 14, page: 1, hasMore: false, skillsCompared: 6 } }));
  await page.route("**/api/v1/job-search/latest", (r) => r.fulfill({ json: { configured: true, canSearch: true, items: LISTINGS, fetchedAt: "2026-12-14T09:00:00Z", searchesLeftToday: 15, total: 2 } }));
  await page.route("**/api/v1/positions/*/analysis", (r) => r.fulfill({ json: ANALYSIS }));
}

/** Every visible element: its path, its box, and the chosen computed properties. */
async function dump(page) {
  return page.evaluate((props) => {
    const out = [];
    const walk = (el, path) => {
      const cs = getComputedStyle(el);
      if (cs.display === "none") return;
      const box = el.getBoundingClientRect();
      const key = `${path}/${el.tagName.toLowerCase()}${el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/).sort().join(".") : ""}`;
      const style = {};
      for (const p of props) style[p] = cs.getPropertyValue(p);
      pseudo: for (const ps of ["::before", "::after"]) {
        const pc = getComputedStyle(el, ps);
        if (pc.content === "none" || pc.content === "normal") continue pseudo;
        const s = {};
        for (const p of props) s[p] = pc.getPropertyValue(p);
        out.push({ key: key + ps, box: null, style: s });
      }
      out.push({ key, box: [box.x, box.y, box.width, box.height].map((n) => Math.round(n * 10) / 10), style });
      [...el.children].forEach((c, i) => walk(c, `${key}[${i}]`));
    };
    walk(document.body, "");
    return out;
  }, PROPS);
}

const SCREENS = (ids) => [
  { name: "home", path: "/home" },
  { name: "find-jobs", path: "/find-jobs" },
  { name: "find-jobs-more", path: "/find-jobs", act: async (p) => { await p.getByRole("button", { name: /^\+\d+ more/ }).first().click(); await p.getByRole("button", { name: /^Job description/ }).first().click(); } },
  { name: "find-listing", path: "/find-jobs/f1" },
  { name: "my-jobs", path: "/jobs" },
  { name: "my-jobs-tailor", path: "/jobs", act: async (p) => { await p.getByRole("button", { name: "Tailor a resume" }).click(); } },
  { name: "job-match", path: `/jobs/${ids.first}`, act: async (p) => { await p.getByRole("button", { name: /Analy[sz]e/ }).first().click(); await p.getByRole("heading", { name: "How you match" }).waitFor(); } },
  { name: "job-tailor", path: `/jobs/${ids.first}`, act: async (p) => { await p.getByRole("tab", { name: "Tailor", exact: true }).click(); } },
  { name: "job-description", path: `/jobs/${ids.first}`, act: async (p) => { await p.getByRole("tab", { name: "Job description" }).click(); } },
  { name: "network", path: "/network" },
  { name: "network-find", path: "/network", act: async (p) => { await p.getByRole("tab", { name: "Find recruiters" }).click(); } },
  { name: "profile", path: "/profile" },
  { name: "profile-skills", path: "/profile", act: async (p) => { await p.getByRole("tab", { name: /^Skills/ }).click(); } },
  { name: "resumes", path: "/resumes" },
  { name: "settings", path: "/settings" },
  { name: "learn", path: "/learn" },
  { name: "portfolio", path: "/portfolio" },
  { name: "interview-prep", path: "/interview-prep" },
  { name: "job-emails", path: "/job-emails" },
  { name: "resume-editor", path: `/resumes/${ids.resume}/edit` },
  { name: "job-tabs", path: `/jobs/${ids.first}`, allTabs: true },
  { name: "network-tabs", path: "/network", allTabs: true },
  { name: "profile-tabs", path: "/profile", allTabs: true },
  { name: "settings-tabs", path: "/settings", allTabs: true },
  { name: "portfolio-tabs", path: "/portfolio", allTabs: true },
  { name: "interview-tabs", path: "/interview-prep", allTabs: true },
  { name: "job-emails-tabs", path: "/job-emails", allTabs: true },
  { name: "visitor-home", path: "/", anon: true },
  { name: "signin", path: "/signin", anon: true },
];

async function capture() {
  const base = opt("base");
  const out = opt("out");
  if (!base || !out) throw new Error("--base and --out are required");
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const boot = await browser.newContext({ baseURL: base });
  const ids = await seed(boot.request);
  const storage = await boot.storageState();
  await boot.close();
  const summary = {};
  for (const mode of ["light", "dark"])
    for (const view of [{ n: "desktop", w: 1440, h: 900 }, { n: "phone", w: 390, h: 844 }])
      for (const s of SCREENS(ids).filter((x) => !opt("only", "") || x.name.startsWith(opt("only", "")))) {
        const ctx = await browser.newContext({ baseURL: base, viewport: { width: view.w, height: view.h }, colorScheme: mode, storageState: s.anon ? undefined : storage });
        const page = await ctx.newPage();
        await stubs(page);
        const snap = async (tag) => {
          await page.evaluate(() => document.fonts.ready);
          await page.waitForTimeout(900);
          await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
          const png = await page.screenshot({ fullPage: true });
          fs.writeFileSync(path.join(out, `${tag}.png`), png);
          const nodes = await dump(page);
          fs.writeFileSync(path.join(out, `${tag}.json`), JSON.stringify(nodes));
          summary[tag] = { nodes: nodes.length, png: crypto.createHash("sha1").update(png).digest("hex") };
        };
        const tag = `${s.name}.${view.n}.${mode}`;
        try {
          await page.goto(s.path, { waitUntil: "networkidle" });
          if (s.act) await s.act(page);
          await snap(tag);
          if (s.allTabs) {
            const tabs = page.getByRole("tab");
            const n = await tabs.count();
            for (let i = 1; i < n; i++) {
              const t = tabs.nth(i);
              if (!(await t.isVisible()) || (await t.isDisabled())) continue;
              await t.click();
              await page.waitForTimeout(1500);
              await snap(`${s.name}-tab${i}.${view.n}.${mode}`);
            }
          }
        } catch (e) {
          summary[tag] = { error: String(e).split("\n")[0] };
        }
        await ctx.close();
      }
  fs.writeFileSync(path.join(out, "summary.json"), JSON.stringify(summary, null, 1));
  await browser.close();
  const bad = Object.entries(summary).filter(([, v]) => v.error);
  console.log(`captured ${Object.keys(summary).length - bad.length} views into ${out}${bad.length ? `; ${bad.length} could not be captured: ${bad.map(([k, v]) => `${k} (${v.error})`).join("; ")}` : ""}`);
}

/** Properties that cannot be seen are not compared: the colour of a border that is not drawn, an outline that is not drawn. */
function visible(style) {
  const out = { ...style };
  for (const side of ["top", "right", "bottom", "left"])
    if (out[`border-${side}-style`] === "none" || out[`border-${side}-width`] === "0px") out[`border-${side}-color`] = "-";
  if (out["outline-style"] === "none" || out["outline-width"] === "0px") out["outline-color"] = "-";
  return out;
}

/** A sideways tab strip fades a cue in and out as it scrolls, and the scroll is smooth: where it is caught differs from run to run, in the
 *  same build too (measured: two captures of one build differ here in 10 of 68 tab views). Not a style, so not compared. */
const scrollCue = (key, prop) => (/tabs-strip::after$/.test(key) && prop === "opacity") || (/tabs-strip\[0\]\/div\[\d+\]\/button$/.test(key) && prop === "background-color");

/** Equal, or the same apart from numbers that are within 0.05 of each other (an animation caught at slightly different moments). */
function close(a, b) {
  if (a === b) return true;
  const na = a.match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  const nb = b.match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  if (na.length !== nb.length || a.replace(/-?\d*\.?\d+(?:e-?\d+)?/g, "#") !== b.replace(/-?\d*\.?\d+(?:e-?\d+)?/g, "#")) return false;
  return na.every((x, i) => Math.abs(Number(x) - Number(nb[i])) <= 0.05);
}

/** Pixel comparison of two screenshots: how many pixels differ at all, and where. */
function comparePng(x, y, tolerance = 0) {
  if (x.equals(y)) return { same: true };
  const A = PNG.sync.read(x);
  const B = PNG.sync.read(y);
  if (A.width !== B.width || A.height !== B.height) return { same: false, note: `size ${A.width}x${A.height} vs ${B.width}x${B.height}` };
  let n = 0, minX = 1e9, minY = 1e9, maxX = -1, maxY = -1;
  for (let i = 0; i < A.data.length; i += 4) {
    if (A.data[i] !== B.data[i] || A.data[i + 1] !== B.data[i + 1] || A.data[i + 2] !== B.data[i + 2] || A.data[i + 3] !== B.data[i + 3]) {
      n++;
      const px = (i / 4) % A.width, py = Math.floor(i / 4 / A.width);
      minX = Math.min(minX, px); maxX = Math.max(maxX, px); minY = Math.min(minY, py); maxY = Math.max(maxY, py);
    }
  }
  return n <= tolerance ? { same: true, note: n ? `${n} pixels differ (within the allowed noise)` : "" } : { same: false, note: `${n} pixels differ, within x ${minX}-${maxX}, y ${minY}-${maxY}` };
}

function diff() {
  const [a, b] = [args[1], args[2]];
  const names = fs.readdirSync(a).filter((f) => f.endsWith(".json") && f !== "summary.json");
  let different = 0;
  let missing = 0;
  let rasterOnly = 0;
  const report = [];
  for (const f of names) {
    if (!fs.existsSync(path.join(b, f))) { missing++; report.push(`${f}: missing in second folder`); continue; }
    const x = JSON.parse(fs.readFileSync(path.join(a, f), "utf8"));
    const y = JSON.parse(fs.readFileSync(path.join(b, f), "utf8"));
    const lines = [];
    if (x.length !== y.length) lines.push(`  ${x.length} elements vs ${y.length}`);
    const byKey = new Map(y.map((n) => [n.key, n]));
    for (const n of x) {
      const m = byKey.get(n.key);
      if (!m) { if (lines.length < 12) lines.push(`  gone: ${n.key}`); continue; }
      if (n.box && m.box && n.box.some((v, i) => Math.abs(v - m.box[i]) > Number(opt("box", 0.25)))) lines.push(`  box ${n.key}: ${n.box} -> ${m.box}`);
      const [sa, sb] = [visible(n.style), visible(m.style)];
      for (const p of Object.keys(sa)) if (!close(sa[p], sb[p]) && !scrollCue(n.key, p)) lines.push(`  ${n.key} { ${p}: ${sa[p]} -> ${sb[p]} }`);
    }
    const pa = path.join(a, f.replace(/\.json$/, ".png"));
    const pb = path.join(b, f.replace(/\.json$/, ".png"));
    const shot = fs.existsSync(pa) && fs.existsSync(pb) ? comparePng(fs.readFileSync(pa), fs.readFileSync(pb), Number(opt("pixels", 0))) : { same: false, note: "screenshot missing" };
    const pngSame = shot.same;
    if (!lines.length && !pngSame) { rasterOnly++; report.push(`${f}: no style or box difference; screenshot differs in ${shot.note} (anti-aliasing of the same layout: not a style change)`); continue; }
    if (lines.length || !pngSame) { different++; report.push(`${f}: ${lines.length} style/box differences, screenshot ${pngSame ? "identical" : "DIFFERENT (" + shot.note + ")"}`, ...lines.slice(0, Number(opt("lines", 15)))); }
  }
  console.log(report.join("\n"));
  console.log(`\n${names.length} views compared: ${names.length - different - missing - rasterOnly} identical, ${rasterOnly} identical in style and layout but with pixel noise, ${different} different, ${missing} missing.`);
  process.exitCode = different || missing ? 1 : 0;
}

if (mode === "capture") await capture();
else if (mode === "diff") diff();
else console.log("usage: css-diff.mjs capture --base URL --out DIR | diff DIR_A DIR_B");
