import type { Exercise } from "./course";
import type { RunResult } from "./runCode";

/**
 * Exercises in languages a browser cannot run (C# first) are compiled and run by the code-running service,
 * through the application's own server (ADR 0031). This file is the part that does not need a network: it
 * puts the learner's code together with the exercise's checks into one program, and reads the result back.
 *
 * The checks are C# written by the lesson's author (`harness`): top-level statements that call
 * `Check(name, () => what to try, expected)`. They go first in the program, then the Check helper, then the
 * learner's code, because C# wants top-level statements before any type the learner declares.
 */
export interface RemoteRunOutput {
  outcome: "ok" | "compile_error" | "runtime_error" | "timed_out";
  stdout: string;
  stderr: string;
  compileOutput: string;
}

/**
 * Each check prints one line that starts with a marker made for this run, so a line the learner's own code
 * prints is never mistaken for a result. (Someone determined to print the marker themselves only fools themselves.)
 */
const helper = (marker: string) => `void Check(string name, Func<object?> attempt, object? expected)
{
    string got;
    try { got = Show(attempt()); }
    catch (Exception e) { got = "threw " + e.GetType().Name; }
    Console.WriteLine($"${marker}|{name}|{got == Show(expected)}|{got}");
}
string Show(object? value) => value switch
{
    null => "null",
    string s => s,
    bool b => b ? "true" : "false",
    System.Collections.IEnumerable e => "[" + string.Join(", ", e.Cast<object?>().Select(Show)) + "]",
    IFormattable f => f.ToString(null, System.Globalization.CultureInfo.InvariantCulture),
    _ => value.ToString() ?? "",
};`;

/**
 * The service's C# project does not bring in the everyday namespaces by itself, as a new project on a
 * developer's machine does (found by running a real exercise on it), so they are named here.
 */
const USINGS = "#nullable enable\nusing System;\nusing System.Collections.Generic;\nusing System.Linq;\nusing System.Threading.Tasks;";

export const newMarker = () => `##check-${Math.random().toString(36).slice(2, 10)}`;

/** The whole program to send, and how many lines come before the learner's first line (to point errors at the right place). */
export function assemble(exercise: Pick<Exercise, "harness">, code: string, marker: string): { program: string; linesBefore: number } {
  const before = `${USINGS}\n${(exercise.harness ?? "").trim()}\n${helper(marker)}\n// ---- your code ----`;
  return { program: `${before}\n${code}`, linesBefore: before.split("\n").length };
}

export interface CompilerMessage {
  /** The line in the learner's own code, or null when the message is about the checks (for example a method they renamed). */
  line: number | null;
  message: string;
}

/** The compiler's errors, with line numbers counted in the learner's code. Warnings are left out. */
export function compilerMessages(compileOutput: string, linesBefore: number): CompilerMessage[] {
  const found: CompilerMessage[] = [];
  const seen = new Set<string>();
  for (const match of compileOutput.matchAll(/\((\d+),\d+\): error (CS\d+): (.*?)(?: \[[^\]]*\])?$/gm)) {
    const line = Number(match[1]) - linesBefore;
    const message = match[3]!.trim();
    const key = `${line}|${message}`;
    if (seen.has(key)) continue; // the build prints each error twice
    seen.add(key);
    found.push({ line: line >= 1 ? line : null, message });
  }
  return found.slice(0, 20);
}

/** Reads a finished run: the checks' verdicts from the marked lines, and everything else as what the learner's code printed. */
export function readRun(exercise: Pick<Exercise, "tests" | "expectedOutput">, out: RemoteRunOutput, marker: string, checkNames: string[]): RunResult {
  const output: string[] = [];
  const results = new Map<string, { passed: boolean; got: string }>();
  for (const line of out.stdout.split("\n")) {
    if (line.startsWith(`${marker}|`)) {
      const [, name = "", passed = "", ...got] = line.split("|");
      results.set(name, { passed: passed === "True", got: got.join("|").slice(0, 300) });
    } else if (line.trim().length > 0) output.push(line.slice(0, 500));
  }
  const tests = checkNames.map((name) => ({ name, passed: results.get(name)?.passed ?? false, got: results.get(name)?.got ?? "did not run" }));
  const error =
    out.outcome === "timed_out"
      ? "The code ran for too long and was stopped. Is there a loop that never ends?"
      : out.outcome === "runtime_error"
        ? (out.stderr.split("\n").find((l) => l.trim().length > 0) ?? "The program stopped with an error.").replace(/^Unhandled exception\. /, "").slice(0, 500)
        : null;
  return { output: output.slice(0, 200), error, tests, passed: error === null && tests.length > 0 && tests.every((t) => t.passed) };
}

/** The names of the checks in a harness, in order: the first argument of each Check(...) call. */
export const checkNames = (harness: string): string[] => [...harness.matchAll(/\bCheck\(\s*"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]!.replace(/\\"/g, '"'));
