"use client";

import { useState } from "react";
import { INSTANCE_CAPACITY, TRAFFIC_RANGE, evaluate } from "@/lib/learn/haArchitecture";

const STATE_WORDS = { healthy: "Healthy", unhealthy: "Unhealthy", overloaded: "Overloaded", standby: "Standby" } as const;

/** The highly available web application: change the traffic, fail an instance, and turn Auto Scaling on or off. */
export function HaArchitectureSim() {
  const [traffic, setTraffic] = useState<number>(TRAFFIC_RANGE.min);
  const [instanceFailed, setInstanceFailed] = useState(false);
  const [autoScaling, setAutoScaling] = useState(true);
  const result = evaluate({ traffic, instanceFailed, autoScaling });

  return (
    <div className="sim" role="group" aria-label="AWS highly available web application simulation">
      <div className="sim-diagram sim-ha">
        <div className="sim-node sim-source">
          <span className="sim-kicker">Users</span>
          <strong>{traffic} requests a second</strong>
        </div>
        <div className="sim-down" aria-hidden="true">
          ↓
        </div>
        <div className="sim-node">
          <strong>Route 53 and CloudFront</strong>
          <span>DNS and CDN</span>
        </div>
        <div className="sim-down" aria-hidden="true">
          ↓
        </div>
        <div className="sim-node sim-hub">
          <strong>Application Load Balancer</strong>
          <span>Health checks</span>
        </div>
        <div className="sim-down" aria-hidden="true">
          ↓
        </div>
        <ul className="sim-row" aria-label="Instances">
          {result.instances.map((i) => (
            <li key={i.id} className={`sim-node sim-server is-${i.state}`}>
              <strong>{i.name}</strong>
              <span>{i.zone}</span>
              <span>
                {STATE_WORDS[i.state]}
                {i.load > 0 ? ` · ${i.load} requests a second` : ""}
              </span>
            </li>
          ))}
        </ul>
        <div className="sim-down" aria-hidden="true">
          ↓
        </div>
        <ul className="sim-row" aria-label="Data tier">
          <li className="sim-node">
            <strong>ElastiCache</strong>
            <span>Shared cache and sessions</span>
          </li>
          <li className="sim-node">
            <strong>RDS primary</strong>
            <span>Reads and writes</span>
          </li>
          <li className="sim-node is-standby">
            <strong>RDS standby</strong>
            <span>Other zone, for failover</span>
          </li>
        </ul>
      </div>

      <div className="sim-controls">
        <div className="field sim-slider">
          <label htmlFor="ha-traffic">
            Traffic: <output htmlFor="ha-traffic">{traffic}</output> requests a second
          </label>
          <input id="ha-traffic" type="range" min={TRAFFIC_RANGE.min} max={TRAFFIC_RANGE.max} step={TRAFFIC_RANGE.step} value={traffic} onChange={(e) => setTraffic(Number(e.target.value))} />
        </div>
        <label className="choice">
          <input type="checkbox" checked={instanceFailed} onChange={(e) => setInstanceFailed(e.target.checked)} />
          <span>Instance in zone A has failed</span>
        </label>
        <label className="choice">
          <input type="checkbox" checked={autoScaling} onChange={(e) => setAutoScaling(e.target.checked)} />
          <span>Auto Scaling on</span>
        </label>
        <button
          type="button"
          className="btn"
          onClick={() => {
            setTraffic(TRAFFIC_RANGE.min);
            setInstanceFailed(false);
            setAutoScaling(true);
          }}
        >
          Reset
        </button>
      </div>

      <dl className="sim-facts">
        <div>
          <dt>Healthy instances</dt>
          <dd>{result.healthy}</dd>
        </div>
        <div>
          <dt>Average for each</dt>
          <dd>{result.average} requests a second</dd>
        </div>
        <div>
          <dt>One instance serves well</dt>
          <dd>up to {INSTANCE_CAPACITY}</dd>
        </div>
      </dl>
      <div className={`sim-result${result.overloaded ? " is-refused" : " is-ok"}`} role="status">
        <strong>{result.overloaded ? "Overloaded" : "Serving normally"}</strong>
        <span>{result.explanation}</span>
      </div>
    </div>
  );
}
