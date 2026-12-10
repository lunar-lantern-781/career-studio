import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { infoOf, type StepLesson } from "./course";
import { LESSON_INDEX, loadLesson } from "./lessonIndex";
import { LESSONS } from "./lessons";

const here = dirname(fileURLToPath(import.meta.url));
const TARGET = join(here, "lessonIndex.ts");

/**
 * lessonIndex.ts is written by this test, from the lessons themselves, when it is run with
 * UPDATE_LESSON_INDEX=1 (after adding or changing a lesson):
 *   UPDATE_LESSON_INDEX=1 npx vitest run src/lib/learn/lessonIndex.test.ts
 * Run normally, it fails if the file no longer matches the lessons.
 */
async function expected(): Promise<string> {
  // Which file each lesson lives in, read from the imports of lessons.ts, so each can be loaded by itself.
  const imports = [...readFileSync(join(here, "lessons.ts"), "utf8").matchAll(/^import \{ (\w+) \} from "(\.\/[\w/]+)";$/gm)].map((m) => ({ name: m[1]!, path: m[2]! }));
  const where = new Map<string, { name: string; path: string }>();
  for (const { name, path } of imports) {
    const lesson = ((await import(/* @vite-ignore */ path)) as Record<string, StepLesson>)[name]!;
    where.set(lesson.slug, { name, path });
  }
  const entries = LESSONS.map((l) => `  ${JSON.stringify(infoOf(l))},`).join("\n");
  const loaders = LESSONS.map((l) => `  ${JSON.stringify(l.slug)}: () => import("${where.get(l.slug)!.path}").then((m) => m.${where.get(l.slug)!.name}),`).join("\n");
  return `// Written by lessonIndex.test.ts from the lessons themselves. Do not edit by hand: after adding or changing a
// lesson run  UPDATE_LESSON_INDEX=1 npx vitest run src/lib/learn/lessonIndex.test.ts
import type { LessonInfo, StepLesson } from "./course";

/** What lists of lessons show, for every lesson that ships with the application, in the order they are best taken. */
export const LESSON_INDEX: LessonInfo[] = [
${entries}
];

const LOADERS: Record<string, () => Promise<StepLesson>> = {
${loaders}
};

/** Fetches one lesson, whole: its own file and nothing else. Nothing when no lesson has that name. */
export const loadLesson = (slug: string): Promise<StepLesson | undefined> => (Object.hasOwn(LOADERS, slug) ? LOADERS[slug]!() : Promise.resolve(undefined));
`;
}

describe("the index of lessons", () => {
  it("matches the lessons it was made from", async () => {
    const text = await expected();
    if (process.env.UPDATE_LESSON_INDEX) writeFileSync(TARGET, text);
    expect(readFileSync(TARGET, "utf8")).toBe(text);
    expect(LESSON_INDEX.map((l) => l.slug)).toEqual(LESSONS.map((l) => l.slug));
  });

  it("loads each lesson by itself, and nothing for a name it does not know", async () => {
    for (const lesson of LESSONS) expect(await loadLesson(lesson.slug)).toBe(lesson);
    expect(await loadLesson("no-such-lesson")).toBeUndefined();
    expect(await loadLesson("constructor")).toBeUndefined();
  });

  it("is small beside the lessons themselves", () => {
    const whole = JSON.stringify(LESSONS).length;
    const index = JSON.stringify(LESSON_INDEX).length;
    expect(index).toBeLessThan(whole / 10);
  });
});
