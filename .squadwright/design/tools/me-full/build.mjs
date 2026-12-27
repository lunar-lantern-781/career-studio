// Builds the "Me in full" layout options (Sprint 04b, story 4) into .squadwright/design/me-full/.
// Each option-<x>.html is self-contained. Opened plainly it is a presentation: three phone frames and three desktop
// frames (iframes of itself). With ?screen=me|profile|people it is that screen alone, responsive, for measuring.
// Flags: dark. Fictional data only (Avery Lin, Contoso, Northwind Traders, Woodgrove Bank, Fabrikam, Tailspin Toys).
// Run from the project root: node .squadwright/design/tools/me-full/build.mjs  (re-run after shoot.mjs to fill compare.html)
import { writeFileSync, mkdirSync, existsSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "..", "..", "me-full");
mkdirSync(join(out, "shots"), { recursive: true });

// D's hand-drawn icon set (as in today-quick), plus the Me items drawn in the same hand.
const P = {
  today: '<circle cx="12" cy="12.2" r="4.3"/><path d="M12 3.1v2.3M12 18.8v2.2M3.2 12.1h2.3M18.6 12.3h2.2M5.7 5.8l1.6 1.6M16.8 16.9l1.5 1.5M5.8 18.3l1.6-1.6M16.7 7.4l1.6-1.6"/>',
  jobs: '<path d="M4.1 8.6c0-1 .6-1.7 1.6-1.7h12.6c1 0 1.7.7 1.7 1.7v9.1c0 1-.7 1.6-1.7 1.6H5.7c-1 0-1.6-.6-1.6-1.6z"/><path d="M9 6.8V5.7c0-.8.5-1.3 1.3-1.3h3.4c.8 0 1.3.5 1.3 1.3v1.1M4.3 12.3c5.1 1.9 10.4 1.9 15.4 0"/>',
  prepare: '<path d="M5 5.6c4.6-1.4 9.4-1.4 14 0 .8 2.9.8 5.8 0 8.6-2.8.8-5.6 1.1-8.4.8l-4.3 3.5.4-3.9c-.7-.2-1.3-.3-1.7-.5-.8-2.8-.8-5.6 0-8.5z"/><path d="M9 10h.01M12 10h.01M15 10h.01"/>',
  me: '<circle cx="12" cy="8.2" r="3.9"/><path d="M4.4 20.4c1.4-3.9 4.3-5.8 7.6-5.8s6.3 1.9 7.7 5.8"/>',
  doc: '<path d="M7 3.8h7.2l4 4V19c0 .7-.6 1.3-1.3 1.3H7c-.7 0-1.3-.6-1.3-1.3V5.1c0-.7.6-1.3 1.3-1.3z"/><path d="M14 4v4h4M8.8 12.4h6.4M8.8 15.8h4.4"/>',
  people: '<circle cx="9" cy="8.6" r="3.3"/><path d="M3.4 19.4c.9-3.3 3-5 5.6-5s4.7 1.7 5.6 5"/><path d="M15.2 5.6c1.6.1 2.9 1.4 2.9 3.1 0 1.6-1.2 2.9-2.8 3.1M17.2 14.6c1.8.6 3 2.2 3.5 4.6"/>',
  globe: '<circle cx="12" cy="12" r="8.2"/><path d="M3.9 12h16.2M12 3.8c2.3 2.3 3.4 5 3.4 8.2s-1.1 5.9-3.4 8.2c-2.3-2.3-3.4-5-3.4-8.2S9.7 6.1 12 3.8z"/>',
  mail: '<path d="M3.8 7.2c0-1 .7-1.7 1.7-1.7h13c1 0 1.7.7 1.7 1.7v9.6c0 1-.7 1.7-1.7 1.7h-13c-1 0-1.7-.7-1.7-1.7z"/><path d="M4.4 6.8c2.6 2.3 5 4 7.6 5.6 2.6-1.6 5-3.3 7.6-5.6"/>',
  look: '<circle cx="12" cy="12" r="8.1"/><path d="M12 3.9v16.2c4.4 0 8.1-3.6 8.1-8.1S16.4 3.9 12 3.9z" fill="currentColor"/>',
  key: '<circle cx="8.3" cy="14.6" r="4.1"/><path d="M11.3 11.7l7.6-7.5M16.2 6.8l2.3 2.3M14 9l1.9 1.9"/>',
  sliders: '<path d="M4.5 7.5h9M17.5 7.5h2M4.5 16.5h2M10.5 16.5h9"/><circle cx="15.5" cy="7.5" r="2"/><circle cx="8.5" cy="16.5" r="2"/>',
  out: '<path d="M14.2 4.6H7c-1 0-1.7.7-1.7 1.7v11.4c0 1 .7 1.7 1.7 1.7h7.2"/><path d="M10.4 12h9.4M16.6 8.6l3.3 3.4-3.3 3.4"/>',
  chev: '<path d="M9.6 5.8c2.1 2 4.2 4.1 6 6.2-1.8 2.1-3.9 4.2-6 6.2"/>',
  back: '<path d="M19.4 12.2c-4.9.3-9.6.2-14.4 0M10.3 6.3c-1.9 2-3.6 3.9-5.3 5.9 1.7 1.9 3.4 3.8 5.3 5.6"/>',
  check: '<path d="M5.4 12.6l4 4 9.2-9.6"/>',
  search: '<circle cx="10.6" cy="10.4" r="6.3"/><path d="M15.3 15.4c1.7 1.5 3.1 3 4.5 4.6"/>',
  plus: '<path d="M12 5.2v13.6M5.2 12h13.6"/>',
  link: '<path d="M10.2 13.8c1.4 1.4 3.4 1.3 4.7 0l3-3c1.3-1.3 1.3-3.4 0-4.7s-3.4-1.3-4.7 0l-1 1M13.8 10.2c-1.4-1.4-3.4-1.3-4.7 0l-3 3c-1.3 1.3-1.3 3.4 0 4.7s3.4 1.3 4.7 0l1-1"/>',
};
const ic = (n, cls = "ic") => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`;

const css = `
@font-face { font-family: "Plus Jakarta Sans"; src: url("../../../apps/web/src/fonts/PlusJakartaSans-latin.woff2") format("woff2"); font-weight: 200 800; font-display: swap; }
:root {
  --font: "Plus Jakarta Sans", "Avenir Next", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
  --t-xs: 12.5px; --t-sm: 14px; --t-base: 15.5px; --t-md: 17px; --t-lg: 21px;
  --r-sm: 10px; --r-in: 14px; --r: 16px; --r-lg: 24px; --r-xl: 32px; --r-pill: 999px;
  --ease: cubic-bezier(.3,.7,.2,1); --dur: 160ms;
  --bg: #FBF7F2; --surface: #FFFFFF; --surface-2: #F6F0E8; --surface-3: #EFE7DC; --line: #ECE2D6; --line-strong: #D6C7B6;
  --text: #2B2420; --text-2: #5C5048; --text-3: #6E6158;
  --primary: #C4472D; --primary-fg: #FFFFFF; --ink: #2B2420; --ink-fg: #FFF8F1; --focus: #1F5FBF;
  --peach: #FFE4D4; --peach-ink: #8A3518; --peach-line: #F7C7AC;
  --mint: #DAF1E3; --mint-ink: #1C5E3F; --sky: #DCEAFB; --sky-ink: #1E4C82; --butter: #FFEFC2; --butter-ink: #6A4E06; --butter-line: #F2D684;
  --shadow-1: 0 1px 2px rgba(74,48,24,.06), 0 2px 6px -2px rgba(74,48,24,.06);
  --shadow-3: 0 2px 4px rgba(74,48,24,.05), 0 24px 48px -20px rgba(74,48,24,.30);
  color-scheme: light;
}
html[data-mode=dark] {
  --bg: #191513; --surface: #231E1A; --surface-2: #2B2520; --surface-3: #342D27; --line: #3A322B; --line-strong: #52473D;
  --text: #F5EDE5; --text-2: #D2C4B7; --text-3: #B4A496;
  --primary: #F2876A; --primary-fg: #2A1209; --ink: #F5EDE5; --ink-fg: #1E1915; --focus: #8DB8F5;
  --peach: #3E2518; --peach-ink: #FFC3A6; --peach-line: #6A3B25;
  --mint: #1A3528; --mint-ink: #A3E2BF; --sky: #1B2C42; --sky-ink: #AACBF4; --butter: #372D12; --butter-ink: #F3D684; --butter-line: #5E4D1E;
  --shadow-1: 0 1px 2px rgba(0,0,0,.3); --shadow-3: 0 2px 4px rgba(0,0,0,.3), 0 24px 48px -20px rgba(0,0,0,.7);
  color-scheme: dark;
}
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: var(--font); font-size: var(--t-base); font-weight: 450; line-height: 1.55; color: var(--text); background: var(--bg); -webkit-font-smoothing: antialiased; }
button, input, select { font: inherit; color: inherit; }
button { cursor: pointer; background: none; border: 0; text-align: left; }
a { color: inherit; }
ul { list-style: none; }
.ic { width: 20px; height: 20px; flex: none; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }

/* presentation vs screen */
html:not(.is-screen) .app, html:not(.is-screen) .tbar, html:not(.is-screen) .bbar { display: none; }
html.is-screen .present { display: none; }
.present { padding: 40px 48px 64px; background: #EDE6DC; min-height: 100vh; color: #2B2420; }
.present h1 { font-size: 32px; font-weight: 800; letter-spacing: -0.03em; line-height: 1.1; }
.present .lede { max-width: 72ch; margin-top: 10px; color: #5C5048; font-size: var(--t-md); }
.present .why { display: grid; grid-template-columns: repeat(3, minmax(0, 320px)); gap: 24px; margin: 24px 0 8px; }
.present .why p { font-size: var(--t-sm); color: #5C5048; }
.present .why b { display: block; color: #2B2420; margin-bottom: 2px; }
.present .metrics { margin-top: 18px; font-size: var(--t-sm); color: #5C5048; max-width: 100ch; }
.present .toggles { display: flex; gap: 8px; margin: 18px 0 24px; font-size: var(--t-sm); }
.present .toggles a { padding: 6px 14px; border-radius: 999px; border: 1px solid #D6C7B6; text-decoration: none; font-weight: 650; background: #FBF7F2; }
.present .toggles a[aria-current] { background: #2B2420; color: #FFF8F1; border-color: #2B2420; }
.frames { display: flex; flex-wrap: wrap; gap: 32px 40px; align-items: flex-start; }
.frames + .frames { margin-top: 40px; }
.frames figcaption { margin-top: 10px; font-size: var(--t-sm); font-weight: 650; color: #5C5048; }
.fr { display: block; border: 0; background: #fff; }
.fr-phone { width: 390px; height: 844px; border-radius: 36px; box-shadow: 0 2px 4px rgba(74,48,24,.08), 0 30px 60px -30px rgba(74,48,24,.45); }
.fr-desk-wrap { width: 720px; height: 450px; overflow: hidden; border-radius: 10px; box-shadow: 0 2px 4px rgba(74,48,24,.08), 0 30px 60px -30px rgba(74,48,24,.45); }
.fr-desk { width: 1440px; height: 900px; transform: scale(.5); transform-origin: 0 0; }

/* ---------- shell ---------- */
.app { padding: 14px 16px 120px; }
.tbar { display: none; }
.bbar { position: fixed; left: 10px; right: 10px; bottom: 10px; z-index: 5; display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; padding: 6px; border: 1px solid var(--line); border-radius: 26px; background: var(--surface); box-shadow: var(--shadow-3); }
.bbar a { position: relative; display: grid; justify-items: center; gap: 2px; min-height: 56px; padding: 7px 0 6px; border-radius: 20px; font-size: var(--t-xs); font-weight: 650; color: var(--text-2); text-decoration: none; }
.bbar a[aria-current] { background: var(--peach); color: var(--peach-ink); }
.bbar .ic { width: 22px; height: 22px; }
.bbar .n { position: absolute; top: 3px; left: calc(50% + 6px); min-width: 19px; padding: 0 5px; border-radius: 999px; background: var(--butter); color: var(--butter-ink); font-size: 11.5px; font-weight: 800; line-height: 19px; }

/* ---------- shared pieces ---------- */
.btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 44px; padding: 0 18px; border-radius: var(--r-pill); font-weight: 700; font-size: var(--t-sm); text-decoration: none; white-space: nowrap; }
.btn-primary { min-height: 48px; padding: 0 24px; background: var(--primary); color: var(--primary-fg); font-size: var(--t-base); box-shadow: 0 1px 0 rgba(255,255,255,.25) inset, 0 10px 20px -10px rgba(196,71,45,.6); }
.btn-line { border: 1px solid var(--line-strong); background: var(--surface); color: var(--text); }
.btn .ic { width: 18px; height: 18px; }
.cnt { display: inline-block; padding: 0 8px; border-radius: 999px; background: var(--surface-3); color: var(--text-2); font-size: 12px; font-weight: 800; line-height: 20px; }
.cnt.due { background: var(--butter); color: var(--butter-ink); }
.tag { display: inline-flex; align-items: center; padding: 1px 9px; border-radius: 999px; font-size: var(--t-xs); font-weight: 700; white-space: nowrap; }
.t-sky { background: var(--sky); color: var(--sky-ink); } .t-mint { background: var(--mint); color: var(--mint-ink); } .t-butter { background: var(--butter); color: var(--butter-ink); } .t-peach { background: var(--peach); color: var(--peach-ink); } .t-plain { background: var(--surface-3); color: var(--text-2); }
.co { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 14px; font-size: 13px; font-weight: 800; flex: none; }
.back { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 14px 0 10px; margin: 0 0 6px -6px; border-radius: 999px; font-size: var(--t-sm); font-weight: 700; color: var(--text-2); text-decoration: none; }
.ph h1 { font-size: 28px; font-weight: 800; letter-spacing: -0.03em; line-height: 1.1; }
.ph .sub { margin-top: 4px; color: var(--text-2); font-size: var(--t-sm); }
.ph .acts { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }
.parts { display: flex; gap: 4px; margin: 18px -16px 0; padding: 0 16px 2px; overflow-x: auto; scrollbar-width: none; }
.parts button { display: inline-flex; align-items: center; gap: 6px; flex: none; min-height: 44px; padding: 0 14px; border-radius: 999px; font-size: var(--t-sm); font-weight: 700; color: var(--text-2); border: 1px solid transparent; }
.parts button[aria-selected=true] { background: var(--surface); border-color: var(--line-strong); color: var(--text); box-shadow: var(--shadow-1); }
.card { margin-top: 14px; padding: 18px; border: 1px solid var(--line); border-radius: var(--r-lg); background: var(--surface); }
.card h2 { font-size: var(--t-md); font-weight: 750; letter-spacing: -0.01em; }
.facts { display: grid; gap: 12px; margin-top: 12px; }
.facts dt { color: var(--text-2); font-size: var(--t-xs); font-weight: 650; }
.facts dd { font-size: var(--t-base); }
.facts a { text-underline-offset: 3px; }
.links { display: flex; flex-wrap: wrap; gap: 6px 14px; }
.ph-only { } .desk-only { display: none !important; }

/* People */
.ov { margin-top: 4px; color: var(--text-2); font-size: var(--t-sm); }
.ov b { color: var(--text); font-weight: 700; }
.duecard { margin-top: 14px; padding: 16px; border-radius: 20px; background: var(--peach); color: var(--peach-ink); }
.duecard .who { display: grid; grid-template-columns: 44px 1fr; gap: 12px; align-items: center; }
.duecard .co { background: var(--surface); color: var(--peach-ink); }
.duecard b { display: block; color: var(--text); font-size: var(--t-base); }
html[data-mode=dark] .duecard b { color: var(--ink); }
.duecard p { font-size: var(--t-sm); }
.duecard .btn-primary { margin: 12px 0 0 56px; }
.clist { margin-top: 12px; border: 1px solid var(--line); border-radius: var(--r-lg); background: var(--surface); overflow: hidden; }
.clist li + li { border-top: 1px solid var(--line); }
.clist a { display: grid; grid-template-columns: 44px minmax(0,1fr) auto; gap: 2px 12px; align-items: center; min-height: 68px; padding: 10px 14px; text-decoration: none; }
.clist .co { grid-row: span 2; }
.clist b { font-size: var(--t-base); font-weight: 700; line-height: 1.3; }
.clist small { grid-column: 2 / -1; color: var(--text-2); font-size: var(--t-sm); line-height: 1.3; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.clist .tag { grid-column: 3; grid-row: 1; }
.clist a[aria-current] { background: var(--surface-2); box-shadow: inset 3px 0 0 var(--primary); }
.grp { margin: 16px 4px 0; color: var(--text-2); font-size: var(--t-sm); font-weight: 700; }
.cd { display: none; }
.cd-head { display: flex; align-items: center; gap: 14px; }
.cd-head .co { width: 56px; height: 56px; border-radius: 18px; font-size: 16px; }
.cd-head h2 { font-size: 24px; font-weight: 800; letter-spacing: -0.02em; line-height: 1.15; }
.cd-head p { color: var(--text-2); font-size: var(--t-sm); }
.cd-head .btn { margin-left: auto; }
.cd-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px 32px; margin-top: 20px; }
.cd .stand { display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 0 14px; border: 1px solid var(--line-strong); border-radius: var(--r-in); background: var(--surface); font-weight: 650; font-size: var(--t-sm); }
.cd .stand .ic { margin-left: auto; transform: rotate(90deg); width: 16px; height: 16px; }
.cd .rem { grid-row: span 2; align-self: start; }
.cd .rem { padding: 14px 16px; border-radius: 18px; background: var(--peach); color: var(--peach-ink); font-size: var(--t-sm); }
.cd .rem strong { display: block; color: var(--text); font-size: var(--t-base); }
html[data-mode=dark] .cd .rem strong { color: var(--ink); }
.cd .rem .btn-primary { margin-top: 12px; }
.cd h3 { color: var(--text-2); font-size: var(--t-xs); font-weight: 700; margin-bottom: 6px; }
.cd .msg { padding: 12px 14px; border: 1px solid var(--line); border-radius: var(--r); font-size: var(--t-sm); }
.cd .msg small { display: block; color: var(--text-2); font-size: var(--t-xs); font-weight: 650; }
.seg { display: flex; gap: 4px; padding: 4px; border: 1px solid var(--line); border-radius: 999px; background: var(--surface-2); }
.seg button { flex: 1; display: inline-flex; justify-content: center; align-items: center; gap: 6px; min-height: 44px; border-radius: 999px; font-size: var(--t-sm); font-weight: 700; color: var(--text-2); }
.seg button[aria-selected=true] { background: var(--surface); color: var(--text); box-shadow: var(--shadow-1); }

.people .ph { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
.people .ph .acts { margin-top: 0; flex-wrap: nowrap; }
.add { width: 44px; padding: 0; }
.add span { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
@media (min-width: 761px) { .add { width: auto; padding: 0 18px; } .add span { position: static; width: auto; height: auto; clip: auto; } }
/* phone: one screen at a time */
html[data-screen=me] .pane { display: none; }
html:not([data-screen=me]) .index { display: none; }
html[data-screen=profile] .people, html[data-screen=people] .profile { display: none; }

@media (min-width: 761px) {
  .bbar { display: none; }
  .tbar { display: flex; align-items: center; gap: 6px; height: 60px; padding: 0 48px; border-bottom: 1px solid var(--line); background: var(--bg); }
  .brand { display: flex; align-items: center; gap: 10px; margin-right: 14px; font-weight: 800; font-size: 17px; letter-spacing: .04em; }
  .brand i { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 10px; background: var(--peach); color: var(--peach-ink); font-style: normal; }
  .tbar a { display: flex; align-items: center; gap: 8px; min-height: 40px; padding: 0 14px; border-radius: 999px; text-decoration: none; font-weight: 650; font-size: var(--t-sm); color: var(--text-2); }
  .tbar a[aria-current] { background: var(--peach); color: var(--peach-ink); }
  .tbar .n { padding: 0 7px; border-radius: 999px; background: var(--butter); color: var(--butter-ink); font-size: 12px; font-weight: 800; }
  .tbar .me { margin-left: auto; padding: 0 14px 0 4px; }
  .tbar .me i { display: grid; place-items: center; width: 32px; height: 32px; border-radius: 999px; background: var(--surface); color: var(--peach-ink); font-style: normal; font-size: 12px; font-weight: 800; }
  .app { padding: 28px 48px 48px; }
  html[data-screen] .pane, html[data-screen] .index { display: block; }
  html[data-screen=me] .people { display: none; }
  .back { display: none; }
  .ph-only { display: none !important; } .desk-only { display: block; }
  .ph { display: flex; align-items: flex-start; justify-content: space-between; gap: 24px; }
  .ph h1 { font-size: 34px; }
  .ph .acts { margin-top: 0; flex-direction: row-reverse; }
  .parts { margin: 20px 0 0; padding: 0; }
  .card { padding: 22px 24px; }
  .facts { grid-template-columns: 1fr 1fr; gap: 16px 32px; }
  .facts .wide { grid-column: 1 / -1; }
  .duecard { display: none; }
  .split { display: grid; grid-template-columns: 340px minmax(0,1fr); gap: 24px; align-items: start; margin-top: 16px; }
  .split .clist { margin-top: 0; }
  .cd { display: block; padding: 24px; border: 1px solid var(--line); border-radius: var(--r-lg); background: var(--surface); }
}
`;

/* ---------- fictional content ---------- */
const P_ = { name: "Avery Lin", email: "avery.lin@example.com" };
const tbar = `<header class="tbar"><span class="brand"><i>${ic("check")}</i>CAREER STUDIO</span>
<a href="#">${ic("today")}Today <span class="n">3</span></a><a href="#">${ic("jobs")}Jobs</a><a href="#">${ic("prepare")}Prepare</a>
<a href="#" class="me" aria-current="page"><i aria-hidden="true">AL</i>Me</a></header>`;
const bbar = `<nav class="bbar" aria-label="Places"><a href="#">${ic("today")}Today<span class="n">3</span></a><a href="#">${ic("jobs")}Jobs</a><a href="#">${ic("prepare")}Prepare</a><a href="#" aria-current="page">${ic("me")}Me</a></nav>`;
const back = `<a class="back" href="#">${ic("back")}Me</a>`;

const profilePane = `<section class="profile" aria-labelledby="pf-h">${back}
<header class="ph"><div><h1 id="pf-h">Profile</h1><p class="sub">Resumes start from what is here.</p></div>
<div class="acts"><button class="btn btn-primary" data-primary>Edit profile</button><button class="btn btn-line">Fill from my resume</button></div></header>
<div class="parts" role="tablist" aria-label="Profile parts"><button role="tab" aria-selected="true">About you</button><button role="tab" aria-selected="false">Target role</button><button role="tab" aria-selected="false">Experience <span class="cnt">4</span></button><button role="tab" aria-selected="false">Projects <span class="cnt">3</span></button><button role="tab" aria-selected="false">Education &amp; certifications</button><button role="tab" aria-selected="false">Skills <span class="cnt">24</span></button><button role="tab" aria-selected="false">Resume</button></div>
<div class="card"><h2>About you</h2><dl class="facts">
<div><dt>Name</dt><dd>Avery Lin</dd></div>
<div><dt>Headline</dt><dd>Data engineer, 7 years in streaming pipelines</dd></div>
<div><dt>Based in</dt><dd>Chicago, IL · open to remote</dd></div>
<div><dt>Email</dt><dd>${P_.email}</dd></div>
<div class="wide"><dt>Links</dt><dd class="links"><a href="#">github.com/averylin-example</a><a href="#">avery.example.com</a></dd></div>
</dl></div></section>`;

const contacts = [
  ["PR", "t-peach", "Priya Raman", "Talent partner · Contoso", '<span class="tag t-butter">Due today</span>'],
  ["LH", "t-butter", "Lena Hart", "Agency recruiter · Tailspin Toys", '<span class="tag t-butter">Due today</span>'],
  ["MO", "t-sky", "Marcus Ochoa", "Eng. manager · Northwind Traders", '<span class="tag t-mint">Replied</span>'],
  ["DW", "t-mint", "Dana Whitfield", "Recruiter · Woodgrove Bank", '<span class="tag t-plain">Waiting</span>'],
  ["JB", "t-sky", "Jonas Berg", "Head of data · Fabrikam", '<span class="tag t-plain">Saved</span>'],
];
const clist = (from = 0, current = true) => `<ul class="clist" aria-label="Your contacts">${contacts.slice(from).map(([i, t, n, m, tag], k) => `<li><a href="#"${current && k === 0 && from === 0 ? ' aria-current="true"' : ""}><span class="co ${t}" aria-hidden="true">${i}</span><b>${n}</b><small>${m}</small>${tag}</a></li>`).join("")}</ul>`;
const dueCard = `<div class="duecard"><div class="who"><span class="co" aria-hidden="true">PR</span><div><b>Follow up with Priya Raman</b><p>Contoso · sent 12 Dec, no answer yet</p></div></div><a class="btn btn-primary" href="#" data-primary>Write a message</a></div>`;
const detail = `<article class="cd" aria-labelledby="cd-h"><div class="cd-head"><span class="co t-peach" aria-hidden="true">PR</span><div><h2 id="cd-h">Priya Raman</h2><p>Talent partner at Contoso</p></div><a class="btn btn-line" href="#">${ic("link")}Their profile</a></div>
<div class="cd-grid"><div><h3>Where it stands</h3><div class="stand">Waiting for their answer ${ic("chev")}</div></div>
<div class="rem"><strong>Follow up today</strong>Senior data engineer role<br><a class="btn btn-primary" href="#" data-primary>Write a message</a></div>
<div><h3>Messages</h3><p class="msg"><small>Sent 12 Dec</small>Thanks for Tuesday’s call…</p></div>
<div><h3>Jobs</h3><p class="msg">Senior data engineer · Contoso</p></div></div></article>`;

/* ---------- options ---------- */
const row = (icon, label, hint, extra = "", attrs = "") => `<li><a href="#"${attrs}><span class="ii">${ic(icon)}</span><span class="lb"><b>${label}</b>${hint ? `<small>${hint}</small>` : ""}</span>${extra}${ic("chev", "ic chev")}</a></li>`;

const options = {
  a: {
    title: "A. Side index: Me works like a settings app",
    lede: "The bar's Me opens Me. On a wide screen the index sits on the left and Profile opens beside it, so Profile is 0 clicks and People 1. On a phone Me is the list, and each row is one tap. Every page keeps its address (/me/profile, /me/people, /me/email…).",
    why: [
      ["Index", "Seven rows in two groups (Your things, Settings) and Sign out at the foot, exactly today's items. Hints show on the phone only."],
      ["People", "Today's four tabs stay: Contacts, Find recruiters, Messages, Reminders. Contacts is a list with the chosen contact beside it."],
      ["Cost", "Smallest change: one shared layout around the pages that exist. The desktop account dropdown becomes a plain Me link."],
    ],
    clicks: "From the bar's Me: Profile 1 on a phone, 0 on desktop (it opens there). People 1. Email, Appearance, Account 1. Sign out 1.",
    css: `
.index .who { display: none; }
.idx h2 { margin: 18px 6px 8px; color: var(--text-2); font-size: var(--t-sm); font-weight: 700; }
.idx ul { border: 1px solid var(--line); border-radius: var(--r-lg); background: var(--surface); overflow: hidden; }
.idx li + li { border-top: 1px solid var(--line); }
.idx a, .idx .out { display: grid; grid-template-columns: 40px minmax(0,1fr) auto auto; align-items: center; gap: 12px; width: 100%; min-height: 62px; padding: 8px 12px; text-decoration: none; }
.idx .ii { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 12px; background: var(--surface-2); color: var(--primary); }
.idx .lb b { display: block; font-weight: 700; line-height: 1.3; }
.idx .lb small { display: block; color: var(--text-2); font-size: var(--t-sm); line-height: 1.3; }
.idx .chev { width: 18px; height: 18px; color: var(--text-3); }
.idx .out { margin-top: 12px; min-height: 52px; border: 1px solid var(--line); border-radius: var(--r-lg); background: var(--surface); font-weight: 700; color: var(--text-2); grid-template-columns: 40px 1fr; }
.idx .out .ii { background: none; color: var(--text-2); }
.idx-head h1 { font-size: 28px; font-weight: 800; letter-spacing: -0.03em; }
.idx-head p { color: var(--text-2); font-size: var(--t-sm); }
@media (min-width: 761px) {
  .me { display: grid; grid-template-columns: 232px minmax(0,1fr); gap: 40px; align-items: start; }
  .index { position: sticky; top: 28px; }
  .idx-head h1 { font-size: 15.5px; font-weight: 750; letter-spacing: 0; }
  .idx-head p { font-size: var(--t-xs); overflow-wrap: anywhere; }
  .idx h2 { margin: 18px 10px 4px; font-size: var(--t-xs); }
  .idx ul { border: 0; background: none; border-radius: 0; }
  .idx li + li { border: 0; }
  .idx a, .idx .out { grid-template-columns: 22px 1fr auto; min-height: 44px; padding: 0 10px; gap: 10px; border-radius: 12px; font-size: var(--t-sm); }
  .idx .ii { width: auto; height: auto; background: none; color: var(--text-2); }
  .idx .lb small, .idx .chev { display: none; }
  .idx a[aria-current] { background: var(--peach); color: var(--peach-ink); }
  .idx a[aria-current] .ii { color: var(--peach-ink); }
  .idx .out { margin-top: 18px; border: 0; background: none; border-top: 1px solid var(--line); border-radius: 0; padding-top: 6px; }
}`,
    index: (s) => `<nav class="index idx" aria-label="Me"><div class="idx-head"><h1>Me</h1><p><span class="ph-only">Signed in as </span>${P_.email}</p></div>
<h2>Your things</h2><ul>${row("me", "Profile", "Jobs, projects, education, skills", "", s !== "people" ? ' aria-current="page" data-primary-me' : ' data-primary-me')}${row("doc", "Resumes", "Kept resumes and tailored copies")}${row("people", "People", "Contacts, recruiters, messages", '<span class="cnt due">2</span>', s === "people" ? ' aria-current="page"' : "")}${row("globe", "Portfolio", "Your public page")}</ul>
<h2>Settings</h2><ul>${row("mail", "Email", "Gmail connected")}${row("look", "Appearance", "Light, Persimmon")}${row("key", "Account", "Password, AI allowance")}</ul>
<button class="out"><span class="ii">${ic("out")}</span>Sign out</button></nav>`,
    people: `<section class="people" aria-labelledby="pp-h">${back}<header class="ph"><div><h1 id="pp-h">People</h1><p class="ov">18 AI messages left this month</p></div><div class="acts"><button class="btn btn-line add" aria-label="Add someone">${ic("plus")}<span>Add someone</span></button></div></header>
<div class="parts" role="tablist" aria-label="People"><button role="tab" aria-selected="true">Contacts <span class="cnt">5</span></button><button role="tab" aria-selected="false">Find recruiters</button><button role="tab" aria-selected="false">Messages</button><button role="tab" aria-selected="false">Reminders <span class="cnt due">2</span></button></div>
${dueCard}<div class="split">${clist()}${detail}</div></section>`,
  },

  b: {
    title: "B. Two doors first: Profile and People lead the index",
    lede: "Same index beside the content on desktop, but Profile and People are the two big doors, each with a live line (what is filled in, what is due). The rest is a compact list. People has no Find tab: Find recruiters is a button, and the list switches between Contacts, Messages and Reminders.",
    why: [
      ["Index", "Phone: two tiles side by side, then five short rows. Desktop: the two doors stacked at the top of the index with their status, the rest below."],
      ["People", "Three panes on desktop (index, list, contact). Find recruiters opens in the right pane; the list has a switch for Contacts, Messages, Reminders."],
      ["Cost", "Live lines need two counts on Me (profile parts, reminders due). Find recruiters moves from a tab to a button, so its #find address needs a rule."],
    ],
    clicks: "From the bar's Me: Profile 1 on a phone, 0 on desktop. People 1. Find recruiters 2 (People, then the button). Settings rows 1. Sign out 1.",
    css: `
.idxb .who { display: flex; align-items: center; gap: 12px; }
.idxb .who i { display: grid; place-items: center; width: 48px; height: 48px; border-radius: 16px; background: var(--peach); color: var(--peach-ink); font-style: normal; font-weight: 800; }
.idxb .who h1 { font-size: 24px; font-weight: 800; letter-spacing: -0.02em; line-height: 1.15; }
.idxb .who p { color: var(--text-2); font-size: var(--t-sm); }
.duo { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 18px; }
.duo a { display: grid; align-content: space-between; gap: 18px; min-height: 132px; padding: 14px; border: 1px solid var(--line); border-radius: 22px; background: var(--surface); text-decoration: none; }
.duo a:first-child { background: var(--peach); border-color: var(--peach-line); color: var(--peach-ink); }
.duo .ic { width: 26px; height: 26px; color: var(--primary); }
.duo a:first-child .ic { color: var(--peach-ink); }
.duo b { display: block; font-size: var(--t-md); font-weight: 750; color: var(--text); }
html[data-mode=dark] .duo a:first-child b { color: var(--ink); }
.duo small { display: block; font-size: var(--t-sm); line-height: 1.35; color: inherit; }
.duo a:not(:first-child) small { color: var(--text-2); }
.duo .cnt { margin-left: 4px; }
.rows-b { margin-top: 14px; border: 1px solid var(--line); border-radius: var(--r-lg); background: var(--surface); overflow: hidden; }
.rows-b li + li { border-top: 1px solid var(--line); }
.rows-b a, .rows-b button { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 52px; padding: 0 16px; text-decoration: none; font-weight: 650; }
.rows-b .ic { color: var(--text-2); }
.rows-b small { margin-left: auto; color: var(--text-2); font-size: var(--t-sm); font-weight: 550; }
.rows-b .chev { width: 16px; height: 16px; color: var(--text-3); }
.rows-b a > svg.chev { margin-left: auto; }
.rows-b small + svg.chev { margin-left: 4px; }
.rows-b .sep { border-top: 6px solid var(--surface-2); }
.people .seg { margin-top: 16px; }
@media (min-width: 761px) {
  .me { display: grid; grid-template-columns: 272px minmax(0,1fr); gap: 32px; align-items: start; }
  .index { position: sticky; top: 28px; }
  .idxb .who i { width: 40px; height: 40px; border-radius: 13px; font-size: 13px; }
  .idxb .who h1 { font-size: 17px; }
  .idxb .who p { font-size: var(--t-xs); }
  .duo { grid-template-columns: 1fr; gap: 8px; }
  .duo a { min-height: 0; grid-template-columns: 26px 1fr; gap: 2px 12px; padding: 12px 14px; border-radius: 18px; }
  .duo a .ic { grid-row: span 2; }
  .duo a:first-child { background: var(--surface); border-color: var(--line); color: var(--text); }
  .duo a:first-child .ic { color: var(--primary); }
  .duo a:first-child small { color: var(--text-2); }
  .duo a[aria-current] { background: var(--peach); border-color: var(--peach-line); }
  .duo a[aria-current] small { color: var(--peach-ink); }
  .duo a[aria-current] .ic { color: var(--peach-ink); }
  .rows-b { border: 0; background: none; margin-top: 10px; }
  .rows-b li + li { border: 0; }
  .rows-b a, .rows-b button { min-height: 44px; padding: 0 14px; border-radius: 12px; font-size: var(--t-sm); }
  .rows-b small, .rows-b .chev { display: none; }
  .rows-b .sep { border-top: 1px solid var(--line); margin-top: 6px; padding-top: 6px; }
  .people .seg { margin: 0 0 10px; }
  .people .split { grid-template-columns: 320px minmax(0,1fr); }
}`,
    index: (s) => `<nav class="index idxb" aria-label="Me"><div class="who"><i aria-hidden="true">AL</i><div><h1>Me</h1><p>${P_.email}</p></div></div>
<div class="duo"><a href="#" data-primary-me${s !== "people" ? ' aria-current="page"' : ""}>${ic("me")}<span><b>Profile</b><small>Missing: projects</small></span></a><a href="#"${s === "people" ? ' aria-current="page"' : ""}>${ic("people")}<span><b>People <span class="cnt due">2 due</span></b><small>5 contacts</small></span></a></div>
<ul class="rows-b"><li><a href="#">${ic("doc")}Resumes<small>3 kept</small>${ic("chev", "ic chev")}</a></li><li><a href="#">${ic("globe")}Portfolio<small>Live</small>${ic("chev", "ic chev")}</a></li>
<li class="sep"><a href="#">${ic("mail")}Email<small>Gmail on</small>${ic("chev", "ic chev")}</a></li><li><a href="#">${ic("look")}Appearance${ic("chev", "ic chev")}</a></li><li><a href="#">${ic("key")}Account${ic("chev", "ic chev")}</a></li>
<li class="sep"><button>${ic("out")}Sign out</button></li></ul></nav>`,
    people: `<section class="people" aria-labelledby="pp-h">${back}<header class="ph"><div><h1 id="pp-h">People</h1><p class="ov">18 AI messages left this month</p></div><div class="acts"><button class="btn btn-line">${ic("search")}Find recruiters</button><button class="btn btn-line add" aria-label="Add someone">${ic("plus")}<span>Add someone</span></button></div></header>
${dueCard}<div class="split"><div><div class="seg" role="tablist" aria-label="Show"><button role="tab" aria-selected="true">Contacts</button><button role="tab" aria-selected="false">Messages</button><button role="tab" aria-selected="false">Reminders <span class="cnt due">2</span></button></div>${clist()}</div>${detail}</div></section>`,
  },

  c: {
    title: "C. Five rows: the settings fold into one Settings page",
    lede: "The index is cut to five: Profile, Resumes, People, Portfolio, Settings, and Sign out. Settings holds Email, Appearance and Account as tabs. On desktop the index is a narrow labelled rail, so the content gets the most width. People keeps three tabs (Contacts, Find recruiters, Messages); reminders are the first group in Contacts.",
    why: [
      ["Index", "Phone: five large rows and Sign out, the shortest list. Desktop: a 96 px rail with icon and name, like a tool palette."],
      ["People", "Contacts, Find recruiters, Messages, the story's own three words. Due reminders head the Contacts list; there is no separate Reminders tab."],
      ["Cost", "Most change: Email, Appearance and Account become tabs of /me/settings (their old addresses must redirect, including Google's ?gmail= return) and the Reminders tab and its #reminders link go."],
    ],
    clicks: "From the bar's Me: Profile 1 on a phone, 0 on desktop. People 1. Email, Appearance, Account 2 (Settings, then the tab; Email opens first). Sign out 1.",
    css: `
.idxc h1 { font-size: 28px; font-weight: 800; letter-spacing: -0.03em; }
.idxc > p { color: var(--text-2); font-size: var(--t-sm); }
.idxc ul { display: grid; gap: 8px; margin-top: 16px; }
.idxc a, .idxc .out { display: grid; grid-template-columns: 44px minmax(0,1fr) auto auto; align-items: center; gap: 14px; width: 100%; min-height: 72px; padding: 10px 14px; border: 1px solid var(--line); border-radius: 22px; background: var(--surface); text-decoration: none; }
.idxc .ii { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 14px; background: var(--peach); color: var(--peach-ink); }
.idxc .lb b { display: block; font-size: var(--t-md); font-weight: 750; line-height: 1.25; }
.idxc .lb small { display: block; color: var(--text-2); font-size: var(--t-sm); line-height: 1.3; }
.idxc .chev { width: 18px; height: 18px; color: var(--text-3); }
.idxc .out { margin-top: 8px; min-height: 52px; grid-template-columns: 44px 1fr; background: none; font-weight: 700; color: var(--text-2); }
.idxc .out .ii { background: none; color: var(--text-2); }
@media (min-width: 761px) {
  .app { padding-left: 24px; }
  .me { display: grid; grid-template-columns: 96px minmax(0,1fr); gap: 32px; align-items: start; }
  .index { position: sticky; top: 28px; }
  .idxc h1, .idxc > p, .idxc .lb small, .idxc .chev, .idxc .cnt { display: none; }
  .idxc ul { margin: 0; gap: 4px; }
  .idxc a, .idxc .out { grid-template-columns: 1fr; justify-items: center; gap: 4px; min-height: 72px; padding: 10px 4px; border: 0; border-radius: 18px; background: none; font-size: var(--t-xs); text-align: center; }
  .idxc .ii { width: 40px; height: 32px; border-radius: 999px; background: none; color: var(--text-2); }
  .idxc .lb b { font-size: var(--t-xs); font-weight: 700; }
  .idxc a[aria-current] .ii { background: var(--peach); color: var(--peach-ink); }
  .idxc .out { margin-top: 16px; border-top: 1px solid var(--line); border-radius: 0; }
}`,
    index: (s) => `<nav class="index idxc" aria-label="Me"><h1>Me</h1><p>Signed in as ${P_.email}</p>
<ul>${row("me", "Profile", "Jobs, projects, education, skills", "", s !== "people" ? ' aria-current="page" data-primary-me' : " data-primary-me")}${row("people", "People", "Contacts, recruiters, messages", '<span class="cnt due">2</span>', s === "people" ? ' aria-current="page"' : "")}${row("doc", "Resumes", "Kept resumes and tailored copies")}${row("globe", "Portfolio", "Your public page")}${row("sliders", "Settings", "Email, appearance, account")}</ul>
<button class="out"><span class="ii">${ic("out")}</span><span class="lb"><b>Sign out</b></span></button></nav>`,
    people: `<section class="people" aria-labelledby="pp-h">${back}<header class="ph"><div><h1 id="pp-h">People</h1><p class="ov">18 AI messages left this month</p></div><div class="acts"><button class="btn btn-line add" aria-label="Add someone">${ic("plus")}<span>Add someone</span></button></div></header>
<div class="parts" role="tablist" aria-label="People"><button role="tab" aria-selected="true">Contacts <span class="cnt">5</span></button><button role="tab" aria-selected="false">Find recruiters</button><button role="tab" aria-selected="false">Messages</button></div>
${dueCard}<div class="split"><div><p class="grp desk-only">Due today · 2</p>${clist(0)}</div>${detail}</div></section>`,
  },
};

const boot = `<script>
(() => { const q = new URLSearchParams(location.search), h = document.documentElement;
  if (q.has("screen")) { h.classList.add("is-screen"); h.dataset.screen = q.get("screen") || "me"; }
  if (q.has("dark")) h.dataset.mode = "dark";
  if (!q.has("screen")) addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll("iframe[data-src]").forEach(f => f.src = f.dataset.src + (q.has("dark") ? "&dark" : ""));
    document.querySelector('.toggles a[data-k="' + (q.has("dark") ? "dark" : "light") + '"]')?.setAttribute("aria-current", "true");
  });
})();
</script>`;

const SCREENS = [["me", "Me (what the bar's Me opens)"], ["profile", "Profile"], ["people", "People"]];
for (const [k, o] of Object.entries(options)) {
  const file = `option-${k}.html`;
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Me in full, option ${k.toUpperCase()} · Career Studio</title>
${boot}
<style>${css}${o.css}</style></head>
<body>
<div class="present">
<h1>${o.title}</h1><p class="lede">${o.lede}</p>
<div class="why">${o.why.map(([h, p]) => `<p><b>${h}</b>${p}</p>`).join("")}</div>
<p class="metrics"><b>Clicks.</b> ${o.clicks} <a href="compare.html">Compare the options</a></p>
<nav class="toggles" aria-label="Show"><a data-k="light" href="${file}">Light</a><a data-k="dark" href="${file}?dark">Dark</a></nav>
<div class="frames">${SCREENS.map(([s, l]) => `<figure><iframe class="fr fr-phone" title="${l}, phone" data-src="${file}?screen=${s}"></iframe><figcaption>${l} · phone 390 × 844</figcaption></figure>`).join("")}</div>
<div class="frames">${SCREENS.map(([s, l]) => `<figure><div class="fr-desk-wrap"><iframe class="fr fr-desk" title="${l}, desktop" data-src="${file}?screen=${s}"></iframe></div><figcaption>${l} · desktop 1440 × 900 at 50%</figcaption></figure>`).join("")}</div>
</div>
${tbar}
<main class="app" id="main"><div class="me">${["me", "profile", "people"].map((s) => `<div class="for-${s}">${o.index(s)}</div>`).join("")}<div class="pane">${profilePane}${o.people}</div></div></main>
${bbar}
<script>(() => { const s = document.documentElement.dataset.screen; if (!s) return; document.querySelectorAll(".me > [class^=for-]").forEach(d => { if (d.className !== "for-" + s) d.remove(); else d.replaceWith(...d.childNodes); }); })();</script>
</body></html>`;
  writeFileSync(join(out, file), html);
}

// compare.html, filled from shots/measures.json when it exists (run shoot.mjs, then this again).
const mPath = join(out, "shots", "measures.json");
const M = existsSync(mPath) ? JSON.parse(readFileSync(mPath, "utf8")) : {};
const v = (k, s, d, f) => (M[`${k}/${s}-${d}`] ? f(M[`${k}/${s}-${d}`]) : "–");
const blurb = {
  a: ["A. Side index", "Today's seven items as a settings-style index; Profile opens beside it. Least change, nothing renamed."],
  b: ["B. Two doors first", "Profile and People as two big doors with live status; Find recruiters becomes a button. Friendliest phone landing."],
  c: ["C. Five rows", "Settings folded into one tabbed page; narrow rail; People in three tabs. Widest content, most churn."],
};
const tr = (l, k, f) => `<tr><td>${l}</td><td>${["me", "profile", "people"].map((s) => f(k, s)).join(" · ")}</td></tr>`;
const compare = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Me in full, compared · Career Studio</title>
<style>
body{margin:0;padding:40px 48px 64px;background:#EDE6DC;color:#2B2420;font:450 15.5px/1.55 "Plus Jakarta Sans","Avenir Next",-apple-system,system-ui,sans-serif}
h1{margin:0;font-size:32px;font-weight:800;letter-spacing:-.03em}
.lede{max-width:76ch;color:#5C5048;margin:8px 0 28px}
.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:32px;align-items:start}
.opt h2{margin:0 0 4px;font-size:21px;font-weight:750;letter-spacing:-.015em}
.opt.rec h2::after{content:"Recommended";margin-left:10px;padding:2px 10px;border-radius:999px;background:#2B2420;color:#FFF8F1;font-size:12.5px;font-weight:700;vertical-align:3px}
.opt p{margin:0 0 12px;color:#5C5048;font-size:14px}
.ph{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.ph img{width:100%;border-radius:14px;box-shadow:0 2px 4px rgba(74,48,24,.08),0 16px 32px -16px rgba(74,48,24,.45)}
.opt img.d{display:block;width:100%;margin-top:12px;border-radius:8px;box-shadow:0 2px 4px rgba(74,48,24,.08),0 16px 32px -16px rgba(74,48,24,.45)}
table{width:100%;margin-top:16px;border-collapse:collapse;font-size:13.5px}
td{padding:6px 0;border-top:1px solid #D6C7B6;vertical-align:top}td+td{text-align:right;font-weight:700;white-space:nowrap;padding-left:8px}
a{color:#2B2420;font-weight:700}
</style></head><body>
<h1>Me in full: three layouts</h1>
<p class="lede">Me as an index with the content beside it on a wide screen and a list on the phone; Profile and People one click from the bar's Me. Phone images: Me, Profile, People. Desktop image: People. Numbers are Playwright measures, given as Me · Profile · People.</p>
<div class="grid">${["a", "b", "c"].map((k) => `<section class="opt${k === "a" ? " rec" : ""}"><h2>${blurb[k][0]}</h2><p>${blurb[k][1]} <a href="option-${k}.html">Open</a></p>
<div class="ph">${["me", "profile", "people"].map((s) => `<img src="shots/option-${k}-${s}-phone.png" alt="Option ${k.toUpperCase()}, ${s}, phone">`).join("")}</div>
<img class="d" src="shots/option-${k}-people-desktop.png" alt="Option ${k.toUpperCase()}, People, desktop">
<img class="d" src="shots/option-${k}-me-desktop.png" alt="Option ${k.toUpperCase()}, Me, desktop">
<table>${tr("Words above the fold, phone", k, (k, s) => v(k, s, "phone", (m) => m.words))}${tr("Words in view, desktop", k, (k, s) => v(k, s, "desktop", (m) => m.words))}${tr("Filled buttons, phone / desktop", k, (k, s) => `${v(k, s, "phone", (m) => m.filled)}/${v(k, s, "desktop", (m) => m.filled)}`)}${tr("Main action above the fold, phone / desktop", k, (k, s) => `${v(k, s, "phone", (m) => (m.primaryAbove ? "yes" : "NO"))}/${v(k, s, "desktop", (m) => (m.primaryAbove ? "yes" : "NO"))}`)}</table></section>`).join("")}
</div></body></html>`;
writeFileSync(join(out, "compare.html"), compare);
console.log("built option-a/b/c.html and compare.html", Object.keys(M).length ? "(with measures)" : "(no measures yet)");
