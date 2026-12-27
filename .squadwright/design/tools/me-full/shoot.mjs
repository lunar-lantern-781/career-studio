// Screenshots and measures the "Me in full" options. Needs a static server on 4120 at the project root
// (python3 -m http.server 4120). Run from the project root: node .squadwright/design/tools/me-full/shoot.mjs
// Add "compare" to shoot only compare.html (after build.mjs has been re-run with the measures).
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..", "..", "..");
const { chromium } = createRequire(join(root, "apps", "web", "package.json"))("playwright");
const base = "http://localhost:4120/.squadwright/design/me-full/";
const shots = join(here, "..", "..", "me-full", "shots");

const measure = () => {
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const lum = ({ r, g, b }) => { const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const bgOf = (el) => { const L = []; for (let n = el; n; n = n.parentElement) { const c = parse(getComputedStyle(n).backgroundColor); if (c && c.a > 0) { L.push(c); if (c.a >= 1) break; } } let o = { r: 255, g: 255, b: 255 }; if (!L.length || L[L.length - 1].a < 1) { const b = parse(getComputedStyle(document.body).backgroundColor); if (b) o = b; } for (const l of L.reverse()) o = { r: l.r * l.a + o.r * (1 - l.a), g: l.g * l.a + o.g * (1 - l.a), b: l.b * l.a + o.b * (1 - l.a) }; return o; };
  const H = innerHeight, vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden"; };
  const bar = document.querySelector(".bbar"); const barTop = bar && vis(bar) ? bar.getBoundingClientRect().top : H;
  let words = 0; const fails = [];
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) {
    const t = w.currentNode, s = t.textContent.trim(); if (!s) continue;
    const el = t.parentElement; if (!el || el.closest(".present,.sr-only,script,style") || !vis(el)) continue;
    const rg = document.createRange(); rg.selectNodeContents(t); const r = rg.getBoundingClientRect();
    if (r.height === 0 || r.right < 0 || r.left > innerWidth) continue;
    if (r.top < H && r.bottom > 0) words += s.split(/\s+/).filter((x) => /[\w$£]/.test(x)).length;
    const cs = getComputedStyle(el), fg = parse(cs.color), bg = bgOf(el);
    const f = { r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a) };
    const [hi, lo] = [lum(f), lum(bg)].sort((x, y) => y - x), ratio = (hi + .05) / (lo + .05);
    const size = parseFloat(cs.fontSize), large = size >= 24 || (size >= 18.66 && +cs.fontWeight >= 700);
    if (ratio < (large ? 3 : 4.5)) fails.push(`${ratio.toFixed(2)} "${s.slice(0, 30)}"`);
  }
  const filled = [...document.querySelectorAll(".app .btn-primary")].filter(vis);
  const prEl = [...document.querySelectorAll(".app [data-primary]")].find(vis) ?? [...document.querySelectorAll(".app [data-primary-me]")].find(vis);
  const pr = prEl?.getBoundingClientRect();
  const small = [...document.querySelectorAll(".app a, .app button, .bbar a, .tbar a")].filter(vis).filter((e) => { const r = e.getBoundingClientRect(); return r.top < H && r.right > 0 && r.left < innerWidth && (r.height < 40 || r.width < 40); }).map((e) => `${e.textContent.trim().slice(0, 20) || e.getAttribute("aria-label")} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`);
  return { words, filled: filled.length, primary: prEl?.textContent.trim().slice(0, 30), primaryBottom: Math.round(pr?.bottom ?? -1), visibleBottom: Math.round(barTop), primaryAbove: pr ? pr.bottom <= barTop : false, overflowX: document.documentElement.scrollWidth > innerWidth + 1, contrastFails: fails, smallTargets: small };
};

const browser = await chromium.launch();
if (process.argv[2] !== "compare") {
  const report = {};
  for (const k of ["a", "b", "c"]) {
    for (const s of ["me", "profile", "people"]) {
      const runs = [["phone", 390, 844, ""], ["phone-dark", 390, 844, "&dark"], ["desktop", 1440, 900, ""], ["desktop-dark", 1440, 900, "&dark"]];
      for (const [name, width, height, q] of runs) {
        const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: name.startsWith("phone") ? 2 : 1 });
        await page.goto(`${base}option-${k}.html?screen=${s}${q}`); await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: join(shots, `option-${k}-${s}-${name}.png`) });
        report[`${k}/${s}-${name}`] = await page.evaluate(measure);
        await page.close();
      }
    }
    const page = await browser.newPage({ viewport: { width: 1520, height: 1400 }, deviceScaleFactor: 1 });
    await page.goto(`${base}option-${k}.html`); await page.waitForTimeout(1200);
    await page.screenshot({ path: join(shots, `option-${k}-sheet.png`), fullPage: true }); await page.close();
  }
  writeFileSync(join(shots, "measures.json"), JSON.stringify(report, null, 1));
  for (const [k, v] of Object.entries(report)) console.log(k, JSON.stringify({ ...v, contrastFails: v.contrastFails.length ? v.contrastFails : 0, smallTargets: v.smallTargets.length ? v.smallTargets : 0 }));
}
const cp = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await cp.goto(`${base}compare.html`); await cp.waitForTimeout(600);
await cp.screenshot({ path: join(shots, "compare.png"), fullPage: true });
await browser.close();
