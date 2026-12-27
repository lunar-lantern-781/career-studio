import type { Page } from "@playwright/test";
import { accountMenu, barLink, meLink } from "../routes";
import type { Rec } from "./ux";

// Sprint 04: the four places (Today | Jobs | Prepare | Me). What each costs a person, counted as clicks.
export const onPhone = (page: Page) => (page.viewportSize()?.width ?? 1440) < 800;

/** Jobs, then its Search tab: two clicks from anywhere. */
export async function toSearch(r: Rec, page: Page) {
  await r.click(barLink(page, "jobs"), "bar: Jobs");
  await r.click(page.getByRole("tab", { name: "Search" }), "tab Search");
}

/**
 * A page under Me, by its address: the bar's Me (a wide screen: the round account button, which opens a menu on the page; a phone: the fourth
 * place of the bar, which opens Me's list), then the item. Two clicks on both.
 */
export async function toMe(r: Rec, page: Page, href: string, label: string) {
  if (onPhone(page)) {
    await r.click(barLink(page, "me"), "bar: Me");
    await r.click(page.locator(`a[href="${href}"]:visible`), label);
  } else {
    await r.click(meLink(page), "account menu");
    await r.click(accountMenu(page).locator(`a[href="${href}"]`), label);
  }
}

/** The one filled button in the main area (the page's next step), as a locator. */
export const filled = (page: Page) => page.getByRole("main").locator(".btn-primary:visible, .btn-ink:visible");
