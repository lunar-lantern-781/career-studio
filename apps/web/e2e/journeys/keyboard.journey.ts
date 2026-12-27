import { expect, test } from "@playwright/test";
import * as fs from "node:fs";
import { headers, standInEmailJobPage, standInSend } from "./audit";
import { standInPostings, SHOTS } from "./ux";
import { PATH, meLink, accountMenu, jobTab, barLink } from "../routes";

// Sprint 04b: keyboard-only use. (1) The account menu: open with Enter, move with Tab, Escape closes and returns the focus to the button, Tab out closes it.
// (2) The send flow on the job's Reply tab: reach Send with Tab, Enter opens the confirm, focus goes to the question, Tab reaches Send, Enter sends once, Cancel with Escape?
// Everything is recorded as a trace of what held the focus at each key; nothing is asserted that the app is not meant to do (misses are listed in the report).
const OUT = "../../.squadwright/tmp/ux4b";
const focused = (page: import("@playwright/test").Page) => page.evaluate(() => { const e = document.activeElement as HTMLElement | null; return e ? `${e.tagName.toLowerCase()}${e.getAttribute("data-testid") ? `[${e.getAttribute("data-testid")}]` : ""} "${(e.getAttribute("aria-label") || e.textContent || "").trim().replace(/\s+/g, " ").slice(0, 40)}"` : "none"; });
const trace: Record<string, string[]> = {};

test("keyboard: the account menu", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) < 1000, "the account menu is the wide screen's; a phone's Me is a place in the bar");
  const t: string[] = (trace.menu = []);
  await page.goto(PATH.today);
  await page.waitForTimeout(1500);
  await meLink(page).focus();
  t.push(`focus on button: ${await focused(page)}`);
  await page.keyboard.press("Enter");
  await expect(accountMenu(page)).toBeVisible();
  t.push(`Enter opens, url ${new URL(page.url()).pathname}, expanded=${await meLink(page).getAttribute("aria-expanded")}, focus: ${await focused(page)}`);
  await page.keyboard.press("Tab");
  t.push(`Tab 1: ${await focused(page)}`);
  await page.keyboard.press("Tab");
  t.push(`Tab 2: ${await focused(page)}`);
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Shift+Tab");
  t.push(`Shift+Tab x2 back to: ${await focused(page)}`);
  await page.keyboard.press("Escape");
  await expect(accountMenu(page)).toHaveCount(0);
  t.push(`Escape closes, focus: ${await focused(page)}`);
  await page.keyboard.press("Space");
  await expect(accountMenu(page)).toBeVisible();
  t.push("Space opens again");
  await page.keyboard.press("ArrowDown");
  t.push(`ArrowDown: ${await focused(page)}`);
  await page.screenshot({ path: `${SHOTS}/keyboard-account-menu-open.png` });
  // Tab through the whole menu and out
  let n = 0;
  while ((await accountMenu(page).count()) > 0 && n++ < 25) await page.keyboard.press("Tab");
  t.push(`Tab past the last item (${n} tabs from the button) closes the menu, focus: ${await focused(page)}`);
  // Choose an item with Enter from the keyboard
  await meLink(page).focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  const item = await focused(page);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(1500);
  t.push(`Enter on ${item} goes to ${new URL(page.url()).pathname}; menu closed: ${(await accountMenu(page).count()) === 0}; focus: ${await focused(page)}`);
});

test("keyboard: send a reply", async ({ page, request }) => {
  const vp = (page.viewportSize()?.width ?? 0) >= 1000 ? "desktop" : "mobile";
  const t: string[] = (trace[`send-${vp}`] = []);
  const title = `Key role ${Date.now().toString(36)}`;
  const made = await request.post("/api/v1/positions", { headers, data: { title, clientName: "Fabrikam Robotics", description: "Hi Avery, we have a Platform Engineer role. C#, Docker, SQL Server.", source: "Email" } });
  expect(made.status()).toBe(201);
  const id = ((await made.json()) as { id: string }).id;
  await standInEmailJobPage(page, id);
  await standInPostings(page);
  const posts = await standInSend(page, id, true);
  try {
    // as the person gets there (the pointer is used only to arrive; the send itself is by keyboard): Jobs, the row, the Reply tab
    await page.goto(PATH.today);
    await page.waitForTimeout(1500); // let the page finish loading, as a person does before pressing
    await barLink(page, "jobs").click();
    await expect(page).toHaveURL(/\/jobs/);
    await page.getByRole("listitem").filter({ hasText: title }).getByRole("link").first().click();
    await jobTab(page, "reply").click();
    const reply = page.getByRole("tabpanel", { name: /Reply/ });
    await expect(reply.getByTestId("send-reply")).toBeVisible();
    // Tab from the top of the page to Send, counting the presses
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    let presses = 0;
    while (presses++ < 80) {
      await page.keyboard.press("Tab");
      if ((await focused(page)).includes("[send-reply]")) break;
    }
    t.push(`Tab presses from the top of the page to Send: ${presses}`);
    await page.screenshot({ path: `${SHOTS}/keyboard-send-focus-${vp}.png` });
    await page.keyboard.press("Enter");
    await expect(reply.getByRole("group", { name: "Confirm sending" })).toBeVisible();
    t.push(`Enter opens the confirm; posts so far ${posts.length}; focus: ${await focused(page)}`);
    await page.screenshot({ path: `${SHOTS}/keyboard-send-confirm-${vp}.png` });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
    t.push(`Escape: confirm open=${(await reply.getByRole("group", { name: "Confirm sending" }).count()) > 0}; posts ${posts.length}; focus: ${await focused(page)}`);
    if ((await reply.getByRole("group", { name: "Confirm sending" }).count()) === 0) { await reply.getByTestId("send-reply").focus(); await page.keyboard.press("Enter"); }
    await page.keyboard.press("Tab");
    t.push(`Tab in the confirm: ${await focused(page)}`);
    await page.keyboard.press("Tab");
    t.push(`Tab again: ${await focused(page)}`);
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Shift+Tab");
    // reach the confirm Send and press Enter once
    for (let i = 0; i < 6 && !(await focused(page)).includes("[send-confirm-yes]"); i++) await page.keyboard.press("Tab");
    t.push(`focus before Send: ${await focused(page)}`);
    await page.waitForTimeout(700); // the confirm Send ignores a press in its first 500 ms (a double tap); a person reading the question presses later
    await page.keyboard.press("Enter");
    await expect(reply.getByTestId("reply-sent")).toBeVisible();
    t.push(`Enter on Send: posts ${posts.length}; sent notice visible; focus: ${await focused(page)}`);
    await page.screenshot({ path: `${SHOTS}/keyboard-send-sent-${vp}.png` });
  } finally {
    await request.delete(`/api/v1/positions/${id}`, { headers });
  }
});

test.afterAll(() => {
  fs.mkdirSync(OUT, { recursive: true });
  const vp = process.env.KB_TAG ?? "run";
  fs.writeFileSync(`${OUT}/keyboard-${vp}-${Date.now()}.json`, JSON.stringify(trace, null, 1));
  console.log(JSON.stringify(trace, null, 1));
});
