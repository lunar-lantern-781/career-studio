import { expect, test } from "./fixtures";
import { PATH } from "./routes";

// A build without NEXT_PUBLIC_LEGAL_PAGES=on (development and the standard test build) has no legal pages or footer.
// The live image is built with it on (apps/web/Dockerfile).
test.describe("legal pages while the switch is off", () => {
  for (const path of ["/privacy", "/terms", "/about"]) {
    test(`${path} is a 404`, async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBe(404);
      await expect(page.getByRole("heading", { level: 1, name: "This page does not exist" })).toBeVisible();
    });
  }

  test("the site footer is not shown", async ({ page }) => {
    await page.goto(PATH.today);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByTestId("site-footer")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Privacy", exact: true })).toHaveCount(0);
  });
});
