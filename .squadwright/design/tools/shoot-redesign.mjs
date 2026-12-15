// Screenshots every built redesign mockup (desktop light) into redesign/shots/,
// audits desktop light and dark and phone light (ALL_SHOTS=1 saves every render),
// and measures what can be measured: sideways overflow, text contrast (WCAG AA) and whether the screen's main
// action (the element marked data-primary) is inside the first viewport.
// Run from the project root:  node .squadwright/design/tools/shoot-redesign.mjs [a|b|c ...]
// Uses Playwright from apps/web/node_modules; static files only, no server.
import { createRequire } from "node:module";
import { readdirSync, mkdirSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const projectRoot = join(here, "..", "..", "..");
const require = createRequire(join(projectRoot, "apps", "web", "package.json"));
const { chromium } = require("playwright");

const root = join(here, "..", "redesign");
const shots = join(root, "shots");
mkdirSync(shots, { recursive: true });
const dirs = process.argv.slice(2).length ? process.argv.slice(2) : ["a", "b"];
const sizes = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "phone", width: 390, height: 844 },
];

const audit = () => {
  const parse = (c) => {
    const m = c.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const lum = ({ r, g, b }) => {
    const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const bgOf = (el) => {
    const layers = [];
    for (let n = el; n; n = n.parentElement) {
      const c = parse(getComputedStyle(n).backgroundColor);
      if (c && c.a > 0) {
        layers.push(c);
        if (c.a >= 1) break;
      }
    }
    let out = { r: 255, g: 255, b: 255 };
    for (const l of layers.reverse()) out = { r: l.r * l.a + out.r * (1 - l.a), g: l.g * l.a + out.g * (1 - l.a), b: l.b * l.a + out.b * (1 - l.a) };
    return out;
  };
  const fails = [];
  const seen = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const t = walker.currentNode;
    if (!t.textContent.trim()) continue;
    const el = t.parentElement;
    if (!el || seen.has(el)) continue;
    seen.add(el);
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || el.closest("[hidden],.sr-only,[aria-hidden=true]") || el.offsetParent === null && cs.position !== "fixed") continue;
    const fg = parse(cs.color);
    if (!fg) continue;
    const bg = bgOf(el);
    const f = { r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a) };
    const [hi, lo] = [lum(f), lum(bg)].sort((x, y) => y - x);
    const ratio = (hi + 0.05) / (lo + 0.05);
    const size = parseFloat(cs.fontSize);
    const large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700);
    if (ratio < (large ? 3 : 4.5)) fails.push(`${ratio.toFixed(2)} "${t.textContent.trim().slice(0, 40)}"`);
  }
  const primary = document.querySelector("[data-primary]");
  const pr = primary?.getBoundingClientRect();
  return {
    overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
    contrastFails: fails.slice(0, 12),
    contrastFailCount: fails.length,
    primaryAboveFold: pr ? pr.bottom <= window.innerHeight && pr.top >= 0 : null,
    primaryText: primary?.textContent.trim().slice(0, 40) ?? null,
  };
};

const browser = await chromium.launch();
const report = {};
for (const dir of dirs) {
  const files = readdirSync(join(root, dir)).filter((f) => f.endsWith(".html"));
  for (const size of sizes) {
    for (const mode of size.name === "phone" ? ["light"] : ["light", "dark"]) {
      const page = await browser.newPage({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: 1 });
      for (const f of files) {
        const name = f.replace(/\.html$/, "");
        const url = pathToFileURL(join(root, dir, f)).href + `?mode=${mode}`;
        await page.goto(url);
        await page.waitForTimeout(80);
        report[`${dir}/${name}/${size.name}/${mode}`] = await page.evaluate(audit);
        // One saved screenshot per screen per direction (desktop, light); the other renders are audited only.
        if (size.name === "desktop" && mode === "light" || process.env.ALL_SHOTS) await page.screenshot({ path: join(shots, `${dir}-${name}-${size.name}-${mode}.png`), fullPage: true });
      }
      await page.close();
    }
  }
}
await browser.close();
writeFileSync(join(here, "..", "..", "tmp", "redesign-audit.json"), JSON.stringify(report, null, 1));
for (const [k, v] of Object.entries(report)) {
  const bad = v.overflowX || v.contrastFailCount || v.primaryAboveFold === false;
  if (bad) console.log(k, JSON.stringify(v));
}
console.log(`audited ${Object.keys(report).length} renders`);
