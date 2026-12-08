"use client";

import { useState } from "react";
import { ALGORITHMS, healthyCount, initialBalancer, reset, send, setAlgorithm, toggleHealth, type Algorithm } from "@/lib/learn/loadBalancer";

/**
 * The load balancing playground: send requests one at a time, change the algorithm, and take servers out.
 * Everything shown comes from the engine in lib/learn/loadBalancer, so it is the same every time.
 */
export function LoadBalancerSim() {
  const [state, setState] = useState(() => initialBalancer());
  const [said, setSaid] = useState("No requests sent yet.");
  const algorithm = ALGORITHMS.find((a) => a.value === state.algorithm)!;

  const sendNext = () => {
    const next = send(state);
    setState(next);
    setSaid(next.last === null ? `Request ${next.total} was dropped: no server is healthy.` : `Request ${next.total} went to Server ${next.last}.`);
  };

  return (
    <div className="sim" role="group" aria-label="Load balancing playground">
      <div className="sim-diagram sim-lb">
        <div className="sim-node sim-source">
          <span className="sim-kicker">Incoming requests</span>
          <button type="button" className="btn btn-primary" onClick={sendNext}>
            Send next request
          </button>
        </div>
        <div className="sim-arrow" aria-hidden="true">
          →
        </div>
        <div className="sim-node sim-hub">
          <strong>Load balancer</strong>
          <span>{algorithm.label}</span>
        </div>
        <div className="sim-arrow" aria-hidden="true">
          →
        </div>
        <ul className="sim-targets" aria-label="Servers">
          {state.servers.map((server) => (
            <li
              key={server.id}
              // The key changes with the total, so the highlight plays again when the same server is picked twice running.
              className={`sim-node sim-server${server.healthy ? "" : " is-down"}${state.last === server.id ? " is-active" : ""}`}
            >
              <strong>Server {server.id}</strong>
              <span>
                {server.healthy ? "" : "Unhealthy · "}
                {server.assigned} assigned
              </span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setState(toggleHealth(state, server.id));
                  setSaid(`Server ${server.id} is now ${server.healthy ? "unhealthy and out of the rotation" : "healthy and back in the rotation"}.`);
                }}
              >
                Mark {server.healthy ? "unhealthy" : "healthy"}
                <span className="sr-only"> Server {server.id}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div className="sim-controls">
        <fieldset className="sim-choice">
          <legend>Algorithm</legend>
          {ALGORITHMS.map((a) => (
            <label key={a.value} className="choice">
              <input
                type="radio"
                name="lb-algorithm"
                checked={state.algorithm === a.value}
                onChange={() => {
                  setState(setAlgorithm(state, a.value as Algorithm));
                  setSaid(`Algorithm: ${a.label}. ${a.explains}`);
                }}
              />
              <span>{a.label}</span>
            </label>
          ))}
        </fieldset>
        <button
          type="button"
          className="btn"
          onClick={() => {
            setState(reset(state));
            setSaid("Reset: counters cleared and every server healthy.");
          }}
        >
          Reset
        </button>
      </div>

      <p className="hint">{algorithm.explains}</p>
      <dl className="sim-facts">
        <div>
          <dt>Total requests</dt>
          <dd>{state.total}</dd>
        </div>
        <div>
          <dt>Healthy servers</dt>
          <dd>{healthyCount(state)}</dd>
        </div>
        <div>
          <dt>Dropped</dt>
          <dd>{state.dropped}</dd>
        </div>
      </dl>
      <p className="sim-said" role="status">
        {said}
      </p>
    </div>
  );
}
