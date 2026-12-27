import { expect } from "@playwright/test";
import { rec, test } from "./ux";
import { PATH, barLink, meLink, accountMenu } from "../routes";
import { onPhone } from "./nav";

// Journey 17 (new, Sprint 04b): Me > People. The account button's menu (a wide screen: opens in place) or the bar's Me (a phone: Me's list), then People.
test("me-people", async ({ page }) => {
  const r = rec(page, "me-people");
  await r.run(async () => {
    await page.goto(PATH.today);
    await r.screen("Today (start)", onPhone(page) ? barLink(page, "me") : meLink(page));
    if (onPhone(page)) {
      await r.click(barLink(page, "me"), "bar: Me");
      await expect(page.getByRole("heading", { level: 1, name: "Me" })).toBeVisible();
      await r.screen("Me (the list)", page.locator(`a[href="${PATH.people}"]:visible`));
      await r.click(page.locator(`a[href="${PATH.people}"]:visible`), "People");
    } else {
      await r.click(meLink(page), "account menu");
      expect(new URL(page.url()).pathname).toBe(PATH.today); // opens in place, does not navigate
      await r.screen("Account menu open", accountMenu(page).locator(`a[href="${PATH.people}"]`));
      await r.click(accountMenu(page).locator(`a[href="${PATH.people}"]`), "People");
    }
    await expect(page.getByRole("heading", { level: 1, name: "People" })).toBeVisible();
    r.firstValue();
    await r.screen("People (Me > People)", page.getByRole("tab", { name: "Find recruiters" }));
  });
});
