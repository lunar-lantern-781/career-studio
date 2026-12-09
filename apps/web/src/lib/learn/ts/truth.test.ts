import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { lessonsIn } from "../catalog";
import { LESSONS } from "../lessons";

/**
 * The TypeScript lessons make claims about a compiler: this line is an error, this compiles and prints that.
 * Here every such claim is put to the same compiler the learner's browser uses (TypeScript 6, with the same
 * settings as public/ts-check-worker.js), so a lesson cannot say something that is not so.
 */
const require = createRequire(import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-require-imports
const ts = require("typescript-6") as typeof import("typescript-6");
const libDir = dirname(require.resolve("typescript-6/lib/typescript.js"));
const ENVIRONMENT = /declare const console[\s\S]*?clearTimeout\([^)]*\): void;/.exec(readFileSync(join(process.cwd(), "public", "ts-check-worker.js"), "utf8"))![0];

function compile(code: string): { lines: number[]; messages: string[]; js: string } {
  const files: Record<string, string> = { "/main.ts": code, "/environment.d.ts": ENVIRONMENT };
  let js = "";
  const read = (name: string) => files[name] ?? (name.startsWith("/lib.") ? readFileSync(join(libDir, name.slice(1)), "utf8") : undefined);
  const host: import("typescript-6").CompilerHost = {
    fileExists: (name) => read(name) !== undefined,
    readFile: read,
    getSourceFile: (name, target) => {
      const text = read(name);
      return text === undefined ? undefined : ts.createSourceFile(name, text, target, true);
    },
    getDefaultLibFileName: () => "/lib.es2020.d.ts",
    getDefaultLibLocation: () => "/",
    writeFile: (name, text) => {
      if (name.endsWith("main.js")) js = text;
    },
    getCurrentDirectory: () => "/",
    getCanonicalFileName: (name) => name,
    useCaseSensitiveFileNames: () => true,
    getNewLine: () => "\n",
  };
  const program = ts.createProgram(["/main.ts", "/environment.d.ts"], { strict: true, target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.None, lib: ["lib.es2020.d.ts"], skipLibCheck: true, types: [] }, host);
  const source = program.getSourceFile("/main.ts")!;
  const found = [...program.getSyntacticDiagnostics(source), ...program.getSemanticDiagnostics(source)];
  program.emit(source);
  return {
    lines: found.map((d) => source.getLineAndCharacterOfPosition(d.start!).line + 1),
    messages: found.map((d) => ts.flattenDiagnosticMessageText(d.messageText, " ")),
    js,
  };
}

/** Runs compiled lesson code (written by us, not by a learner) and collects what it prints; a crash is reported as a line, as the lesson shows it. */
function run(js: string, tests: { expr: string }[] = []): { output: string[]; values: string[] } {
  const output: string[] = [];
  const show = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v));
  const console = { log: (...args: unknown[]) => output.push(args.map(show).join(" ")) };
  let values: string[] = [];
  try {
    const checks = vm.runInNewContext(`(function () { ${js}\n;return [${tests.map((t) => `() => (${t.expr})`).join(",")}]; })()`, { console }) as (() => unknown)[];
    values = checks.map((c) => JSON.stringify(c()));
  } catch (e) {
    output.push(`${(e as Error).name}: ${(e as Error).message}`);
  }
  return { output, values };
}

const lessons = lessonsIn("typescript", LESSONS);

describe("the TypeScript lessons say what the compiler really does", () => {
  it("there are lessons to check", () => {
    expect(lessons.length).toBeGreaterThanOrEqual(3);
  });

  for (const lesson of lessons)
    for (const [index, step] of lesson.steps.entries()) {
      if (!step.code?.errors) continue;
      const at = `${lesson.slug} step ${index + 1}`;
      it(`${at}: the errors shown are the errors there are`, () => {
        const real = compile(step.code!.code);
        expect({ at, lines: [...new Set(real.lines)].sort(), messages: real.messages }).toMatchObject({ at, lines: [...new Set(step.code!.errors!.map((e) => e.line))].sort() });
        // What the lesson quotes is what the compiler says, at least in its opening words.
        for (const shown of step.code!.errors!) expect(real.messages.some((m) => m.startsWith(shown.message.slice(0, 40)))).toBe(true);
        if (step.code!.errors!.length === 0 && step.code!.output) expect({ at, output: run(real.js).output }).toEqual({ at, output: step.code!.output });
      });
    }

  for (const lesson of lessons)
    for (const [index, step] of lesson.steps.entries()) {
      const exercise = step.exercise;
      if (!exercise) continue;
      it(`${lesson.slug} step ${index + 1}: the exercise's solution compiles and passes, and its starting code does not`, () => {
        expect(exercise.language).toBe("ts");
        const solved = compile(exercise.solution);
        expect(solved.messages).toEqual([]);
        expect(run(solved.js, exercise.tests).values).toEqual(exercise.tests.map((t) => JSON.stringify(t.expected)));
        // The starting code must be refused by the compiler: that is what the learner is there to fix.
        expect(compile(exercise.starter).lines.length).toBeGreaterThan(0);
      });
    }
});
