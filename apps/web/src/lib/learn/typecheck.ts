/**
 * Type-checks TypeScript in the browser, for the TypeScript course's exercises. The compiler runs in a worker
 * of the application's own (public/ts-check-worker.js): checking only reads the code as text, so nothing the
 * learner wrote is run by it. The JavaScript it produces is then run in the sandbox like any other exercise.
 * The compiler is several megabytes and is fetched the first time an exercise is checked, then kept.
 */
export interface Diagnostic {
  line: number;
  column: number;
  code: number;
  message: string;
}

export interface TypeCheck {
  diagnostics: Diagnostic[];
  /** The program as JavaScript, with the types taken out. */
  js: string;
}

export const CHECK_LIMITS = { timeMs: 45_000, codeChars: 20_000 } as const;

let worker: Worker | null = null;
let next = 0;
const waiting = new Map<number, (result: TypeCheck | { failed: string }) => void>();

function start(): Worker {
  const w = new Worker("/ts-check-worker.js");
  w.onmessage = (event: MessageEvent) => {
    const data = event.data as { id: number; diagnostics?: unknown; js?: unknown; failed?: unknown };
    const done = waiting.get(data.id);
    if (!done) return;
    waiting.delete(data.id);
    if (typeof data.failed === "string") return done({ failed: data.failed });
    const diagnostics = Array.isArray(data.diagnostics)
      ? data.diagnostics.slice(0, 20).map((d: Partial<Diagnostic>) => ({ line: Number(d.line) || 1, column: Number(d.column) || 1, code: Number(d.code) || 0, message: String(d.message ?? "").slice(0, 400) }))
      : [];
    done({ diagnostics, js: typeof data.js === "string" ? data.js : "" });
  };
  w.onerror = () => {
    // The compiler could not be loaded: everyone waiting is told, and the next check starts afresh.
    for (const done of waiting.values()) done({ failed: "The TypeScript checker could not be loaded." });
    waiting.clear();
    worker = null;
  };
  return w;
}

/** The compiler's findings for a program, and the program as JavaScript. Rejects with a readable message when checking is not possible. */
export function checkTypeScript(code: string): Promise<TypeCheck> {
  if (code.length > CHECK_LIMITS.codeChars) return Promise.reject(new Error("That is more code than this exercise can check."));
  return new Promise((resolve, reject) => {
    worker ??= start();
    const id = ++next;
    const timer = setTimeout(() => {
      waiting.delete(id);
      worker?.terminate();
      worker = null;
      reject(new Error("Checking took too long and was stopped. Try again."));
    }, CHECK_LIMITS.timeMs);
    waiting.set(id, (result) => {
      clearTimeout(timer);
      if ("failed" in result) reject(new Error(result.failed));
      else resolve(result);
    });
    worker.postMessage({ id, code });
  });
}
