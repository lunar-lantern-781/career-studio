import { expect, test, type Page } from "./fixtures";
import fs from "node:fs";
import path from "node:path";

// Sprint 05 UX hunt (read-only report, never fails on a find): on every page, find tiles that stand for ONE place (they hold links to a single
// address) and press a blank spot inside them with a real mouse click. A tile that does not go where its link goes is written to the
// report file. Output: .squadwright/tmp/ux5/tiles-<viewport>.json
const headers = { "X-CareerStudio-Client": "web" };
const OUT = path.resolve(__dirname, "../../../.squadwright/tmp/ux5");
const now = new Date().toISOString();
const listing = (id: string, more: object = {}) => ({
  id, title: `Backend Engineer ${id}`, company: "Contoso Mutual", location: "Chicago, IL, US", remote: true, postedAt: now, source: "LinkedIn", applyUrl: `https://jobs.example/apply/${id}`,
  description: "Design APIs in C# and ASP.NET Core.", employmentType: "FULLTIME", salary: "$120,000 a year", matchedSkills: ["C#"], matchedTopStrengths: 1, sources: ["LinkedIn"], categories: ["linkedin"], ...more,
});
const sim = [1, 2, 3, 4, 5, 6].map((n) => ({ id: `cs-s${n}`, title: `Vineyard Engineer ${n}`, company: "Contoso Mutual", location: "Chicago, IL", remote: false, postedAt: now, employmentType: "FULLTIME", salary: null }));

async function stage(page: Page) {
  const items = [1, 2, 3].map((n) => listing(`T${n}`)).concat([listing("M1", { foundByMeaning: true })]);
  await page.route("**/api/v1/job-search/latest", (r) => r.fulfill({ json: { configured: true, canSearch: true, items, fetchedAt: now, searchesLeftToday: 5, total: items.length } }));
  await page.route("**/api/v1/job-search/defaults", (r) => r.fulfill({ json: { configured: true, keywords: "Backend Engineer", location: "Chicago, IL", skillWords: "C#", searchesLeftToday: 15, skills: 6 } }));
  await page.route("**/api/v1/job-search?*", (r) => r.fulfill({ json: { configured: true, items, fromKept: false, fetchedAt: now, searchesLeftToday: 14, page: 1, hasMore: false, skillsCompared: 6 } }));
  await page.route("**/api/v1/job-search/listings/*/open", (r) => {
    const id = decodeURIComponent(new URL(r.request().url()).pathname.split("/")[5] ?? "");
    return r.fulfill({ json: { listing: items.find((i) => i.id === id) ?? items[0], capturedAt: now, mayBeClosed: false, positionId: null, dismissedAt: null } });
  });
  const lead = { id: "00000000-0000-7000-8000-00000000000a", source: "gmail", fromName: "Dana Reyes", fromAddress: "dana@example.test", subject: "A role", receivedAt: now, title: "Platform engineer", company: "Contoso", location: "Remote", terms: null, status: "new", positionId: null, method: "rules", matchedSkills: [] };
  await page.route("**/api/v1/mail/leads", (r) => (r.request().method() === "GET" ? r.fulfill({ json: { items: [lead] } }) : r.fallback()));
  await page.route("**/api/v1/job-search/listings/*/similar", (r) => r.fulfill({ json: { state: "found", items: sim } }));
  await page.route("**/api/v1/positions/*/similar", (r) => r.fulfill({ json: { state: "found", items: sim } }));
}

const perPage: Record<string, string[]> = {};
type Find = { page: string; viewport: number; tile: string; href: string; spot: string; wentTo: string };

async function huntOne(page: Page, route: string, vp: number, out: Find[], seen: { n: number }) {
  await page.goto(route);
  await page.waitForTimeout(1500);
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 15_000 }).catch(() => undefined);
  // Every tile: marked in the page with data-ux5-tile=<index> and a blank spot (not over a control or a word that is itself a control).
  const tiles = await page.evaluate(() => {
    const interactive = "a, button, input, select, textarea, label, summary, [role=button], [role=tab], [role=link], [role=menuitem], [role=option]";
    const vis = (e: Element) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none"; };
    const root = document.querySelector("main") ?? document.body;
    const internal = (a: Element) => { const h = a.getAttribute("href") ?? ""; return h !== "" && h !== "#" && !/^(https?:|mailto:|tel:)/.test(h); };
    const cands = [...root.querySelectorAll("li, article, .card, .is-row")].filter((e) => {
      if (!vis(e) || e.closest("header, footer, [role=tablist], nav[aria-label=Primary]")) return false;
      const r = e.getBoundingClientRect();
      if (r.width < 120 || r.height < 40 || r.height > 700) return false;
      const as = [...e.querySelectorAll("a[href]")].filter((a) => vis(a) && internal(a));
      if (as.length === 0) return false;
      return new Set(as.map((a) => a.getAttribute("href"))).size <= 2;
    });
    // innermost tiles only: drop a candidate that contains another candidate
    const picked = new Map<Element, string>();
    for (const c of cands) if (!cands.some((o) => o !== c && c.contains(o))) picked.set(c, [...c.querySelectorAll("a[href]")].filter((a) => vis(a) && internal(a)).map((a) => a.getAttribute("href"))[0]!);
    const list = [...picked.keys()];
    return list.map((t, i) => {
      t.scrollIntoView({ block: "center" });
      const r = t.getBoundingClientRect();
      const spots: { x: number; y: number }[] = [];
      for (let y = 6; y < r.height - 4; y += 6)
        for (let x = 6; x < r.width - 4; x += 10) {
          const hit = document.elementFromPoint(r.left + x, r.top + y);
          if (!hit || !t.contains(hit)) continue;
          if (hit.closest(interactive)) continue;
          if (Math.min(x, r.width - x) < 24 && Math.min(y, r.height - y) < 24) continue; // rounded corners
          spots.push({ x: Math.round(r.left + x), y: Math.round(r.top + y) });
        }
      t.setAttribute("data-ux5-tile", String(i));
      // a spot from the middle of the spare spots, and one near the right edge
      const mid = spots[Math.floor(spots.length / 2)];
      const right = [...spots].sort((a, b) => b.x - a.x)[0];
      return { i, href: picked.get(t)!, text: (t.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 70), spareSpots: spots.length, mid, right };
    });
  });
  perPage[`${route} @${vp}`] = tiles.map((t) => `${t.text.slice(0, 40)} [spare ${t.spareSpots}]`);
  for (const t of tiles) {
    seen.n++;
    if (t.spareSpots === 0) continue; // the whole tile is controls: nothing blank to press
    for (const [label, spot] of [["middle", t.mid], ["right edge", t.right]] as const) {
      if (!spot) continue;
      await page.goto(route);
      await page.waitForTimeout(1200);
      const again = await page.evaluate((idx) => { // same tiles, same order: re-mark
        return document.querySelector(`[data-ux5-tile="${idx}"]`) !== null;
      }, t.i);
      void again;
      // re-find the tile by its text so the page can be reloaded between presses
      const box = await page.getByText(t.text.slice(0, 25), { exact: false }).first().boundingBox().catch(() => null);
      if (!box) continue;
      await page.evaluate(() => window.scrollTo(0, 0));
      // recompute the spot against the freshly loaded page
      const fresh = await page.evaluate(([txt, which]) => {
        const interactive = "a, button, input, select, textarea, label, summary, [role=button], [role=tab], [role=link], [role=menuitem], [role=option]";
        const root = document.querySelector("main") ?? document.body;
        const host = [...root.querySelectorAll("li, article, div, section")].filter((e) => (e.textContent ?? "").replace(/\s+/g, " ").trim().startsWith(txt as string)).sort((a, b) => (a.textContent ?? "").length - (b.textContent ?? "").length)[0];
        if (!host) return null;
        let t: Element = host;
        for (let p: Element | null = host; p && p !== root; p = p.parentElement) { const cls = typeof p.className === "string" ? p.className : ""; if (/(^|\s)(card|is-row|tile|row|item)(\s|$|-)/.test(cls) || /^(LI|ARTICLE)$/.test(p.tagName)) t = p; if (p.querySelectorAll("a[href]").length > 4) break; }
        t.scrollIntoView({ block: "center" });
        const r = t.getBoundingClientRect();
        const spots: { x: number; y: number }[] = [];
        for (let y = 6; y < r.height - 4; y += 6) for (let x = 6; x < r.width - 4; x += 10) {
          const hit = document.elementFromPoint(r.left + x, r.top + y);
          if (!hit || !t.contains(hit) || hit.closest(interactive)) continue;
          if (Math.min(x, r.width - x) < 24 && Math.min(y, r.height - y) < 24) continue;
          spots.push({ x: Math.round(r.left + x), y: Math.round(r.top + y) });
        }
        if (!spots.length) return null;
        return which === "middle" ? spots[Math.floor(spots.length / 2)] : [...spots].sort((a, b) => b.x - a.x)[0];
      }, [t.text, label === "middle" ? "middle" : "right"] as const);
      if (!fresh) continue;
      const before = page.url();
      const dialogsBefore = await page.locator('[role="dialog"]:visible').count();
      await page.mouse.click(fresh.x, fresh.y);
      await page.waitForTimeout(900);
      const after = page.url();
      const dialogs = await page.locator('[role="dialog"]:visible').count();
      const hrefPath = t.href.split("#")[0]!;
      const moved = after !== before || dialogs > dialogsBefore;
      const right = moved && (hrefPath === "" || after.includes(hrefPath) || dialogs > dialogsBefore);
      if (!right) out.push({ page: route, viewport: vp, tile: t.text, href: t.href, spot: `${label} (${fresh.x},${fresh.y})`, wentTo: moved ? after.replace(/^https?:\/\/[^/]+/, "") : "nothing happened" });
    }
  }
  void headers;
}

for (const vp of [1440, 390]) {
  test(`tile hunt at ${vp}`, async ({ page, workerAccount }) => {
    test.setTimeout(540_000);
    void workerAccount;
    await page.setViewportSize({ width: vp, height: vp > 800 ? 900 : 844 });
    await stage(page);
    // Some kept jobs, so Jobs and Today have rows.
    const ids: string[] = [];
    for (const [title, client] of [["Senior Backend Engineer", "Contoso Mutual"], ["Platform Engineer", "Fabrikam Robotics"], ["Data Engineer", "Northwind Traders"]] as const) {
      const r = await page.request.post("/api/v1/positions", { headers, data: { title, clientName: client, description: "We are looking for a Senior Backend Engineer to build REST APIs with C# and ASP.NET Core, work with SQL Server and Docker, and mentor engineers on a payments team at Contoso Bank.", applyUrl: "https://jobs.example/apply/x", source: "LinkedIn" } });
      if (r.status() === 201) ids.push(((await r.json()) as { id: string }).id);
    }
    const cids: string[] = [];
    for (const [name, company] of [["Dana Lee", "Contoso Mutual"], ["Sam Ortiz", "Northwind Traders"]]) {
      const r = await page.request.post("/api/v1/network/contacts", { headers, data: { name, company } });
      if (r.ok()) cids.push(((await r.json()) as { id: string }).id);
    }
    const routes = ["/today", "/jobs", "/jobs/search", "/jobs/search/T1", ...ids.slice(0, 1).map((i) => `/jobs/${i}`), "/jobs#email", "/prepare", "/prepare#mine", "/prepare/learn", "/prepare/learn/system-design", "/me", "/me/resumes", "/me/profile", "/me/people", "/me/account", "/me/email", "/me/appearance", "/me/portfolio"];
    const out: Find[] = [];
    const seen = { n: 0 };
    for (const route of routes) await huntOne(page, route, vp, out, seen).catch((e) => out.push({ page: route, viewport: vp, tile: "HUNT ERROR " + String(e.message).split("\n")[0], href: "", spot: "", wentTo: "" }));
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(path.join(OUT, `tiles-${vp}.json`), JSON.stringify({ tilesFound: seen.n, perPage, deadTiles: out }, null, 2));
    for (const id of ids) await page.request.delete(`/api/v1/positions/${id}`, { headers });
    for (const id of cids) await page.request.delete(`/api/v1/network/contacts/${id}`, { headers });
    out.push(...[]);
    fs.writeFileSync(path.join(OUT, `tiles-${vp}-contacts.txt`), String(cids.length));
  });
}
