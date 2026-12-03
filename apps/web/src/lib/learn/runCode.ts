import type { Exercise } from "./course";

/**
 * Runs code a learner wrote, in their own browser, and reports what it printed and which checks it passed.
 *
 * The code is someone's typing, possibly pasted from anywhere, so it is kept away from the application:
 * - It runs inside a frame with no access to the page: a different origin, so it has no cookies, cannot read
 *   anything the app stores, and cannot call the app's API as the signed-in person.
 * - Inside that frame it runs on a thread of its own (a worker), so a loop that never ends cannot freeze the
 *   page. After a time limit the frame is thrown away, which ends the code.
 * - What comes back is plain text and yes/no results, capped in size, and shown as text.
 * Nothing is sent to the server: running an exercise costs nothing.
 */
export interface RunResult {
  output: string[];
  /** A message when the code threw, could not be read, or ran too long. */
  error: string | null;
  tests: { name: string; passed: boolean; got: string }[];
  /** True when every check passed and, where asked for, the output matched. */
  passed: boolean;
}

export const RUN_LIMITS = { timeMs: 3000, lines: 200, lineChars: 500, codeChars: 20_000 } as const;

/** What the worker runs. Kept as a function so it is type-checked, and turned into text to start the worker. */
function workerMain() {
  const scope = self as unknown as { onmessage: ((e: MessageEvent) => void) | null; postMessage: (m: unknown) => void; console: Record<string, unknown> };
  const output: string[] = [];
  const show = (value: unknown, depth = 0): string => {
    if (typeof value === "string") return depth === 0 ? value : JSON.stringify(value);
    if (typeof value === "function") return `[Function${value.name ? ": " + value.name : ""}]`;
    if (typeof value === "bigint") return `${value}n`;
    if (value === undefined || value === null || typeof value !== "object") return String(value);
    if (value instanceof Error) return `${value.name}: ${value.message}`;
    if (depth > 3) return Array.isArray(value) ? "[…]" : "{…}";
    try {
      if (Array.isArray(value)) return `[${value.map((v) => show(v, depth + 1)).join(", ")}]`;
      const entries = Object.entries(value as Record<string, unknown>).map(([k, v]) => `${k}: ${show(v, depth + 1)}`);
      return entries.length > 0 ? `{ ${entries.join(", ")} }` : "{}";
    } catch {
      return String(value);
    }
  };
  const print = (...args: unknown[]) => {
    if (output.length < 200) output.push(args.map((a) => show(a)).join(" ").slice(0, 500));
  };
  for (const name of ["log", "info", "warn", "error", "debug"]) scope.console[name] = print;
  const json = (value: unknown) => {
    try {
      return JSON.stringify(value) ?? String(value);
    } catch {
      return String(value);
    }
  };
  scope.onmessage = async (event: MessageEvent) => {
    const { code, tests, settleMs } = event.data as { code: string; tests: { name: string; expr: string; expected: unknown }[]; settleMs: number };
    let error: string | null = null;
    let checks: (() => unknown)[] = [];
    try {
      // The checks are made inside the same scope as the code, so they can call what it defines.
      const body = `${code}\n;return [${tests.map((t) => `() => (${t.expr})`).join(",")}];`;
      checks = new Function(body)() as (() => unknown)[];
    } catch (e) {
      error = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    }
    // Timers and promises the code started get a moment to finish before the output is read.
    await new Promise((done) => setTimeout(done, settleMs));
    const results: { name: string; passed: boolean; got: string }[] = [];
    for (const [i, test] of tests.entries()) {
      try {
        if (!checks[i]) throw new Error("the code did not run");
        const got = await checks[i]!();
        results.push({ name: test.name, passed: json(got) === json(test.expected), got: json(got).slice(0, 300) });
      } catch (e) {
        results.push({ name: test.name, passed: false, got: e instanceof Error ? `${e.name}: ${e.message}` : String(e) });
      }
    }
    scope.postMessage({ output, error, tests: results });
  };
}

/** The page inside the frame: it starts the worker, passes the code in and the result out, and nothing else. */
export function runnerDocument(): string {
  const worker = `(${workerMain.toString()})()`;
  const frame = `
    const source = ${JSON.stringify(worker)};
    addEventListener("message", (event) => {
      let worker;
      try {
        worker = new Worker(URL.createObjectURL(new Blob([source], { type: "text/javascript" })));
      } catch (e) {
        parent.postMessage({ output: [], error: "This browser could not start the code runner.", tests: [] }, "*");
        return;
      }
      worker.onmessage = (m) => parent.postMessage(m.data, "*");
      worker.onerror = (e) => parent.postMessage({ output: [], error: String(e.message || "The code could not be run."), tests: [] }, "*");
      worker.postMessage(event.data);
    }, { once: true });
    parent.postMessage({ ready: true }, "*");`;
  return `<!doctype html><meta charset="utf-8"><title>Code runner</title><script>${frame.replace(/<\/script/gi, "<\\/script")}</script>`;
}

/** Whether a run counts as done: every check passed, nothing threw, and the output is as asked when it was asked for. */
export function judge(exercise: Pick<Exercise, "expectedOutput" | "tests">, raw: { output: string[]; error: string | null; tests: RunResult["tests"] }): RunResult {
  const outputRight = !exercise.expectedOutput || (raw.output.length === exercise.expectedOutput.length && raw.output.every((line, i) => line === exercise.expectedOutput![i]));
  const testsRight = raw.tests.length === exercise.tests.length && raw.tests.every((t) => t.passed);
  return { ...raw, passed: raw.error === null && outputRight && testsRight };
}

/** Runs the code against an exercise's checks. Always settles: with the result, or with an error after the time limit. */
export function runCode(code: string, exercise: Pick<Exercise, "tests" | "expectedOutput" | "settleMs">): Promise<RunResult> {
  const failed = (error: string): RunResult => ({ output: [], error, tests: [], passed: false });
  if (code.length > RUN_LIMITS.codeChars) return Promise.resolve(failed("That is more code than this exercise can run."));
  return new Promise((resolve) => {
    const frame = document.createElement("iframe");
    // Scripts only: no same-origin access, no forms, no pop-ups, no navigation of this page.
    frame.setAttribute("sandbox", "allow-scripts");
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    frame.style.display = "none";
    frame.srcdoc = runnerDocument();
    let settled = false;
    const finish = (result: RunResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      window.removeEventListener("message", onMessage);
      frame.remove(); // ends whatever the code is still doing
      resolve(result);
    };
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.contentWindow || !event.data || typeof event.data !== "object") return;
      const data = event.data as { ready?: boolean; output?: unknown; error?: unknown; tests?: unknown };
      if (data.ready) {
        frame.contentWindow?.postMessage({ code, tests: exercise.tests, settleMs: Math.min(exercise.settleMs ?? 30, 1500) }, "*");
        return;
      }
      // Whatever came back is treated as text and yes/no, whatever the code tried to make it.
      const output = Array.isArray(data.output) ? data.output.slice(0, RUN_LIMITS.lines).map((l) => String(l).slice(0, RUN_LIMITS.lineChars)) : [];
      const tests = Array.isArray(data.tests)
        ? data.tests.slice(0, 50).map((t: { name?: unknown; passed?: unknown; got?: unknown }) => ({ name: String(t?.name ?? ""), passed: t?.passed === true, got: String(t?.got ?? "").slice(0, 300) }))
        : [];
      finish(judge(exercise, { output, error: typeof data.error === "string" ? data.error.slice(0, 500) : null, tests }));
    };
    const timer = setTimeout(() => finish(failed("The code ran for too long and was stopped. Is there a loop that never ends?")), RUN_LIMITS.timeMs);
    window.addEventListener("message", onMessage);
    document.body.appendChild(frame);
  });
}
