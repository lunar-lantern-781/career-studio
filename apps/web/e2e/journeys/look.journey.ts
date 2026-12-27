import { expect } from "@playwright/test";
import * as fs from "node:fs";
import { standInMail } from "./audit";
import { SHOTS, test } from "./ux";
import { PATH, accountMenu, meLink } from "../routes";

// Sprint 04b: looking at screens the numbers do not cover (a person's eye, not a counter): a screenshot of each, and for every screen on a phone and a
// desktop whether the page is wider than the window (sideways scroll) and which elements stick out past the right edge. Raw: .squadwright/tmp/ux4b/overflow-*.json.
const OUT = "../../.squadwright/tmp/ux4b";
const SCREENS: [string, string][] = [
  ["today", PATH.today], ["jobs", PATH.jobs], ["jobs-email-tab", PATH.jobsEmail], ["search-page", PATH.findJobs], ["prepare", PATH.prepare], ["me", PATH.me], ["me-profile", PATH.profile],
  ["me-resumes", PATH.resumes], ["me-people", PATH.people], ["me-portfolio", PATH.portfolio], ["me-email", PATH.settingsEmail], ["me-appearance", PATH.appearance], ["me-account", PATH.settings],
];
test("look: screens, overflow", async ({ page }) => {
  const vp = page.viewportSize()!.width >= 1000 ? "desktop" : "mobile";
  await standInMail(page, "00000000-0000-7000-8000-0000000000aa");
  const found: unknown[] = [];
  for (const [name, path] of SCREENS) {
    await page.goto(path);
    await page.waitForLoadState("networkidle").catch(() => undefined);
    await page.waitForTimeout(1500);
    const o = await page.evaluate(() => {
      const w = document.documentElement.clientWidth;
      const out = [...document.querySelectorAll("body *")].filter((e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.right > w + 1 && cs.position !== "fixed" && !e.closest("[aria-hidden='true'],[hidden]"); }).slice(0, 5).map((e) => `${e.tagName.toLowerCase()}.${String((e as HTMLElement).className).slice(0, 30)} right=${Math.round(e.getBoundingClientRect().right)}`);
      return { scrollW: document.documentElement.scrollWidth, clientW: w, out };
    });
    found.push({ screen: name, vp, ...o, sideways: o.scrollW > o.clientW });
    await page.screenshot({ path: `${SHOTS}/look-${vp}-${name}.png`, fullPage: true });
  }
  // The Jobs search sheet and the account menu, open
  await page.goto(PATH.jobs);
  await page.waitForTimeout(1500);
  await page.getByTestId("open-search-sheet").first().click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${SHOTS}/look-${vp}-jobs-search-sheet.png` });
  if (vp === "desktop") {
    await page.goto(PATH.me);
    await page.waitForTimeout(1500);
    await meLink(page).click();
    await expect(accountMenu(page)).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/look-${vp}-account-menu-on-me.png` });
  }
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(`${OUT}/overflow-${vp}.json`, JSON.stringify(found, null, 1));
  console.log(JSON.stringify(found.filter((f: any) => f.sideways || f.out.length)));
});
