import { expect, test } from "@playwright/test";
import * as fs from "node:fs";

// Smoke (Sprint 04b): every old address still redirects for good. The list is read from e2e/redirects.spec.ts (the one place that names the old
// addresses), so a new old address added there is checked here too; nothing is duplicated.
const spec = fs.readFileSync("e2e/redirects.spec.ts", "utf8");
const HOP = [...spec.matchAll(/\["(\/[^"]*)", "(\/[^"]*)"\]/g)].map((m) => [m[1]!, m[2]!] as const);
test("every old address still redirects (308) to its new place", async ({ request }) => {
  expect(HOP.length).toBeGreaterThanOrEqual(20);
  const bad: string[] = [];
  for (const [from, to] of HOP) {
    const res = await request.get(from, { maxRedirects: 0 });
    const loc = res.headers()["location"] ?? "";
    if (res.status() !== 308 || loc !== to) bad.push(`${from}: ${res.status()} ${loc} (wanted ${to})`);
  }
  expect(bad).toEqual([]);
  console.log(`redirect smoke: ${HOP.length} old addresses checked`);
});
