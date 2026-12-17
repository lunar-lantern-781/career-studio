import { expect } from "@playwright/test";
import { standInMail } from "./audit";
import { rec, test } from "./ux";

// Journey 11 (new, Sprint 03): Settings > Email with Gmail connected (stood in): the Connect sub-tab, then Automatic & morning email.
test("settings-email", async ({ page }) => {
  const r = rec(page, "settings-email");
  await standInMail(page, "00000000-0000-7000-8000-0000000000aa");
  await r.run(async () => {
    await page.goto("/settings");
    r.clicks++; r.steps.push("click: Settings (menu or bottom bar)");
    await r.screen("Settings", page.getByRole("tab", { name: "Email" }));
    await r.click(page.getByRole("tab", { name: "Email" }), "tab Email");
    await expect(page.getByRole("tablist", { name: "Email settings" })).toBeVisible();
    await r.screen("Settings > Email: Connect");
    r.firstValue();
    await r.click(page.getByRole("tablist", { name: "Email settings" }).getByRole("tab", { name: /^Automatic/ }), "sub-tab Automatic & morning email");
    await r.screen("Settings > Email: Automatic & morning email");
  });
});
