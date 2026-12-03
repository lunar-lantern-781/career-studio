"use client";

import { useState } from "react";
import { ENDPOINTS, RATE_LIMIT, RATE_RANGE, evaluate, type Endpoint } from "@/lib/learn/apiGateway";

/** The API gateway simulation: choose the endpoint, whether the token is valid and how fast the client calls, and see what comes back and why. */
export function ApiGatewaySim() {
  const [endpoint, setEndpoint] = useState<Endpoint>("orders");
  const [validToken, setValidToken] = useState(true);
  const [rate, setRate] = useState(50);
  const result = evaluate({ endpoint, validToken, rate });
  const chosen = ENDPOINTS.find((e) => e.value === endpoint)!;

  return (
    <div className="sim" role="group" aria-label="API gateway simulation">
      <div className="sim-diagram sim-gw">
        <div className="sim-node sim-source">
          <span className="sim-kicker">Client application</span>
          <code>{chosen.request}</code>
          <span>{rate} requests a second</span>
        </div>
        <div className="sim-arrow" aria-hidden="true">
          →
        </div>
        <div className={`sim-node sim-hub${result.status === 200 ? "" : " is-blocking"}`}>
          <strong>API gateway</strong>
          <span>Authentication {result.auth}</span>
          <span>Rate limit {result.limit === "ok" ? "OK" : result.limit === "exceeded" ? "exceeded" : "not checked"}</span>
        </div>
        <div className="sim-arrow" aria-hidden="true">
          {result.forwardedTo ? "→" : "✕"}
        </div>
        <ul className="sim-targets" aria-label="Services">
          {ENDPOINTS.map((e) => {
            const target = e.value === endpoint;
            return (
              <li key={e.value} className={`sim-node sim-server${target && result.forwardedTo ? " is-active" : ""}${target && !result.forwardedTo ? " is-down" : ""}`}>
                <strong>{e.service}</strong>
                <span>{target ? (result.forwardedTo ? "Forwarded" : "Blocked at the gateway") : "Not called"}</span>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="sim-controls">
        <div className="field">
          <label htmlFor="gw-endpoint">Endpoint</label>
          <select id="gw-endpoint" className="input" value={endpoint} onChange={(e) => setEndpoint(e.target.value as Endpoint)}>
            {ENDPOINTS.map((e) => (
              <option key={e.value} value={e.value}>
                {e.label}
              </option>
            ))}
          </select>
        </div>
        <label className="choice">
          <input type="checkbox" checked={validToken} onChange={(e) => setValidToken(e.target.checked)} />
          <span>Valid token</span>
        </label>
        <div className="field sim-slider">
          <label htmlFor="gw-rate">
            Rate: <output htmlFor="gw-rate">{rate}</output> requests a second
          </label>
          <input id="gw-rate" type="range" min={RATE_RANGE.min} max={RATE_RANGE.max} step={RATE_RANGE.step} value={rate} onChange={(e) => setRate(Number(e.target.value))} />
        </div>
      </div>

      <div className={`sim-result${result.status === 200 ? " is-ok" : " is-refused"}`} role="status">
        <strong>
          {result.status} {result.statusText}
        </strong>
        <span>{result.explanation}</span>
      </div>
      <p className="hint">Illustrative limit: {RATE_LIMIT} requests a second.</p>
    </div>
  );
}
