"use client";

import { useState } from "react";
import type { Exercise } from "@/lib/learn/course";
import { RUN_LIMITS, runCode, type RunResult } from "@/lib/learn/runCode";
import { checkTypeScript, type Diagnostic } from "@/lib/learn/typecheck";

/**
 * Code to write and run. The code runs in the browser, shut away from the application (see runCode), and
 * the checks say plainly what was expected and what came back. A solution is there for anyone who is stuck,
 * after they have tried once.
 */
export function ExerciseBox({ exercise }: { exercise: Exercise }) {
  const [code, setCode] = useState(exercise.starter);
  const [result, setResult] = useState<RunResult | null>(null);
  const [running, setRunning] = useState(false);
  const [tried, setTried] = useState(false);
  const [showSolution, setShowSolution] = useState(false);
  /** For TypeScript: what the compiler reported. Null before a run and when it could not be checked. */
  const [diagnostics, setDiagnostics] = useState<Diagnostic[] | null>(null);
  const typed = exercise.language === "ts";

  const run = async () => {
    setRunning(true);
    try {
      let runnable = code;
      if (typed) {
        // TypeScript is checked first. It only runs when the compiler accepts it, as in a real project.
        const checked = await checkTypeScript(code);
        setDiagnostics(checked.diagnostics);
        if (checked.diagnostics.length > 0) return setResult({ output: [], error: null, tests: [], passed: false });
        runnable = checked.js;
      }
      setResult(await runCode(runnable, exercise));
    } catch (e) {
      setDiagnostics(null);
      setResult({ output: [], error: e instanceof Error ? e.message : "The code could not be checked.", tests: [], passed: false });
    } finally {
      setRunning(false);
      setTried(true);
    }
  };
  const refused = typed && diagnostics !== null && diagnostics.length > 0;

  const outputWrong = result && exercise.expectedOutput && !(result.output.length === exercise.expectedOutput.length && result.output.every((l, i) => l === exercise.expectedOutput![i]));

  return (
    <div className="exercise" role="group" aria-label="Exercise: write and run code">
      <div className="exercise-task">
        {exercise.task.map((t, i) => (
          <p key={i}>{t}</p>
        ))}
      </div>
      <div className="field">
        <label htmlFor="exercise-code">Your code</label>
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
          {typed ? "Checked by the real TypeScript compiler in your browser (the first check downloads it, which takes a moment), then run" : "Runs"} in your browser,
          shut away from the rest of the app, and stops after {RUN_LIMITS.timeMs / 1000} seconds.
        </span>
      </div>
      <div className="exercise-actions">
        <button type="button" className="btn btn-primary" onClick={run} disabled={running} aria-busy={running}>
          {running ? (typed ? "Checking…" : "Running…") : typed ? "Check and run" : "Run"}
        </button>
        <button
          type="button"
          className="btn"
          disabled={running || code === exercise.starter}
          onClick={() => {
            setCode(exercise.starter);
            setResult(null);
            setDiagnostics(null);
          }}
        >
          Start over
        </button>
        {tried && (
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
              ? typed
                ? "It compiles, and every check passed."
                : "Every check passed."
              : refused
                ? `The compiler found ${diagnostics!.length} ${diagnostics!.length === 1 ? "problem" : "problems"}, so the code was not run.`
                : result.error
                ? "The code stopped with an error."
                : `${result.tests.filter((t) => t.passed).length} of ${result.tests.length} checks passed${outputWrong ? "; the output is not what was asked for" : ""}.`}
          </p>
        )}
      </div>

      {refused && (
        <ul className="exercise-diagnostics" aria-label="What the compiler found">
          {diagnostics!.map((d, i) => (
            <li key={i}>
              <span className="code-ref">Line {d.line}</span>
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
