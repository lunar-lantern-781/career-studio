import { test } from "@playwright/test";
import * as fs from "node:fs";
import { PATH, meLink, accountMenu } from "../routes";
import { SHOTS } from "./ux";

// Sprint 04b: does a person see a flash, jump or empty pane when Me opens? Samples every frame from the start of the load: layout shifts (the browser's own
// layout-shift entries), and for each frame whether Me's heading, the index and the pane have a size, so a moment with no size or a changing box is seen.
// Raw numbers go to .squadwright/tmp/ux4b/me-shift-*.json. Three ways in: a fresh load, and (wide screen) the account menu's "All of Me" from Today.
const OUT = "../../.squadwright/tmp/ux4b";
const SAMPLER = () => {
  const w = window as unknown as { __frames: unknown[]; __ls: unknown[]; __t0: number };
  w.__frames = []; w.__ls = []; w.__t0 = performance.now();
  try {
    new PerformanceObserver((l) => { for (const e of l.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) w.__ls.push({ t: Math.round(e.startTime), v: e.value, input: e.hadRecentInput }); }).observe({ type: "layout-shift", buffered: true });
  } catch { /* not supported */ }
  const box = (e: Element | null) => { if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; };
  const tick = () => {
    const main = document.querySelector("main");
    const h1 = document.querySelector("main h1");
    const idx = document.querySelector("nav[aria-label='Me']");
    w.__frames.push({ t: Math.round(performance.now() - w.__t0), h1: box(h1), h1Text: h1?.textContent?.slice(0, 20) ?? null, idx: box(idx), main: box(main), mainChars: main?.textContent?.length ?? 0, busy: !!document.querySelector("main [aria-busy='true']") });
    if (performance.now() - w.__t0 < 4000) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};

for (const how of ["fresh load", "from Today"] as const) {
  test(`me opens: ${how}`, async ({ page, browserName }, info) => {
    void browserName;
    const vp = page.viewportSize()!.width >= 1000 ? "desktop" : "mobile";
    if (how === "from Today" && vp === "mobile") test.skip(true, "on a phone Me is reached through the bar: covered by 'fresh' plus the bar tap below");
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 }); // a slower phone/laptop than this Mac
    await page.addInitScript(SAMPLER);
    if (how === "fresh load") await page.goto(PATH.me);
    else {
      await page.goto(PATH.today);
      await page.waitForTimeout(2500);
      await page.evaluate(() => { const w = window as unknown as { __t0: number; __frames: unknown[] }; w.__t0 = performance.now(); w.__frames = []; });
      await page.evaluate(() => requestAnimationFrame(() => undefined));
      await meLink(page).click();
      await accountMenu(page).getByRole("link", { name: "All of Me" }).click();
      // restart the frame sampler for this client-side navigation
      await page.evaluate(SAMPLER);
    }
    await page.waitForTimeout(4200);
    const data = await page.evaluate(() => { const w = window as unknown as { __frames: any[]; __ls: any[] }; return { frames: w.__frames, ls: w.__ls }; });
    const f = data.frames as { t: number; h1: number[] | null; idx: number[] | null; main: number[] | null; mainChars: number; busy: boolean }[];
    const noH1 = f.filter((x) => !x.h1 || x.h1[2] === 0 || x.h1[3] === 0).length;
    const noIdx = vp === "desktop" ? f.filter((x) => !x.idx || x.idx[2] === 0).length : 0;
    const emptyMain = f.filter((x) => x.mainChars < 30).length;
    const changes = (k: "h1" | "idx" | "main") => { let n = 0; for (let i = 1; i < f.length; i++) if (JSON.stringify(f[i]![k]) !== JSON.stringify(f[i - 1]![k])) n++; return n; };
    const cls = data.ls.filter((e: { input: boolean }) => !e.input).reduce((a: number, e: { v: number }) => a + e.v, 0);
    const key = (x: (typeof f)[number] & { h1Text?: string | null }) => JSON.stringify([x.h1Text, x.h1?.[1], x.h1?.[3], x.idx?.[3], x.main?.[3], x.mainChars]);
    const transitions = f.filter((x, i) => i === 0 || key(x) !== key(f[i - 1]!)).map((x) => ({ t: x.t, h1: (x as { h1Text?: string }).h1Text, h1y: x.h1?.[1], h1h: x.h1?.[3], idxH: x.idx?.[3], mainH: x.main?.[3], chars: x.mainChars }));
    const out = { how, vp, transitions, frames: f.length, framesNoHeadingSize: noH1, framesNoIndex: noIdx, framesPaneEmpty: emptyMain, headingBoxChanges: changes("h1"), indexBoxChanges: changes("idx"), mainBoxChanges: changes("main"), cls: Number(cls.toFixed(4)), shifts: data.ls, firstFrames: f.slice(0, 12), lastFrame: f[f.length - 1] };
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(`${OUT}/me-shift-${vp}-${how.replace(/\W+/g, "-")}.json`, JSON.stringify(out, null, 1));
    fs.mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: `${SHOTS}/me-shift-${vp}-${how.replace(/\W+/g, "-")}.png` });
    console.log(JSON.stringify({ how, vp, frames: f.length, noH1, noIdx, emptyMain, h1: changes("h1"), idx: changes("idx"), main: changes("main"), cls }));
    info.annotations.push({ type: "me-shift", description: JSON.stringify({ noH1, noIdx, emptyMain, cls }) });
  });
}
