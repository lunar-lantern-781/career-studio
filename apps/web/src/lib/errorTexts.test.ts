import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { problemsWith, serverTexts, webTexts, type FoundText } from "./errorTexts";
import { ALLOWED } from "./errorTexts.allow";

const WEB = join(process.cwd(), "src");
const REPO = join(process.cwd(), "..", "..");
const SERVER = [join(REPO, "src", "CareerStudio.Modules"), join(REPO, "src", "CareerStudio.Api")];

function files(dir: string, ext: RegExp, skip: RegExp): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (skip.test(path)) return [];
    return statSync(path).isDirectory() ? files(path, ext, skip) : ext.test(name) ? [path] : [];
  });
}

const webFiles = files(WEB, /\.tsx?$/, /\.test\.|[\\/]lib[\\/]learn[\\/]|errorTexts|[\\/]styles[\\/]/);
const serverFiles = SERVER.flatMap((d) => files(d, /\.cs$/, /[\\/](Migrations|bin|obj)[\\/]/));

const found: FoundText[] = [
  ...webFiles.flatMap((f) => webTexts(relative(REPO, f), readFileSync(f, "utf8"))),
  ...serverFiles.flatMap((f) => serverTexts(relative(REPO, f), readFileSync(f, "utf8"))),
];

const allowed = (t: FoundText) => ALLOWED.some((a) => t.file === a.file && t.text.includes(a.text));

describe("the texts a person reads when something fails", () => {
  it("finds the texts it is meant to check (so the scan cannot quietly go blind)", () => {
    expect(found.filter((t) => t.file.startsWith("apps/web")).length).toBeGreaterThan(50);
    expect(found.filter((t) => t.file.startsWith("src")).length).toBeGreaterThan(250);
  });

  it("has none that are vague, blame the person or talk like a developer", () => {
    const bad = found.filter((t) => problemsWith(t.text).length > 0 && !allowed(t)).map((t) => `${t.file}:${t.line} "${t.text}" has ${problemsWith(t.text).join(", ")}`);
    expect(bad, `Reword these, or (with a reason) add them to errorTexts.allow.ts:\n${bad.join("\n")}`).toEqual([]);
  });

  it("keeps the allowlist honest: every entry has a reason and still matches a text", () => {
    for (const a of ALLOWED) expect(a.reason.trim().length, `${a.file} "${a.text}" needs a reason`).toBeGreaterThan(15);
    const stale = ALLOWED.filter((a) => !found.some((t) => t.file === a.file && t.text.includes(a.text) && problemsWith(t.text).length > 0));
    expect(stale.map((a) => `${a.file} "${a.text}"`), "These are fixed or gone: delete them from the allowlist").toEqual([]);
  });

  it("recognises what it should refuse", () => {
    for (const text of ["Invalid value.", "Unknown template.", "The X-CareerStudio-Client header is required.", "Something went wrong. Try again.", "One or more values are invalid.", "Saved \u2014 done."])
      expect(problemsWith(text), text).not.toEqual([]);
    for (const text of ["Enter the job title.", "Use at least 12 characters.", "That template is no longer available. Choose another from the list."])
      expect(problemsWith(text), text).toEqual([]);
  });
});
