"use client";

import { useEffect, useState } from "react";
import { api, describeError, type AiUsage as Usage } from "@/lib/api";
import { useSession } from "./Session";

const STEP: Record<string, string> = { extraction: "Reading a resume", analysis: "Analysis", research: "Client research", tailoring: "Tailoring" };
const number = (n: number) => n.toLocaleString("en-US");
const dollars = (n: number | null) => (n === null ? "not known" : n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`);
const time = (iso: string) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

/**
 * Temporary: how long each AI call took and how many tokens it used, so models can be compared on the same job.
 * Only figures are recorded, never what was sent or received. The cost is an estimate from OpenAI's list prices.
 */
export function AiUsage() {
  const [state, setState] = useState<{ kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; usage: Usage }>({ kind: "loading" });
  const [reload, setReload] = useState(0);
  const owner = useSession()?.owner === true;

  useEffect(() => {
    if (!owner) return;
    const controller = new AbortController();
    api
      .getAiUsage(controller.signal)
      .then((r) => setState({ kind: "ready", usage: r.data }))
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setState({ kind: "error", message: describeError(e) });
      });
    return () => controller.abort();
  }, [reload, owner]);

  // These figures cover every account, so only the owner sees them.
  if (!owner) return null;

  return (
    <section className="card" aria-labelledby="ai-usage-heading" style={{ marginTop: 16 }}>
      <h2 id="ai-usage-heading">AI usage (temporary check)</h2>
      <p className="hint">
        Time and tokens for each call to OpenAI, recorded to compare models. Nothing that was sent or received is kept. Cost is an estimate from
        OpenAI&apos;s list prices on 1 December 2026; free allowances are not taken into account.
      </p>
      {state.kind === "loading" && <p className="muted">Loading…</p>}
      {state.kind === "error" && (
        <p className="field-msg error" role="alert">
          <span className="tag">Error:</span> {state.message}
        </p>
      )}
      {state.kind === "ready" && state.usage.calls.length === 0 && <p className="muted">No AI calls have been recorded yet. Run an analysis or propose changes, then come back.</p>}
      {state.kind === "ready" && state.usage.calls.length > 0 && (
        <>
          <h3>By step and model</h3>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Step</th>
                  <th scope="col">Model</th>
                  <th scope="col" className="num">Calls</th>
                  <th scope="col" className="num">Average seconds</th>
                  <th scope="col" className="num">Tokens in</th>
                  <th scope="col" className="num">Tokens out</th>
                  <th scope="col" className="num">Estimated cost</th>
                </tr>
              </thead>
              <tbody>
                {state.usage.totals.map((t) => (
                  <tr key={`${t.task}:${t.model}`}>
                    <th scope="row">{STEP[t.task] ?? t.task}</th>
                    <td>{t.model}</td>
                    <td className="num">{number(t.calls)}</td>
                    <td className="num">{t.averageSeconds.toFixed(1)}</td>
                    <td className="num">{number(t.inputTokens)}</td>
                    <td className="num">{number(t.outputTokens)}</td>
                    <td className="num">{dollars(t.cost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3>Latest calls</h3>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">When</th>
                  <th scope="col">Step</th>
                  <th scope="col">Model</th>
                  <th scope="col" className="num">Seconds</th>
                  <th scope="col" className="num">Tokens in</th>
                  <th scope="col" className="num">Tokens out</th>
                  <th scope="col" className="num">Of which thinking</th>
                  <th scope="col" className="num">Estimated cost</th>
                </tr>
              </thead>
              <tbody>
                {state.usage.calls.slice(0, 30).map((c, i) => (
                  <tr key={`${c.at}:${i}`}>
                    <td>{time(c.at)}</td>
                    <td>{STEP[c.task] ?? c.task}</td>
                    <td>
                      {c.model}
                      {c.tier === "priority" ? " (fast)" : ""}
                    </td>
                    <td className="num">{c.seconds.toFixed(1)}</td>
                    <td className="num">{number(c.inputTokens)}</td>
                    <td className="num">{number(c.outputTokens)}</td>
                    <td className="num">{number(c.reasoningTokens)}</td>
                    <td className="num">{dollars(c.cost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <div style={{ marginTop: 10 }}>
        <button type="button" className="btn btn-sm" onClick={() => setReload((n) => n + 1)}>
          Refresh
        </button>
      </div>
    </section>
  );
}
