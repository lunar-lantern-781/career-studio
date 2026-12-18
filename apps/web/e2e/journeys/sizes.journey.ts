import { test } from "@playwright/test";
import { Audit, standInMail } from "./audit";
import { PATH } from "../routes";

// Sprint 03: the sizes the owner complained about, measured again on the new My jobs "From your email" tab and Settings > Email.
test("S1 email sizes", async ({ page }) => {
  const a = new Audit(page, "s1-email-sizes");
  await standInMail(page, "00000000-0000-7000-8000-0000000000aa");
  await page.goto(PATH.jobsEmail);
  await page.getByRole("tab", { name: /From your email/ }).click();
  await page.waitForSelector(".lead");
  await page.waitForTimeout(1000);
  const sizes = await page.evaluate(() => {
    const box = (e: Element | null | undefined) => { if (!e) return null; const r = e.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top) }; };
    const btn = [...document.querySelectorAll("main button")].find((b) => /Check email/.test(b.textContent ?? ""));
    return { check: box(btn), firstRow: box(document.querySelector(".lead")), pageHead: box(document.querySelector("main .page-head")), vh: window.innerHeight };
  });
  await a.mark("Email tab sizes", JSON.stringify(sizes));
  await page.goto(PATH.settingsEmail); await page.waitForTimeout(2000);
  const promo = await page.evaluate(() => { const l = [...document.querySelectorAll("label")].find((x) => /Promotions/.test(x.textContent ?? "")); const r = l?.getBoundingClientRect(); return r ? { w: Math.round(r.width), h: Math.round(r.height) } : null; });
  await a.mark("Settings > Email: Promotions control", JSON.stringify(promo));
  a.save();
});
