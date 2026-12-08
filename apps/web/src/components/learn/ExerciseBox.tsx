"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api, describeError } from "@/lib/api";
import type { Exercise } from "@/lib/learn/course";
import { assemble, checkNames, compilerMessages, newMarker, readRun } from "@/lib/learn/remoteRun";
import { RUN_LIMITS, runCode, type RunResult } from "@/lib/learn/runCode";
import { checkTypeScript } from "@/lib/learn/typecheck";
import { useSession } from "../Session";

/** What a compiler reported. `line` is in the learner's own code, or null when it is about the exercise's checks. */
interface Problem {
  line: number | null;
  message: string;
}

const LANGUAGE_NAMES = { ts: "TypeScript", csharp: "C#" } as const;

/**
 * Code to write and run, with checks that say plainly what was expected and what came back. A solution is
 * there for anyone who is stuck, after they have tried once. Where the code runs depends on the language:
 * - JavaScript runs in the browser, shut away from the application (see runCode).
 * - TypeScript is type-checked in the browser first and runs there only when the compiler accepts it.
 * - C# cannot run in a browser: it is compiled and run by a code-running service outside the application,
 *   through the application's server, a limited number of times a day. The page says so before anything is sent.
 */
export function ExerciseBox({ exercise }: { exercise: Exercise }) {
  const [code, setCode] = useState(exercise.starter);
  const [result, setResult] = useState<RunResult | null>(null);
  const [running, setRunning] = useState(false);
  const [tried, setTried] = useState(false);
  const [showSolution, setShowSolution] = useState(false);
  /** What the compiler reported on the last run. Null before a run and when it could not be checked. */
  const [problems, setProblems] = useState<Problem[] | null>(null);
  const typed = exercise.language === "ts";
  const remote = exercise.language === "csharp";
  const compiled = typed || remote;

  // For a language run by the service: whether this copy has one, and how many runs are left today.
  const [service, setService] = useState<{ configured: boolean; left: number } | null>(null);
  const session = useSession();
  const account = session ? session.signedIn === true && session.guest !== true : null;
  useEffect(() => {
    if (!remote || account === null) return;
    // Running code on the service is for accounts: a visitor is told so, and is not sent to sign in for looking.
    if (!account) return setService({ configured: false, left: 0 });
    const controller = new AbortController();
    api
      .getCodeRunner(controller.signal)
      .then((r) => setService({ configured: r.data.configured && r.data.languages.includes("csharp"), left: r.data.runsLeftToday }))
      .catch(() => {
        if (!controller.signal.aborted) setService({ configured: false, left: 0 });
      });
    return () => controller.abort();
  }, [remote, account]);
  const unavailable = remote && service !== null && !service.configured;

  const run = async () => {
    setRunning(true);
    const notRun: RunResult = { output: [], error: null, tests: [], passed: false };
    try {
      if (remote) {
        const marker = newMarker();
        const { program, linesBefore } = assemble(exercise, code, marker);
        const r = await api.runOnService({ language: "csharp", code: program });
        setService((s) => (s ? { ...s, left: r.data.runsLeftToday } : s));
        if (r.data.outcome === "compile_error") {
          const found = compilerMessages(r.data.compileOutput, linesBefore);
          // If the compiler's words could not be picked apart, show them as they came rather than nothing.
          setProblems(found.length > 0 ? found : [{ line: null, message: r.data.compileOutput.trim().slice(0, 600) || "The code did not compile." }]);
          setResult(notRun);
        } else {
          setProblems([]);
          setResult(readRun(exercise, r.data, marker, checkNames(exercise.harness ?? "")));
        }
        return;
      }
      let runnable = code;
      if (typed) {
        // TypeScript is checked first. It only runs when the compiler accepts it, as in a real project.
        const checked = await checkTypeScript(code);
        setProblems(checked.diagnostics);
        if (checked.diagnostics.length > 0) return setResult(notRun);
        runnable = checked.js;
      }
      setResult(await runCode(runnable, exercise));
    } catch (e) {
      setProblems(null);
      setResult({ ...notRun, error: remote ? describeError(e) : e instanceof Error ? e.message : "The code could not be checked." });
    } finally {
      setRunning(false);
      setTried(true);
    }
  };
  const refused = compiled && problems !== null && problems.length > 0;

  const outputWrong = result && exercise.expectedOutput && !(result.output.length === exercise.expectedOutput.length && result.output.every((l, i) => l === exercise.expectedOutput![i]));

  return (
    <div className="exercise" role="group" aria-label="Exercise: write and run code">
      <div className="exercise-task">
        {exercise.task.map((t, i) => (
          <p key={i}>{t}</p>
        ))}
      </div>
      {unavailable && (
        <div className="notice warning">
          <div>
            <strong>{account === false ? "Create an account to run C#: it is free." : "Running C# is not set up on this copy of Career Studio."}</strong>
            <p>
              You can still write your answer and compare it with the solution below.
              {account === false && (
                <>
                  {" "}
                  <Link href="/signup">Create an account</Link>
                </>
              )}
            </p>
          </div>
        </div>
      )}
      <div className="field">
        <label htmlFor="exercise-code">Your code{compiled ? ` (${LANGUAGE_NAMES[exercise.language!]})` : ""}</label>
        <textarea
          id="exercise-code"
          className="textarea exercise-code"
          rows={Math.min(18, Math.max(8, code.split("\n").length + 1))}
          maxLength={RUN_LIMITS.codeChars}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          aria-describedby="exercise-code-hint"
        />
        <span id="exercise-code-hint" className="hint">
          {remote ? (
            <>
              C# cannot run in a browser. When you choose Run, this code is sent to a code-running service outside Career Studio, which compiles and
              runs it and sends back the result. Keep names, passwords and anything private out of it.
              {service?.configured ? ` ${service.left} ${service.left === 1 ? "run" : "runs"} left today.` : ""}
            </>
          ) : (
            <>
              {typed ? "Checked by the real TypeScript compiler in your browser (the first check downloads it, which takes a moment), then run" : "Runs"} in your
              browser, shut away from the rest of the app, and stops after {RUN_LIMITS.timeMs / 1000} seconds.
            </>
          )}
        </span>
      </div>
      <div className="exercise-actions">
        {!unavailable && (
          <button type="button" className="btn btn-primary" onClick={run} disabled={running || (remote && service === null)} aria-busy={running}>
            {running ? (remote ? "Compiling and running…" : typed ? "Checking…" : "Running…") : typed ? "Check and run" : "Run"}
          </button>
        )}
        <button
          type="button"
          className="btn"
          disabled={running || code === exercise.starter}
          onClick={() => {
            setCode(exercise.starter);
            setResult(null);
            setProblems(null);
          }}
        >
          Start over
        </button>
        {(tried || unavailable) && (
          <button type="button" className="btn" aria-expanded={showSolution} onClick={() => setShowSolution((s) => !s)}>
            {showSolution ? "Hide the solution" : "Show a solution"}
          </button>
        )}
      </div>

      <div role="status" className="exercise-status">
        {result && (
          <p className={`exercise-verdict ${result.passed ? "is-right" : "is-wrong"}`}>
            <strong>{result.passed ? "It works." : "Not yet."}</strong>{" "}
            {result.passed
              ? compiled
                ? "It compiles, and every check passed."
                : "Every check passed."
              : refused
                ? `The compiler found ${problems!.length} ${problems!.length === 1 ? "problem" : "problems"}, so the code was not run.`
                : result.error
                  ? result.tests.length > 0 || !remote
                    ? "The code stopped with an error."
                    : "The code was not run."
                  : `${result.tests.filter((t) => t.passed).length} of ${result.tests.length} checks passed${outputWrong ? "; the output is not what was asked for" : ""}.`}
          </p>
        )}
      </div>

      {refused && (
        <ul className="exercise-diagnostics" aria-label="What the compiler found">
          {problems!.map((d, i) => (
            <li key={i}>
              <span className="code-ref">{d.line === null ? "In the checks" : `Line ${d.line}`}</span>
              <span>{d.message}</span>
            </li>
          ))}
        </ul>
      )}

      {result && !refused && (
        <div className="exercise-result">
          {result.error && (
            <p className="exercise-error">
              <code>{result.error}</code>
            </p>
          )}
          {result.tests.length > 0 && (
            <ul className="exercise-tests" aria-label="Checks">
              {result.tests.map((t) => (
                <li key={t.name} className={t.passed ? "is-right" : "is-wrong"}>
                  <span aria-hidden="true">{t.passed ? "✓" : "✕"}</span>
                  <span>
                    <span className="sr-only">{t.passed ? "Passed: " : "Failed: "}</span>
                    {t.name}
                    {!t.passed && (
                      <>
                        {" "}
                        <span className="hint">
                          Got <code>{t.got}</code>
                        </span>
                      </>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <section className="code-panel is-console" aria-label="What your code printed">
            <h3>Console</h3>
            {result.output.length === 0 ? (
              <p className="hint">Nothing was printed.</p>
            ) : (
              <ol>
                {result.output.map((line, i) => (
                  <li key={i}>
                    <code>{line}</code>
                  </li>
                ))}
              </ol>
            )}
            {outputWrong && (
              <p className="hint">
                Asked for: <code>{exercise.expectedOutput!.join(", ")}</code>
              </p>
            )}
          </section>
        </div>
      )}

      {showSolution && (
        <figure className="learn-code">
          <figcaption>One way to do it</figcaption>
          <pre tabIndex={0} aria-label="A solution">
            <code>{exercise.solution}</code>
          </pre>
        </figure>
      )}
    </div>
  );
}
