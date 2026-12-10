import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { lessonsIn } from "../catalog";
import { LESSONS } from "../lessons";
import { assemble, checkNames, compilerMessages, readRun } from "../remoteRun";

/**
 * The C# lessons say what programs print and what the compiler warns about. C# cannot run in the learner's
 * browser, so nothing checks those claims as the lesson is read: they are checked here instead, by compiling
 * and running every program in the lessons with the .NET SDK (`dotnet run file.cs`).
 *
 * This takes a minute or two, so it runs only when asked for:
 *   CS_TRUTH=1 npx vitest run src/lib/learn/cs/truth.test.ts
 * Run it whenever a C# lesson is added or changed.
 */
const dotnet = join(process.cwd(), "..", "..", "scripts", "dotnet");
const wanted = process.env.CS_TRUTH === "1";

function run(code: string, setup = ""): { output: string[]; warnings: { line: number; message: string }[]; errors: number[]; errorMessages: string[] } {
  const dir = mkdtempSync(join(tmpdir(), "cs-lesson-"));
  const file = join(dir, "lesson.cs");
  // Lines the lesson does not show (a package, a using) go in front; line numbers below are counted without them.
  const hidden = setup ? setup.split("\n").length : 0;
  writeFileSync(file, setup ? `${setup}\n${code}` : code);
  let text = "";
  try {
    text = execFileSync(dotnet, ["run", file], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 120_000 }) as string;
  } catch (e) {
    const failed = e as { stdout?: string; stderr?: string };
    text = `${failed.stdout ?? ""}\n${failed.stderr ?? ""}`;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  const output: string[] = [];
  const warnings: { line: number; message: string }[] = [];
  const errors: number[] = [];
  const errorMessages: string[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trimEnd();
    const diagnostic = /lesson\.cs\((\d+),\d+\): (warning|error) CS\d+: (.*)$/.exec(line);
    if (diagnostic) {
      if (diagnostic[2] === "error") (errors.push(Number(diagnostic[1]) - hidden), errorMessages.push(diagnostic[3]!));
      else warnings.push({ line: Number(diagnostic[1]) - hidden, message: diagnostic[3]! });
    } else if (line.startsWith("Unhandled exception. ")) output.push(line.slice("Unhandled exception. ".length));
    else if (line.length > 0 && !line.startsWith("   at ") && !/^(warning|error|Build|The build)/i.test(line)) output.push(line);
  }
  return { output: errors.length > 0 ? [] : output, warnings, errors, errorMessages };
}

const lessons = lessonsIn("csharp", LESSONS);
// Each distinct program is run once; every step that shows it is checked against that one run.
const programs = new Map<string, ReturnType<typeof run>>();
const resultOf = (code: string, setup?: string) => programs.get(code) ?? programs.set(code, run(code, setup)).get(code)!;

describe.runIf(wanted)("the C# lessons say what the programs really do", () => {
  for (const lesson of lessons)
    for (const [index, step] of lesson.steps.entries()) {
      const code = step.code;
      if (!code || code.language !== "C#") continue;
      it(`${lesson.slug} step ${index + 1}`, { timeout: 180_000 }, () => {
        const real = resultOf(code.code, code.setup);
        // A step may be about a program the compiler refuses: then the lines it marks must be the lines refused.
        expect({ step: index + 1, compileErrors: [...new Set(real.errors)].sort() }).toEqual({ step: index + 1, compileErrors: [...new Set((code.errors ?? []).map((e) => e.line))].sort() });
        for (const shown of code.errors ?? []) expect({ step: index + 1, quoted: real.errorMessages.some((m) => m.startsWith(shown.message.slice(0, 40))) }).toEqual({ step: index + 1, quoted: true });
        if ((code.errors ?? []).length > 0) return;
        // Where a step says what the compiler warns about (or that it warns about nothing), that is all it warns about.
        if (code.warnings) expect({ step: index + 1, warningLines: [...new Set(real.warnings.map((w) => w.line))].sort() }).toEqual({ step: index + 1, warningLines: [...new Set(code.warnings.map((w) => w.line))].sort() });
        // A step partway through a program shows what has been printed so far; the last step for a program shows all of it.
        if (code.output) expect(real.output.slice(0, code.output.length)).toEqual(code.output);
        for (const shown of code.warnings ?? [])
          expect({ step: index + 1, warned: real.warnings.some((w) => w.line === shown.line && w.message.startsWith(shown.message.slice(0, 40))) }).toEqual({ step: index + 1, warned: true });
      });
    }

  it("each program's full output is shown by some step", () => {
    for (const lesson of lessons)
      for (const code of new Set(lesson.steps.map((s) => s.code?.code).filter((c): c is string => !!c))) {
        const shown = lesson.steps.filter((s) => s.code?.code === code && s.code.output).map((s) => s.code!.output!);
        const setup = lesson.steps.find((s) => s.code?.code === code)?.code?.setup;
        if (shown.length === 0 || resultOf(code, setup).errors.length > 0) continue; // only asked about, or one that does not compile
        expect({ lesson: lesson.slug, longest: shown.sort((a, b) => b.length - a.length)[0] }).toEqual({ lesson: lesson.slug, longest: resultOf(code, setup).output });
      }
  });
});

describe.runIf(wanted)("the C# exercises can be done, and are not done already", () => {
  for (const lesson of lessons)
    for (const [index, step] of lesson.steps.entries()) {
      const exercise = step.exercise;
      if (!exercise) continue;
      // The same program the learner's browser sends to the service, compiled and run here instead.
      const attempt = (code: string) => {
        const marker = "##check-test";
        const { program, linesBefore } = assemble(exercise, code, marker);
        const real = run(program);
        const stdout = [...real.output].join("\n");
        return { real, linesBefore, result: readRun(exercise, { outcome: "ok", stdout, stderr: "", compileOutput: "" }, marker, checkNames(exercise.harness ?? "")) };
      };
      it(`${lesson.slug} step ${index + 1}: the solution passes every check`, { timeout: 180_000 }, () => {
        const { real, result } = attempt(exercise.solution);
        expect({ compileErrors: real.errorMessages, checks: result.tests }).toEqual({ compileErrors: [], checks: checkNames(exercise.harness!).map((name) => ({ name, passed: true, got: expect.any(String) })) });
        expect(result.tests.length).toBeGreaterThanOrEqual(2);
      });
      it(`${lesson.slug} step ${index + 1}: the starting code compiles and does not pass`, { timeout: 180_000 }, () => {
        const { real, result } = attempt(exercise.starter);
        expect(real.errorMessages).toEqual([]);
        expect(result.passed).toBe(false);
      });
    }

  it("a compiler error is reported on the learner's own line, and one in the checks is said to be there", { timeout: 180_000 }, () => {
    // The compiler's own lines, rebuilt, are fed to the same reader the page uses.
    const found = (harness: string, code: string) => {
      const { program, linesBefore } = assemble({ harness }, code, "m");
      const real = run(program);
      return compilerMessages(real.errorMessages.map((m, i) => `lesson.cs(${real.errors[i]},1): error CS0000: ${m}`).join("\n"), linesBefore);
    };
    // A missing semicolon on the learner's first line.
    expect(found('Check("a", () => Twice(2), 4);', "int Twice(int n) => n * 2")).toEqual([expect.objectContaining({ line: 1, message: expect.stringContaining("; expected") })]);
    // The learner renamed the method the checks call: the error is in the checks, and names what is missing.
    expect(found('Check("a", () => Twice(2), 4);', "int Double(int n) => n * 2;")).toEqual([expect.objectContaining({ line: null, message: expect.stringContaining("Twice") })]);
  });
});

describe("the C# course", () => {
  it("has lessons, each written in C# throughout", () => {
    expect(lessons.length).toBeGreaterThanOrEqual(3);
    for (const lesson of lessons) expect(lesson.steps.every((s) => s.code?.language === "C#")).toBe(true);
  });
});
