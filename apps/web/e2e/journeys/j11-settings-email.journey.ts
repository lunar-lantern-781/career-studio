import { expect } from "@playwright/test";
import { standInMail } from "./audit";
import { rec, test } from "./ux";
import { PATH } from "../routes";
import { onPhone, toMe } from "./nav";

// Journey 11 (new, Sprint 03): Settings > Email with Gmail connected (stood in): the Connect sub-tab, then Automatic & morning email.
test("settings-email", async ({ page }) => {
  const r = rec(page, "settings-email");
  await standInMail(page, "00000000-0000-7000-8000-0000000000aa");
  await r.run(async () => {
    await page.goto(PATH.today);
    // Desktop: the Me menu lists "Job emails" (the My jobs tab), not the email settings; those are one step further, under "All of Me". A phone's Me page lists them.
    if (onPhone(page)) await toMe(r, page, PATH.settingsEmail, "Email");
    else { await toMe(r, page, PATH.me, "All of Me"); await r.click(page.locator(`a[href="${PATH.settingsEmail}"]:visible`), "Email"); }
    await expect(page.getByRole("tablist", { name: "Email settings" })).toBeVisible();
    await r.screen("Settings > Email: Connect");
    r.firstValue();
    await r.click(page.getByRole("tablist", { name: "Email settings" }).getByRole("tab", { name: /^Automatic/ }), "sub-tab Automatic & morning email");
    await r.screen("Settings > Email: Automatic & morning email");
  });
});
