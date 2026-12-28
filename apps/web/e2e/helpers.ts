import AxeBuilder from "@axe-core/playwright";
import { expect, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { crc32, inflateRawSync } from "node:zlib";

export const unique = (label: string) => `${label} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const headers = { "X-CareerStudio-Client": "web" };

/** Creates a resume through the API and returns its id (fast test setup). */
export async function createResume(request: APIRequestContext, name: string, targetRole?: string): Promise<string> {
  const response = await request.post("/api/v1/resumes", { headers, data: { name, targetRole } });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

export async function getResume(request: APIRequestContext, id: string) {
  const response = await request.get(`/api/v1/resumes/${id}`);
  expect(response.ok()).toBeTruthy();
  return { body: await response.json(), etag: response.headers()["etag"]! };
}

/** The page has its first data: nothing is marked busy and no "Loading..." status is showing. */
export async function pageReady(page: Page) {
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await expect(page.getByRole("status", { name: /^Loading/ })).toHaveCount(0);
}

/** WCAG 2.x A/AA automated checks. Fails on any violation. */
export async function expectNoA11yViolations(page: Page, opts: { exclude?: string } = {}) {
  // Where the pointer last rested would start hover transitions (and tints) under the measurement: move it away, and
  // take movement out of the page, before anything is measured.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.mouse.move(0, 0);
  // While a page is replaced by the next, the document can have no title for a moment (found with visitor-try.spec "a failed AI call", under load:
  // axe's document-title). A page that never gets one still fails here, and axe still checks the title rule below.
  await expect(page).toHaveTitle(/\S/);
  // Entrance animations fade content in; measure contrast only once they have finished.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => undefined)),
    ),
  );
  const scan = () => {
    const axe = new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]);
    return (opts.exclude ? axe.exclude(opts.exclude) : axe).analyze();
  };
  let results = await scan();
  // A page that replaces another has no <title> for a moment: wait for one and look again. A page that never gets a title still fails.
  if (results.violations.some((v) => v.id === "document-title")) {
    await expect(page).toHaveTitle(/\S/);
    results = await scan();
  }
  const summary = results.violations.map((v) => `${v.id}: ${v.help} → ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
  expect(summary).toEqual([]);
}

export function row(page: Page, name: string) {
  return page.getByRole("listitem").filter({ hasText: name });
}

/**
 * A minimal Word document (stored, uncompressed zip) with one paragraph per line. Fictional content only.
 * `embeddedHtml` adds a piece of HTML inside the file the way Word's "altChunk" does: what a hostile file would
 * use to get its own markup, and script, shown by whatever displays the document.
 */
export function docx(lines: string[], embeddedHtml?: string): Buffer {
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const ns = "http://schemas.openxmlformats.org";
  const files: [string, string][] = [
    [
      "[Content_Types].xml",
      `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${embeddedHtml ? '<Default Extension="html" ContentType="text/html"/>' : ""}<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
    ],
    [
      "_rels/.rels",
      `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    ],
    [
      "word/document.xml",
      `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="${ns}/wordprocessingml/2006/main" xmlns:r="${ns}/officeDocument/2006/relationships"><w:body>${lines
        .map((l) => `<w:p><w:r><w:t xml:space="preserve">${esc(l)}</w:t></w:r></w:p>`)
        .join("")}${embeddedHtml ? '<w:altChunk r:id="rIdAlt"/>' : ""}</w:body></w:document>`,
    ],
  ];
  if (embeddedHtml)
    files.push(
      [
        "word/_rels/document.xml.rels",
        `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rIdAlt" Type="${ns}/officeDocument/2006/relationships/aFChunk" Target="chunk.html"/></Relationships>`,
      ],
      ["word/chunk.html", embeddedHtml],
    );

  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of files) {
    const nameBytes = Buffer.from(name, "utf8");
    const data = Buffer.from(text, "utf8");
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    entry.writeUInt16LE(20, 6);
    entry.writeUInt32LE(crc, 16);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt32LE(data.length, 24);
    entry.writeUInt16LE(nameBytes.length, 28);
    entry.writeUInt32LE(offset, 42);
    parts.push(local, nameBytes, data);
    central.push(entry, nameBytes);
    offset += local.length + nameBytes.length + data.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, directory, end]);
}

export const SAMPLE_RESUME = [
  "AVERY EXAMPLE",
  "Senior Software Engineer | Springfield, IL | avery@example.com",
  "Technical Skills",
  "Languages: C#, TypeScript, SQL, Go",
  "Frameworks: ASP.NET Core, Entity Framework Core, React",
  "Professional Experience",
  "Northwind Consulting - Senior Software Engineer    Jan 2022 - Present",
  "Client: Contoso Bank, Chicago",
  "Built REST APIs with ASP.NET Core and Docker.",
];

/** The paragraphs of a .docx file, read from its main document part (handles stored and deflated entries). */
export function docxParagraphs(file: Buffer): string[] {
  const end = file.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  let at = file.readUInt32LE(end + 16);
  for (let i = file.readUInt16LE(end + 10); i > 0; i--) {
    const method = file.readUInt16LE(at + 10);
    const size = file.readUInt32LE(at + 20);
    const nameLength = file.readUInt16LE(at + 28);
    const name = file.subarray(at + 46, at + 46 + nameLength).toString("utf8");
    const local = file.readUInt32LE(at + 42);
    if (name === "word/document.xml") {
      const start = local + 30 + file.readUInt16LE(local + 26) + file.readUInt16LE(local + 28);
      const raw = file.subarray(start, start + size);
      const xml = (method === 0 ? raw : inflateRawSync(raw)).toString("utf8");
      const unescape = (t: string) => t.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
      return [...xml.matchAll(/<w:p[ >].*?<\/w:p>/gs)].map((p) => [...p[0].matchAll(/<w:t(?: [^>]*)?>(.*?)<\/w:t>/gs)].map((t) => unescape(t[1] ?? "")).join(""));
    }
    at += 46 + nameLength + file.readUInt16LE(at + 30) + file.readUInt16LE(at + 32);
  }
  throw new Error("word/document.xml not found");
}

/** Gives the signed-in account a saved base resume (the one-step tailor from a listing needs one to propose changes from). */
export async function seedBaseResume(request: APIRequestContext) {
  const entry = (id: string, fields: Record<string, string>, bullets: string[]) => ({ id, fields, bullets: bullets.map((text, i) => ({ id: `${id}_b${i}`, text })) });
  const content = {
    schemaVersion: 1,
    contact: { fullName: "Avery Example", email: "avery@example.com", phone: "", location: "", linkedin: "", portfolio: "" },
    sections: [
      { id: "sec_sk", type: "skills", title: "Skills", visible: true, entries: [entry("ent_sk", { name: "Technologies" }, ["C#", "SQL Server", "Docker"])] },
      { id: "sec_exp", type: "experience", title: "Experience", visible: true, entries: [entry("ent_1", { employer: "Northwind", title: "Lead Engineer" }, ["Rebuilt the payments ledger."])] },
    ],
  };
  const r = await request.post("/api/v1/profile/base-resume", { headers: { "X-CareerStudio-Client": "web" }, data: { content } });
  expect(r.ok(), `base resume: ${r.status()}`).toBeTruthy();
}

// ---- Fold and word budgets (Sprint 04b, story 4) ----
export const PHONE = { width: 390, height: 844 } as const;
export const DESKTOP = { width: 1440, height: 900 } as const;
/** The most words a screen shows above the fold (the UX budget; the bar and the page title count). */
export const WORD_BUDGET = 120;

/** Waits for entrance animations to end, so what is measured is where things settle. */
export async function settled(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
}

/** The words visible in the first screen, counted as the UX gate counts them (hidden, closed-disclosure and off-screen text is not counted). */
export async function wordsAboveFold(page: Page, parts?: string[]): Promise<number> {
  await settled(page);
  const found = await page.evaluate(() => {
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    let words = 0;
    const segments: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!el || ["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"].includes(el.tagName)) continue;
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0) continue;
      if (el.closest("[hidden],[aria-hidden='true'],details:not([open]) > :not(summary)")) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const r = range.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || r.top >= vh || r.bottom <= 0 || r.left >= vw || r.right <= 0) continue;
      const count = (n.textContent ?? "").trim().split(/\s+/).filter(Boolean).length;
      words += count;
      segments.push(`${count}: ${(n.textContent ?? "").trim().slice(0, 50)}`);
    }
    return { words, segments };
  });
  parts?.push(...found.segments);
  return found.words;
}

/** Whether the control is fully inside the first screen and not covered (on a phone the bar along the bottom can sit over it). */
export async function inFirstScreen(page: Page, target: Locator): Promise<boolean> {
  // Any one of the matches counts (a result has its action in two places; the page may already be scrolled to the one that is shown).
  return target.evaluateAll((all) =>
    all.some((e) => {
      const r = e.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || r.top < 0 || r.bottom > window.innerHeight || r.left < 0 || r.right > window.innerWidth) return false;
      const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return !!top && (top === e || e.contains(top) || top.contains(e));
    }),
  );
}

/** The screen's main action is in the first screen, and the screen is within the word budget. `what` names the screen in a failure. */
export async function expectFoldAndWords(page: Page, what: string, main: Locator, budget = WORD_BUDGET) {
  await expect(main.first(), `${what}: the main action is shown`).toBeVisible();
  await settled(page);
  const counted: string[] = [];
  const words = await wordsAboveFold(page, counted);
  const viewport = page.viewportSize();
  if (process.env.MEASURE_LOG) (await import("node:fs")).appendFileSync(process.env.MEASURE_LOG, `${what} @${viewport?.width}x${viewport?.height}: ${words} words\n`);
  const soft = process.env.SOFT ? expect.soft : expect;
  soft(await inFirstScreen(page, main), `${what}: main action above the fold at ${viewport?.width}x${viewport?.height}`).toBe(true);
  // The gate counts words at 390x844 only; a wide screen shows more of the page, so it is held to the fold, not to the count.
  if ((viewport?.width ?? 0) < 800) soft(words, `${what}: words above the fold at ${viewport?.width}x${viewport?.height} (${counted.join(" | ")})`).toBeLessThanOrEqual(budget);
}

/** The visible input, select and textarea fields in the page's main area. */
export async function fieldCount(page: Page): Promise<number> {
  return page.evaluate(() => {
    const root = document.querySelector("main") ?? document.body;
    return [...root.querySelectorAll("input,select,textarea")].filter((e) => {
      const r = e.getBoundingClientRect();
      const cs = getComputedStyle(e);
      return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none" && (e as HTMLInputElement).type !== "hidden";
    }).length;
  });
}

/** Every visible link, button and field in `scope` is at least 44 by 44 CSS pixels (phone targets). Inline text links are left out. */
export async function expectTargets44(scope: Locator, what: string) {
  const small = await scope.evaluate((root) =>
    [...root.querySelectorAll("button,input:not([type=hidden]):not([type=checkbox]):not([type=radio]),select,textarea,a.btn,[role=tab]")]
      .filter((e) => {
        const r = e.getBoundingClientRect();
        const cs = getComputedStyle(e);
        return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none";
      })
      .map((e) => ({ e, r: e.getBoundingClientRect() }))
      .filter(({ r }) => r.height < 43.5 || r.width < 43.5)
      .map(({ e, r }) => `${e.tagName.toLowerCase()} "${(e.textContent || (e as HTMLInputElement).name || e.id).trim().slice(0, 30)}" ${Math.round(r.width)}x${Math.round(r.height)}`),
  );
  expect(small, `${what}: targets under 44px`).toEqual([]);
}
