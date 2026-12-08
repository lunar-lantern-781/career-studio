"use client";

import { describeFrame } from "@/lib/learn/algo";
import type { CodeScene } from "@/lib/learn/course";
import { AlgoCells } from "./AlgoCells";

/** The program and what the machine holds at this step, in words, for people who cannot see the panels. */
export function describeCode(code: CodeScene): string {
  const lines = code.code.split("\n");
  const current = code.line === undefined ? [] : [code.line].flat();
  const parts = [
    current.length > 0 ? `Running line ${current.join(" and ")}: ${current.map((n) => lines[n - 1]?.trim()).join(" ")}` : "The whole program is shown.",
    code.cells ? describeFrame(code.cells) : "",
    code.variables?.length ? `Variables: ${code.variables.map((v) => `${v.name} is ${v.value}`).join("; ")}.` : "",
    code.objects?.length ? `Objects: ${code.objects.map((o) => `${o.id} is ${o.value}`).join("; ")}.` : "",
    code.stack?.length ? `Call stack, running last: ${code.stack.join(", ")}.` : "",
    code.types?.length ? `TypeScript knows: ${code.types.map((t) => `${t.name} is ${t.type}`).join("; ")}.` : "",
    code.errors ? (code.errors.length > 0 ? `The compiler reports: ${code.errors.map((e) => `line ${e.line}, ${e.message}`).join("; ")}.` : "The compiler reports no errors.") : "",
    code.warnings?.length ? `The compiler warns: ${code.warnings.map((e) => `line ${e.line}, ${e.message}`).join("; ")}.` : "",
    code.queues ? `Microtasks waiting: ${code.queues.microtasks.join(", ") || "none"}. Tasks waiting: ${code.queues.tasks.join(", ") || "none"}.` : "",
    code.output ? `Printed so far: ${code.output.join(", ") || "nothing"}.` : "",
  ];
  return parts.filter(Boolean).join(" ");
}

/**
 * A step of a coding lesson, as a debugger would show it: the program with the running line marked, the
 * variables and the objects they point at, the call stack, anything waiting to run, and what has been printed.
 * It is drawn from the step's data; nothing is executed.
 */
export function CodeView({ code }: { code: CodeScene }) {
  const lines = code.code.split("\n");
  const current = new Set(code.line === undefined ? [] : [code.line].flat());
  const wrong = new Set((code.errors ?? []).map((e) => e.line));
  const warned = new Set((code.warnings ?? []).map((e) => e.line));
  const reports = code.errors !== undefined || code.warnings !== undefined;
  const failing = (code.errors ?? []).length > 0;
  return (
    <div className={`code-view${code.cells ? " has-cells" : ""}`}>
      <p className="sr-only">{describeCode(code)}</p>
      {code.cells && (
        <div className="code-cells">
          {/* describeCode above already says it in words. */}
          <AlgoCells picture={code.cells} bars={code.cells.bars} label={code.cells.label} stackLabel={code.cells.stackLabel} quiet />
        </div>
      )}
      <div className="code-pane">
        <h3>Program{code.language ? ` (${code.language})` : ""}</h3>
        {/* Focusable so that a wide line can be scrolled to from the keyboard. */}
        <ol className="code-lines" tabIndex={0} aria-label="Program, line by line">
          {lines.map((text, i) => (
            <li
              key={i}
              className={[current.has(i + 1) ? "is-running" : "", wrong.has(i + 1) ? "has-error" : warned.has(i + 1) ? "has-warning" : ""].filter(Boolean).join(" ") || undefined}
              aria-current={current.has(i + 1) ? "step" : undefined}
            >
              <span className="code-gutter" aria-hidden="true">
                {wrong.has(i + 1) ? "✕" : warned.has(i + 1) ? "!" : current.has(i + 1) ? "▶" : i + 1}
              </span>
              <code>{text || " "}</code>
              {wrong.has(i + 1) && <span className="sr-only"> (the compiler reports an error on this line)</span>}
              {!wrong.has(i + 1) && warned.has(i + 1) && <span className="sr-only"> (the compiler warns about this line)</span>}
            </li>
          ))}
        </ol>
        {code.setup && <p className="hint code-setup">Needs at the top of the file: {code.setup.split("\n").filter((l) => l.startsWith("using ")).join(" ") || "a package reference"}</p>}
      </div>

      <div className="code-state">
        {reports && (
          <section className={`code-panel is-compiler${failing ? " has-errors" : (code.warnings ?? []).length > 0 ? " has-warnings" : ""}`} aria-label="Compiler">
            <h3>Compiler, before anything runs</h3>
            {!failing && (
              <p className="code-compiles">
                <span aria-hidden="true">✓</span> No errors: it compiles{(code.warnings ?? []).length > 0 ? ", with a warning." : "."}
              </p>
            )}
            {failing && (
              <ul>
                {code.errors!.map((e, i) => (
                  <li key={i}>
                    <span className="code-ref">Line {e.line}</span>
                    <span>{e.message}</span>
                  </li>
                ))}
              </ul>
            )}
            {(code.warnings ?? []).length > 0 && (
              <ul className="code-warnings">
                {code.warnings!.map((e, i) => (
                  <li key={i}>
                    <span className="code-ref">Warning, line {e.line}</span>
                    <span>{e.message}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
        {code.types && code.types.length > 0 && (
          <section className="code-panel is-types" aria-label="What TypeScript knows">
            <h3>What TypeScript knows</h3>
            <table>
              <tbody>
                {code.types.map((t, i) => (
                  <tr key={`${t.name}-${i}`} className={t.changed ? "is-changed" : undefined}>
                    <th scope="row">{t.name}</th>
                    <td>
                      <code>{t.type}</code>
                      {t.changed && <span className="sr-only"> (worked out in this step)</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
        {code.variables && (
          <section className="code-panel is-variables" aria-label="Variables">
            <h3>Variables</h3>
            {code.variables.length === 0 ? (
              <p className="hint">None yet.</p>
            ) : (
              <table>
                <tbody>
                  {code.variables.map((v) => (
                    <tr key={`${v.scope ?? ""}${v.name}`} className={v.changed ? "is-changed" : undefined}>
                      <th scope="row">
                        {v.name}
                        {v.scope && <span className="code-scope">{v.scope}</span>}
                      </th>
                      <td>
                        <code>{v.value}</code>
                        {v.changed && <span className="sr-only"> (changed in this step)</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        )}
        {code.objects && code.objects.length > 0 && (
          <section className="code-panel is-objects" aria-label="Objects in memory">
            <h3>Objects in memory</h3>
            <ul>
              {code.objects.map((o) => (
                <li key={o.id} className={o.changed ? "is-changed" : undefined}>
                  <span className="code-ref">{o.id}</span>
                  <code>{o.value}</code>
                  {o.changed && <span className="sr-only"> (changed in this step)</span>}
                </li>
              ))}
            </ul>
          </section>
        )}
        {code.stack && (
          <section className="code-panel is-stack" aria-label="Call stack">
            <h3>Call stack</h3>
            {code.stack.length === 0 ? (
              <p className="hint">Empty: nothing is running.</p>
            ) : (
              // Drawn top-down, the running one first, as a stack is read.
              <ol reversed>
                {[...code.stack].reverse().map((frame, i) => (
                  <li key={`${frame}-${i}`} className={i === 0 ? "is-top" : undefined}>
                    <code>{frame}</code>
                  </li>
                ))}
              </ol>
            )}
          </section>
        )}
        {code.queues && (
          <section className="code-panel is-queues" aria-label="Waiting to run">
            <h3>Waiting to run</h3>
            <dl>
              <div>
                <dt>Microtasks (promises): first</dt>
                <dd>{code.queues.microtasks.length > 0 ? code.queues.microtasks.map((m, i) => <code key={i}>{m}</code>) : <span className="hint">none</span>}</dd>
              </div>
              <div>
                <dt>Tasks (timers, events): after</dt>
                <dd>{code.queues.tasks.length > 0 ? code.queues.tasks.map((m, i) => <code key={i}>{m}</code>) : <span className="hint">none</span>}</dd>
              </div>
            </dl>
          </section>
        )}
        {code.output && (
          <section className="code-panel is-console" aria-label="Console">
            <h3>Console</h3>
            {code.output.length === 0 ? (
              <p className="hint">Nothing printed yet.</p>
            ) : (
              <ol>
                {code.output.map((line, i) => (
                  <li key={i}>
                    <code>{line}</code>
                  </li>
                ))}
              </ol>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
