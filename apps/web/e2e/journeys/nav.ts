import type { Page } from "@playwright/test";
import { barLink } from "../routes";
import type { Rec } from "./ux";

// Sprint 04: the four places (Today | Jobs | Prepare | Me). What each costs a person, counted as clicks.
export const onPhone = (page: Page) => (page.viewportSize()?.width ?? 1440) < 800;

/** Jobs, then its Search tab: two clicks from anywhere. */
export async function toSearch(r: Rec, page: Page) {
  await r.click(barLink(page, "jobs"), "bar: Jobs");
  await r.click(page.getByRole("tab", { name: "Search" }), "tab Search");
}

/** A page under Me, by its address: desktop opens the round menu at the right, a phone opens Me from the bar; then the link. Two clicks. */
export async function toMe(r: Rec, page: Page, href: string, label: string) {
  if (onPhone(page)) await r.click(barLink(page, "me"), "bar: Me");
  else await r.click(page.getByRole("button", { name: "Your account" }), "Me menu");
  await r.click(page.locator(`a[href="${href}"]:visible`), label);
}

/** The one filled button in the main area (the page's next step), as a locator. */
export const filled = (page: Page) => page.getByRole("main").locator(".btn-primary:visible");
