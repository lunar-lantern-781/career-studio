// Builds the Today quick-action options (Sprint 04b) into .squadwright/design/today-quick/.
// Each option-<x>.html is self-contained. Opened plainly it is a presentation: phone and desktop side by side
// (iframes of itself). Opened with ?screen it is the Today screen alone, responsive, for measuring at a real viewport.
// URL flags on the screen: dark, gmail=off. Run from the project root: node .squadwright/design/tools/today-quick/build.mjs
import { writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "..", "..", "today-quick");
mkdirSync(join(out, "shots"), { recursive: true });

// D's hand-drawn icon set (flow-v2/nav.js), unchanged.
const P = {
  today: '<circle cx="12" cy="12.2" r="4.3"/><path d="M12 3.1v2.3M12 18.8v2.2M3.2 12.1h2.3M18.6 12.3h2.2M5.7 5.8l1.6 1.6M16.8 16.9l1.5 1.5M5.8 18.3l1.6-1.6M16.7 7.4l1.6-1.6"/>',
  jobs: '<path d="M4.1 8.6c0-1 .6-1.7 1.6-1.7h12.6c1 0 1.7.7 1.7 1.7v9.1c0 1-.7 1.6-1.7 1.6H5.7c-1 0-1.6-.6-1.6-1.6z"/><path d="M9 6.8V5.7c0-.8.5-1.3 1.3-1.3h3.4c.8 0 1.3.5 1.3 1.3v1.1M4.3 12.3c5.1 1.9 10.4 1.9 15.4 0"/>',
  prepare: '<path d="M5 5.6c4.6-1.4 9.4-1.4 14 0 .8 2.9.8 5.8 0 8.6-2.8.8-5.6 1.1-8.4.8l-4.3 3.5.4-3.9c-.7-.2-1.3-.3-1.7-.5-.8-2.8-.8-5.6 0-8.5z"/><path d="M9 10h.01M12 10h.01M15 10h.01"/>',
  me: '<circle cx="12" cy="8.2" r="3.9"/><path d="M4.4 20.4c1.4-3.9 4.3-5.8 7.6-5.8s6.3 1.9 7.7 5.8"/>',
  search: '<circle cx="10.6" cy="10.4" r="6.3"/><path d="M15.3 15.4c1.7 1.5 3.1 3 4.5 4.6"/>',
  mail: '<path d="M3.8 7.2c0-1 .7-1.7 1.7-1.7h13c1 0 1.7.7 1.7 1.7v9.6c0 1-.7 1.7-1.7 1.7h-13c-1 0-1.7-.7-1.7-1.7z"/><path d="M4.4 6.8c2.6 2.3 5 4 7.6 5.6 2.6-1.6 5-3.3 7.6-5.6"/>',
  paste: '<path d="M8.4 5.2H7c-1 0-1.7.7-1.7 1.7v11.6c0 1 .7 1.7 1.7 1.7h10c1 0 1.7-.7 1.7-1.7V6.9c0-1-.7-1.7-1.7-1.7h-1.4"/><rect x="8.6" y="3.6" width="6.8" height="3.4" rx="1.2"/><path d="M9 12h6M9 15.4h4"/>',
  chev: '<path d="M9.6 5.8c2.1 2 4.2 4.1 6 6.2-1.8 2.1-3.9 4.2-6 6.2"/>',
  arrow: '<path d="M4.6 12.2c4.9.3 9.6.2 14.4 0M13.7 6.3c1.9 2 3.6 3.9 5.3 5.9-1.7 1.9-3.4 3.8-5.3 5.6"/>',
  x: '<path d="M6.6 6.5c3.6 3.7 7.2 7.3 10.8 11M17.4 6.6c-3.7 3.6-7.3 7.2-10.9 10.8"/>',
  check: '<path d="M5.4 12.6l4 4 9.2-9.6"/>',
  doc: '<path d="M7 3.8h7.2l4 4V19c0 .7-.6 1.3-1.3 1.3H7c-.7 0-1.3-.6-1.3-1.3V5.1c0-.7.6-1.3 1.3-1.3z"/><path d="M14 4v4h4M8.8 12.4h6.4M8.8 15.8h4.4"/>',
};
const ic = (n, cls = "ic") => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`;

const css = `
@font-face { font-family: "Plus Jakarta Sans"; src: url("../../../apps/web/src/fonts/PlusJakartaSans-latin.woff2") format("woff2"); font-weight: 200 800; font-display: swap; }
:root {
  --font: "Plus Jakarta Sans", "Avenir Next", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
  --s1: 4px; --s2: 8px; --s3: 12px; --s4: 16px; --s5: 24px; --s6: 32px; --s7: 48px;
  --t-xs: 12.5px; --t-sm: 14px; --t-base: 15.5px; --t-md: 17px; --t-lg: 21px;
  --r-sm: 10px; --r-in: 14px; --r: 16px; --r-lg: 24px; --r-xl: 32px; --r-pill: 999px;
  --ease: cubic-bezier(.3,.7,.2,1); --dur: 160ms;
  --bg: #FBF7F2; --surface: #FFFFFF; --surface-2: #F6F0E8; --surface-3: #EFE7DC; --line: #ECE2D6; --line-strong: #D6C7B6;
  --text: #2B2420; --text-2: #5C5048; --text-3: #6E6158;
  --primary: #C4472D; --primary-hover: #AD3A22; --primary-fg: #FFFFFF; --ink: #2B2420; --ink-fg: #FFF8F1; --focus: #1F5FBF;
  --peach: #FFE4D4; --peach-ink: #8A3518; --peach-line: #F7C7AC;
  --mint: #DAF1E3; --mint-ink: #1C5E3F; --mint-line: #ADDCC0;
  --sky: #DCEAFB; --sky-ink: #1E4C82; --sky-line: #B0CDF0;
  --butter: #FFEFC2; --butter-ink: #6A4E06; --butter-line: #F2D684;
  --shadow-1: 0 1px 2px rgba(74,48,24,.06), 0 2px 6px -2px rgba(74,48,24,.06);
  --shadow-2: 0 1px 2px rgba(74,48,24,.05), 0 12px 28px -14px rgba(74,48,24,.22);
  --shadow-3: 0 2px 4px rgba(74,48,24,.05), 0 24px 48px -20px rgba(74,48,24,.30);
  color-scheme: light;
}
html[data-mode=dark] {
  --bg: #191513; --surface: #231E1A; --surface-2: #2B2520; --surface-3: #342D27; --line: #3A322B; --line-strong: #52473D;
  --text: #F5EDE5; --text-2: #D2C4B7; --text-3: #B4A496;
  --primary: #F2876A; --primary-hover: #F79D84; --primary-fg: #2A1209; --ink: #F5EDE5; --ink-fg: #1E1915; --focus: #8DB8F5;
  --peach: #3E2518; --peach-ink: #FFC3A6; --peach-line: #6A3B25;
  --mint: #1A3528; --mint-ink: #A3E2BF; --mint-line: #2F5C45;
  --sky: #1B2C42; --sky-ink: #AACBF4; --sky-line: #2F4C70;
  --butter: #372D12; --butter-ink: #F3D684; --butter-line: #5E4D1E;
  --shadow-1: 0 1px 2px rgba(0,0,0,.3); --shadow-2: 0 1px 2px rgba(0,0,0,.3), 0 12px 28px -14px rgba(0,0,0,.6);
  --shadow-3: 0 2px 4px rgba(0,0,0,.3), 0 24px 48px -20px rgba(0,0,0,.7);
  color-scheme: dark;
}
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: var(--font); font-size: var(--t-base); font-weight: 450; line-height: 1.55; color: var(--text); background: var(--bg); -webkit-font-smoothing: antialiased; }
button, input { font: inherit; color: inherit; }
button { cursor: pointer; background: none; border: 0; }
a { color: inherit; }
.ic { width: 20px; height: 20px; flex: none; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

/* presentation vs screen */
html:not(.is-screen) .app, html:not(.is-screen) .tbar, html:not(.is-screen) .bbar { display: none; }
html.is-screen .present { display: none; }

/* ---------- presentation ---------- */
.present { padding: 40px 48px 64px; background: #EDE6DC; min-height: 100vh; color: #2B2420; }
.present h1 { font-size: 32px; font-weight: 800; letter-spacing: -0.03em; line-height: 1.1; }
.present .lede { max-width: 70ch; margin-top: 10px; color: #5C5048; font-size: var(--t-md); }
.present .why { display: grid; grid-template-columns: repeat(3, minmax(0, 300px)); gap: 24px; margin: 24px 0 8px; }
.present .why p { font-size: var(--t-sm); color: #5C5048; }
.present .why b { display: block; color: #2B2420; font-size: var(--t-sm); margin-bottom: 2px; }
.present .toggles { display: flex; gap: 8px; margin: 20px 0 28px; font-size: var(--t-sm); }
.present .toggles a { padding: 6px 14px; border-radius: 999px; border: 1px solid #D6C7B6; text-decoration: none; font-weight: 650; background: #FBF7F2; }
.present .toggles a[aria-current] { background: #2B2420; color: #FFF8F1; border-color: #2B2420; }
.frames { display: flex; gap: 40px; align-items: flex-start; }
.frames figure { flex: none; }
.frames figcaption { margin-top: 10px; font-size: var(--t-sm); font-weight: 650; color: #5C5048; }
.fr { display: block; border: 0; background: #fff; box-shadow: 0 2px 4px rgba(74,48,24,.08), 0 30px 60px -30px rgba(74,48,24,.45); }
.fr-phone { width: 390px; height: 844px; border-radius: 36px; }
.fr-desk-wrap { width: 952px; height: 630px; overflow: hidden; border-radius: 12px; box-shadow: 0 2px 4px rgba(74,48,24,.08), 0 30px 60px -30px rgba(74,48,24,.45); }
.fr-desk { width: 1360px; height: 900px; transform: scale(.7); transform-origin: 0 0; box-shadow: none; }
.present .metrics { margin-top: 28px; font-size: var(--t-sm); color: #5C5048; }

/* ---------- app shell ---------- */
.app { max-width: 1264px; margin: 0 auto; padding: 22px 16px 120px; }
.tbar { display: none; }
.bbar { position: fixed; left: 10px; right: 10px; bottom: 10px; z-index: 5; display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; padding: 6px; border: 1px solid var(--line); border-radius: 26px; background: var(--surface); box-shadow: var(--shadow-3); }
.bbar a { position: relative; display: grid; justify-items: center; gap: 2px; min-height: 56px; padding: 7px 0 6px; border-radius: 20px; font-size: var(--t-xs); font-weight: 650; color: var(--text-2); text-decoration: none; }
.bbar a[aria-current] { background: var(--peach); color: var(--peach-ink); }
.bbar .ic { width: 22px; height: 22px; }
.bbar .n { position: absolute; top: 3px; left: calc(50% + 6px); min-width: 19px; padding: 0 5px; border-radius: 999px; background: var(--butter); color: var(--butter-ink); font-size: 11.5px; font-weight: 800; line-height: 19px; }

.greet .date { color: var(--text-2); font-size: var(--t-sm); font-weight: 650; }
.greet h1 { margin-top: 2px; font-size: 30px; font-weight: 800; letter-spacing: -0.035em; line-height: 1.08; }
.greet .name { background: linear-gradient(var(--butter-line), var(--butter-line)) 0 92% / 100% 6px no-repeat; border-radius: 3px; }
.greet .line { margin-top: 6px; color: var(--text-2); font-size: var(--t-base); }
.greet .line strong { color: var(--text); font-weight: 700; }

.stages { display: grid; grid-template-columns: repeat(5, 1fr); margin-top: var(--s4); padding: 4px; border: 1px solid var(--line); border-radius: 20px; background: var(--surface-2); }
.stages a { display: grid; justify-items: center; padding: 7px 0 6px; border-radius: 16px; text-decoration: none; min-height: 44px; }
.stages b { font-size: 19px; font-weight: 800; line-height: 1.15; letter-spacing: -0.02em; }
.stages span { color: var(--text-2); font-size: 12px; font-weight: 650; }
.stages a.is-live { background: var(--surface); box-shadow: var(--shadow-1); }
.stages a.is-live span { color: var(--sky-ink); }
.stages a.is-none b { color: var(--text-3); }

.tabs { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; margin: var(--s4) 0 var(--s3); padding: 4px; border-radius: var(--r-pill); background: var(--surface-2); border: 1px solid var(--line); }
.tabs button { display: flex; align-items: center; justify-content: center; gap: 8px; min-height: 44px; border-radius: var(--r-pill); font-size: var(--t-sm); font-weight: 700; color: var(--text-2); }
.tabs button[aria-selected=true] { background: var(--surface); color: var(--text); box-shadow: var(--shadow-1); }
.cnt { padding: 0 8px; border-radius: 999px; background: var(--butter); color: var(--butter-ink); font-size: 12px; font-weight: 800; line-height: 20px; }
.cnt.plain { background: var(--surface-3); color: var(--text-2); }

.cols { display: block; }
.col { padding: 8px; border: 1px solid var(--line); border-radius: var(--r-lg); background: var(--surface); box-shadow: var(--shadow-1); }
.col-new { display: none; }
.col-h { display: none; }
.top { padding: 16px; border-radius: 18px; background: var(--peach); }
.who { display: grid; grid-template-columns: 44px 1fr; gap: 12px; align-items: start; }
.co { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 14px; font-size: 13px; font-weight: 800; }
.t-sky { background: var(--sky); color: var(--sky-ink); } .t-mint { background: var(--mint); color: var(--mint-ink); } .t-butter { background: var(--butter); color: var(--butter-ink); } .t-peach { background: var(--peach); color: var(--peach-ink); }
.top .co { background: var(--surface); color: var(--peach-ink); }
.tt { font-weight: 700; font-size: var(--t-base); line-height: 1.35; }
.tt a { text-decoration: none; }
.mm { color: var(--text-2); font-size: var(--t-sm); }
.top .mm { color: var(--peach-ink); }
.tag { display: inline-flex; align-items: center; gap: 4px; padding: 1px 9px; border-radius: 999px; font-size: var(--t-xs); font-weight: 700; }
.btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 44px; padding: 0 18px; border-radius: var(--r-pill); font-weight: 700; font-size: var(--t-sm); text-decoration: none; white-space: nowrap; transition: transform var(--dur) var(--ease), box-shadow var(--dur) var(--ease); }
.btn-primary { min-height: 48px; padding: 0 24px; background: var(--primary); color: var(--primary-fg); font-size: var(--t-base); box-shadow: 0 1px 0 rgba(255,255,255,.25) inset, 0 10px 20px -10px rgba(196,71,45,.6); }
.btn-line { border: 1px solid var(--line-strong); background: var(--surface); color: var(--text); }
.top .btn-primary { margin: 14px 0 0 56px; }
.rows { list-style: none; }
.row { display: grid; grid-template-columns: 44px minmax(0,1fr); column-gap: 12px; padding: 14px 8px; }
.row + .row { border-top: 1px solid var(--line); }
.row .tt, .row .mm { grid-column: 2; }
.row .co { grid-row: span 2; }
.row .act { grid-column: 2; justify-self: start; margin-top: 8px; }
.row .tags { grid-column: 2; display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.xbtn { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 999px; color: var(--text-2); }
.later { display: none; }

@media (min-width: 761px) {
  .bbar { display: none; }
  .tbar { display: flex; align-items: center; gap: 6px; height: 60px; padding: 0 48px; border-bottom: 1px solid var(--line); background: var(--bg); }
  .brand { display: flex; align-items: center; gap: 10px; margin-right: 14px; font-weight: 800; font-size: 17px; letter-spacing: .04em; }
  .brand i { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 10px; background: var(--peach); color: var(--peach-ink); font-style: normal; }
  .tbar a { display: flex; align-items: center; gap: 8px; padding: 8px 14px; border-radius: 999px; text-decoration: none; font-weight: 650; font-size: var(--t-sm); color: var(--text-2); }
  .tbar a[aria-current] { background: var(--peach); color: var(--peach-ink); }
  .tbar .n { padding: 0 7px; border-radius: 999px; background: var(--butter); color: var(--butter-ink); font-size: 12px; font-weight: 800; }
  .tbar .me { margin-left: auto; width: 40px; height: 40px; padding: 0; justify-content: center; border: 1px solid var(--line-strong); }
  .app { padding: 32px 48px 64px; }
  .head { display: flex; align-items: flex-end; justify-content: space-between; gap: 32px; }
  .greet h1 { font-size: 44px; }
  .greet .line { font-size: var(--t-md); }
  .stages { display: flex; margin-top: 0; padding: 5px; border-radius: 22px; }
  .stages a { grid-template-columns: auto auto; align-items: baseline; column-gap: 8px; padding: 8px 16px; min-width: 104px; }
  .stages b { font-size: 24px; }
  .stages span { font-size: var(--t-sm); }
  .tabs { display: none; }
  .cols { display: grid; grid-template-columns: minmax(0,1.12fr) minmax(0,1fr); gap: 24px; align-items: start; margin-top: 28px; }
  .col { padding: 20px 16px 10px; border-radius: var(--r-xl); }
  .col-new { display: block; }
  .col-h { display: flex; align-items: center; gap: 10px; padding: 0 8px 10px; }
  .col-h h2 { font-size: var(--t-lg); font-weight: 750; letter-spacing: -0.015em; }
  .col-h .end { margin-left: auto; color: var(--text-2); font-size: var(--t-sm); }
  .top { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 16px; }
  .top .btn-primary { margin: 0; }
  .row { grid-template-columns: 44px minmax(0,1fr) auto; align-items: center; padding: 12px 8px; }
  .row .act { grid-column: 3; grid-row: 1 / span 2; margin: 0; }
  .row .xbtn { grid-column: 3; grid-row: 1 / span 3; }
  .later { display: flex; align-items: center; gap: 12px; margin-top: 24px; padding: 14px 20px; border: 1px solid var(--line); border-radius: var(--r-lg); color: var(--text-2); font-size: var(--t-sm); }
  .later b { color: var(--text); }
  .later a { margin-left: auto; font-weight: 700; color: var(--text); }
}
/* gmail state */
html[data-gmail=off] .g-on { display: none !important; }
html:not([data-gmail=off]) .g-off { display: none !important; }
`;

const tbar = `<header class="tbar"><span class="brand"><i>${ic("check")}</i>CAREER STUDIO</span>
<a href="#" aria-current="page">${ic("today")}Today <span class="n">3</span></a><a href="#">${ic("jobs")}Jobs</a><a href="#">${ic("prepare")}Prepare</a>
<a href="#" class="me" aria-label="Me">${ic("me")}</a></header>`;
const bbar = `<nav class="bbar" aria-label="Places"><a href="#" aria-current="page">${ic("today")}Today<span class="n">3</span></a><a href="#">${ic("jobs")}Jobs</a><a href="#">${ic("prepare")}Prepare</a><a href="#">${ic("me")}Me</a></nav>`;

const greet = `<header class="greet"><p class="date">Thursday 17 December</p><h1>Good afternoon, <span class="name">Avery</span></h1>
<p class="line"><strong>3 things need you</strong>, and 6 new jobs came in.</p></header>`;
const stages = `<nav class="stages" aria-label="Your applications"><a href="#"><b>3</b><span>Saved</span></a><a href="#"><b>1</b><span>Tailored</span></a><a href="#"><b>2</b><span>Applied</span></a><a href="#" class="is-live"><b>1</b><span>Interview</span></a><a href="#" class="is-none"><b>0</b><span>Offer</span></a></nav>`;
const tabs = `<div class="tabs" role="tablist" aria-label="Today"><button role="tab" aria-selected="true">Needs you <span class="cnt">3</span></button><button role="tab" aria-selected="false">New for you <span class="cnt plain">6</span></button></div>`;

const needs = `<section class="col col-needs" aria-labelledby="needs-h">
<div class="col-h"><h2 id="needs-h">Needs you</h2><span class="cnt">3</span><span class="end">Soonest first</span></div>
<div class="top"><div class="who"><span class="co" aria-hidden="true">CO</span><div><p class="tt"><a href="#">Interview with Contoso, Friday 10:00</a></p><p class="mm">Platform Engineer · prep not started</p></div></div>
<a class="btn btn-primary" href="#" data-primary>Prepare for it</a></div>
<ul class="rows">
<li class="row"><span class="co t-butter" aria-hidden="true">NT</span><p class="tt"><a href="#">Data Engineer, Northwind Traders</a></p><p class="mm">Saved today, no tailored resume yet</p><a class="btn btn-line act" href="#">Tailor my resume</a></li>
<li class="row"><span class="co t-sky" aria-hidden="true">PN</span><p class="tt"><a href="#">Follow up with Priya Nair</a></p><p class="mm">Tailspin Toys · applied 7 days ago</p><a class="btn btn-line act" href="#">Write it</a></li>
</ul></section>`;
const fresh = `<section class="col col-new" aria-labelledby="new-h">
<div class="col-h"><h2 id="new-h">New for you</h2><span class="cnt plain">6</span><a class="end" href="#">All in Jobs</a></div>
<ul class="rows">
<li class="row"><span class="co t-peach" aria-hidden="true">WB</span><p class="tt"><a href="#">Senior Backend Engineer</a></p><p class="mm">Woodgrove Bank · Chicago, hybrid</p><button class="xbtn" aria-label="Not for me">${ic("x")}</button><p class="tags"><span class="tag t-mint">9 of 10 skills</span><span class="tag t-butter">$165k–$185k</span></p></li>
<li class="row"><span class="co t-sky" aria-hidden="true">AD</span><p class="tt"><a href="#">Backend Developer, C#</a></p><p class="mm">Adatum · Remote, US · email from Sam Ortiz</p><button class="xbtn" aria-label="Not for me">${ic("x")}</button><p class="tags"><span class="tag t-mint">7 of 10 skills</span></p></li>
<li class="row"><span class="co t-mint" aria-hidden="true">LI</span><p class="tt"><a href="#">Platform Engineer</a></p><p class="mm">Litware · Remote, US · Full time</p><button class="xbtn" aria-label="Not for me">${ic("x")}</button><p class="tags"><span class="tag t-mint">7 of 10 skills</span></p></li>
</ul></section>`;
const later = `<aside class="later">Later, if you like: <b>System design</b> · First: What happens when you open a page (8 minutes)<a href="#">Start the lesson</a></aside>`;

// Gmail-aware email action text. on = connected, off = not connected (goes to /me/email).
const mailLabel = (on, off) => `<span class="g-on">${on}</span><span class="g-off">${off}</span>`;

const options = {
  a: {
    title: "A. Tool row under the greeting",
    lede: "Three equal, outlined tools sit right under the greeting, above the stage strip. They read as the app's own buttons, while the one filled button below still says what to do first.",
    why: [
      ["Where", "Directly under “Good afternoon, Avery”: the first thing on the page after the name, on phone and desktop."],
      ["Relation to the main button", "Outlined tools, terracotta line icons, no fill. The moving filled button stays the only filled one."],
      ["Cost", "One 76px row on the phone. The filled button moves down about 90px and stays well above the bar."],
    ],
    clicks: "Tailor: 2 (tool › Paste tab already open › Tailor). Search: 1 to the search page. Email: 1.",
    css: `
.tools { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: var(--s4); }
.tool { display: grid; align-content: start; gap: 4px; min-height: 72px; padding: 10px 12px 9px; border: 1px solid var(--line-strong); border-radius: 18px; background: var(--surface); text-align: left; text-decoration: none; transition: transform var(--dur) var(--ease), box-shadow var(--dur) var(--ease); }
.tool:hover { transform: translateY(-1px); box-shadow: var(--shadow-2); }
.tool .ic { width: 24px; height: 24px; color: var(--primary); }
.tool b { font-size: var(--t-sm); font-weight: 700; line-height: 1.2; }
.tool small { display: block; margin-top: 1px; color: var(--text-2); font-size: 12px; font-weight: 550; }
@media (min-width: 761px) {
  .head > .greet { flex: 1 1 auto; }
  .tools { display: flex; gap: 10px; margin-top: 20px; }
  .tool { flex: none; display: flex; align-items: center; gap: 10px; min-height: 48px; padding: 0 18px 0 14px; border-radius: 999px; }
  .tool b { white-space: nowrap; }
  .tool small { display: inline; margin: 0 0 0 2px; }
  .tool small::before { content: "· "; }
}`,
    tools: `<div class="tools" aria-label="Start something">
<a class="tool" href="#">${ic("paste")}<b>Tailor a resume</b></a>
<a class="tool" href="#">${ic("search")}<b>Search jobs</b></a>
<a class="tool" href="#">${ic("mail")}<b>${mailLabel("Check my email", "Connect Gmail")}<small>${mailLabel("20 min ago", "for job emails")}</small></b></a>
</div>`,
    layout(t) {
      return `<div class="head"><div>${greet}${t}</div>${stages}</div>${tabs}<div class="cols">${needs}${fresh}</div>${later}`;
    },
  },
  b: {
    title: "B. Start line: paste or search, right on Today",
    lede: "One quiet input under the greeting does both jobs: switch between Tailor a resume and Search jobs, paste or type, go. Email lives on the line beneath it with when it was last checked.",
    why: [
      ["Where", "Phone: under the greeting, before the stage strip. Desktop: a panel beside the greeting, the stage strip moves under the name."],
      ["Relation to the main button", "The go button is an outlined circle, not filled. The input is optional, so the filled button stays the screen’s one primary action."],
      ["Cost", "The tallest block (about 150px on the phone). Saves a click on tailoring and search, but opening the keyboard on Today hides the list."],
    ],
    clicks: "Tailor: 1 + the paste (paste › Tailor). Search: 1 + typing (type › go). Email: 1.",
    css: `
.start { margin-top: var(--s4); padding: 6px; border: 1px solid var(--line-strong); border-radius: 22px; background: var(--surface); box-shadow: var(--shadow-1); }
.seg { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; padding: 0; }
.seg button { display: flex; align-items: center; justify-content: center; gap: 7px; min-height: 44px; border-radius: 16px; font-size: var(--t-sm); font-weight: 700; color: var(--text-2); }
.seg button[aria-selected=true] { background: var(--surface-2); color: var(--text); }
.seg .ic { width: 19px; height: 19px; }
.seg button[aria-selected=true] .ic { color: var(--primary); }
.field { position: relative; display: flex; align-items: center; margin-top: 6px; }
.field input { width: 100%; min-height: 52px; padding: 0 56px 0 14px; border: 1px solid var(--line); border-radius: 16px; background: var(--bg); font-size: var(--t-base); }
.field input::placeholder { color: var(--text-3); }
.go { position: absolute; right: 4px; display: grid; place-items: center; width: 44px; height: 44px; border: 1.5px solid var(--ink); border-radius: 14px; color: var(--ink); }
.mailrow { display: flex; align-items: center; gap: 8px; margin-top: 6px; padding-left: 4px; font-size: var(--t-sm); color: var(--text-2); }
.mailrow .ic { color: var(--text-2); width: 18px; height: 18px; }
.mailrow a { display: inline-flex; align-items: center; min-height: 44px; margin-left: auto; padding: 0 6px; font-weight: 700; color: var(--text); text-decoration: underline; text-decoration-color: var(--line-strong); text-underline-offset: 4px; }
.alt { display: none; }
@media (min-width: 761px) {
  .head { align-items: stretch; }
  .head > div:first-child { display: flex; flex-direction: column; justify-content: space-between; gap: 22px; }
  .head .stages { align-self: flex-start; }
  .start { flex: 0 0 520px; margin-top: 0; padding: 8px; }
  .alt { display: block; margin: 6px 6px 0; color: var(--text-2); font-size: var(--t-sm); }
  .alt a { font-weight: 700; color: var(--text); }
}`,
    tools: `<div class="start" aria-label="Start something">
<div class="seg" role="tablist" aria-label="Start"><button role="tab" aria-selected="true">${ic("paste")}Tailor a resume</button><button role="tab" aria-selected="false">${ic("search")}Search jobs</button></div>
<label class="field"><span class="sr-only">Job link or description</span><input placeholder="Paste a job link or description"><button class="go" aria-label="Tailor a resume">${ic("arrow")}</button></label>
<p class="alt">Or tailor for a <a href="#">job you saved</a>.</p>
<p class="mailrow">${ic("mail")}${mailLabel("Email checked 20 min ago", "Gmail is not connected")}<a href="#">${mailLabel("Check my email", "Connect Gmail")}</a></p>
</div>`,
    layout(t) {
      return `<div class="head"><div>${greet}<div class="phone-only">${t}</div>${stages}</div><div class="desk-only">${t}</div></div>${tabs}<div class="cols">${needs}${fresh}</div>${later}`;
    },
    extraCss: `.desk-only { display: none; } @media (min-width: 761px) { .phone-only { display: none; } .desk-only { display: contents; } }`,
  },
  c: {
    title: "C. A tools column of its own",
    lede: "The three actions get a place of their own: a third column on desktop, a ranked block on the phone where Tailor a resume is the big one. Most visible, most room taken.",
    why: [
      ["Where", "Desktop: a right-hand column beside Needs you and New for you. Phone: a two-column block under the greeting, Tailor large on the left."],
      ["Relation to the main button", "Soft tinted tiles, no fill, no shadow. When Today has nothing to do, the Search tile itself becomes the filled button."],
      ["Cost", "The phone block is about 128px tall. The peach Tailor tile competes a little with the peach top card that holds the filled button."],
    ],
    clicks: "Tailor: 2 (tile › Paste tab already open › Tailor). Search: 1. Email: 1.",
    css: `
.launch { display: grid; grid-template-columns: 1.1fr 1fr; grid-template-rows: auto auto; gap: 8px; margin-top: var(--s4); }
.tile { display: flex; align-items: center; gap: 10px; min-height: 60px; padding: 10px 14px; border: 1px solid var(--line); border-radius: 18px; background: var(--surface-2); text-decoration: none; }
.tile .ic { width: 22px; height: 22px; color: var(--primary); }
.tile b { display: block; font-size: var(--t-sm); font-weight: 700; line-height: 1.25; }
.tile small { display: block; color: var(--text-2); font-size: 12px; font-weight: 550; line-height: 1.3; }
.tile.big { grid-row: span 2; flex-direction: column; align-items: flex-start; justify-content: space-between; padding: 14px; border-color: var(--peach-line); background: var(--peach); }
.tile.big .ic { width: 28px; height: 28px; color: var(--peach-ink); }
.tile.big b { font-size: var(--t-md); }
.tile.big small { color: var(--peach-ink); }
.tile .chev { margin-left: auto; width: 18px; height: 18px; color: var(--text-2); }
.rail-h { display: none; }
@media (min-width: 761px) {
  .cols { grid-template-columns: minmax(0,1.12fr) minmax(0,1fr) 288px; }
  .launch { display: grid; grid-template-columns: 1fr; grid-template-rows: none; gap: 10px; margin: 0; }
  .rail-h { display: block; padding: 4px 4px 2px; font-size: var(--t-lg); font-weight: 750; letter-spacing: -0.015em; }
  .tile { min-height: 72px; padding: 14px 16px; border-radius: 20px; }
  .tile.big { grid-row: auto; min-height: 132px; }
}`,
    tools: `<div class="launch" aria-labelledby="rail-h"><h2 class="rail-h" id="rail-h">Start something</h2>
<a class="tile big" href="#">${ic("paste")}<span><b>Tailor a resume</b><small>Paste a job, or pick one you saved</small></span></a>
<a class="tile" href="#">${ic("search")}<span><b>Search jobs</b></span>${ic("chev", "ic chev")}</a>
<a class="tile" href="#">${ic("mail")}<span><b>${mailLabel("Check my email", "Connect Gmail")}</b><small>${mailLabel("20 min ago", "for job emails")}</small></span></a>
</div>`,
    layout(t) {
      return `<div class="head">${greet}${stages}</div><div class="phone-only">${t}</div>${tabs}<div class="cols">${needs}${fresh}<div class="desk-only">${t}</div></div>${later}`;
    },
    extraCss: `.desk-only { display: none; } @media (min-width: 761px) { .phone-only { display: none; } .desk-only { display: block; } }`,
  },
};

const boot = `<script>
(() => { const q = new URLSearchParams(location.search), h = document.documentElement;
  if (q.has("screen")) h.classList.add("is-screen");
  if (q.has("dark")) h.dataset.mode = "dark";
  if (q.get("gmail") === "off") h.dataset.gmail = "off";
  if (!q.has("screen")) addEventListener("DOMContentLoaded", () => {
    const extra = (q.has("dark") ? "&dark" : "") + (q.get("gmail") === "off" ? "&gmail=off" : "");
    document.querySelectorAll("iframe[data-src]").forEach(f => f.src = f.dataset.src + extra);
    const key = q.has("dark") ? "dark" : q.get("gmail") === "off" ? "off" : "light";
    document.querySelector('.toggles a[data-k="' + key + '"]')?.setAttribute("aria-current", "true");
  });
})();
</script>`;

for (const [k, o] of Object.entries(options)) {
  const file = `option-${k}.html`;
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Today quick actions, option ${k.toUpperCase()} · Career Studio</title>
${boot}
<style>${css}${o.css}${o.extraCss ?? ""}</style></head>
<body>
<div class="present">
<h1>${o.title}</h1><p class="lede">${o.lede}</p>
<div class="why">${o.why.map(([h, p]) => `<p><b>${h}</b>${p}</p>`).join("")}</div>
<p class="metrics"><b>Clicks from Today.</b> ${o.clicks} <a href="compare.html">Compare all three</a></p>
<nav class="toggles" aria-label="Show"><a data-k="light" href="${file}">Light</a><a data-k="dark" href="${file}?dark">Dark</a><a data-k="off" href="${file}?gmail=off">Gmail not connected</a></nav>
<div class="frames">
<figure><iframe class="fr fr-phone" title="Phone 390 by 844" data-src="${file}?screen"></iframe><figcaption>Phone, 390 × 844 (the frame is the first screen)</figcaption></figure>
<figure><div class="fr-desk-wrap"><iframe class="fr fr-desk" title="Desktop 1360 by 900" data-src="${file}?screen"></iframe></div><figcaption>Desktop, 1360 × 900, shown at 70%</figcaption></figure>
</div></div>
${tbar}
<main class="app" id="main">${o.layout(o.tools)}</main>
${bbar}
</body></html>`;
  writeFileSync(join(out, file), html);
}
console.log("built", Object.keys(options).map((k) => `option-${k}.html`).join(", "));
