"use client";

import { useEffect, useState } from "react";
import { api, describeError, type AcquisitionMetrics } from "@/lib/api";
import { SYSTEM } from "./JobSources";
import { useSession } from "./Session";

const number = (n: number) => n.toLocaleString("en-US");
const percent = (n: number) => `${(n * 100).toLocaleString("en-US", { maximumFractionDigits: 1 })}%`;
const dollars = (n: number, digits = 2) => `$${n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: Math.max(digits, 6) })}`;
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "never");

/**
 * The Acquisition Control Center (ADR 0050), the owner's: how many real jobs Career Studio holds, how fresh and
 * how duplicated they are, each source's health, discovery's progress, and what it cost this month. Every number
 * comes from the server's own records; a price that was never entered is said to be unknown, not guessed.
 */
export function AcquisitionCenter() {
  const owner = useSession()?.owner === true;
  const [data, setData] = useState<AcquisitionMetrics | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!owner) return;
    const controller = new AbortController();
    setProblem(null);
    api
      .getAcquisitionMetrics(controller.signal)
      .then((r) => setData(r.data))
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setProblem(describeError(e));
      });
    return () => controller.abort();
  }, [owner, reload]);

  if (!owner) return null;

  return (
    <section className="card acq" aria-labelledby="acq-heading">
      <div className="acq-head">
        <div>
          <h2 id="acq-heading">Acquisition</h2>
          <p className="hint">Counted from what Career Studio keeps{data ? `, at ${when(data.at)}` : ""}. Only you see this.</p>
        </div>
        <button type="button" className="btn btn-sm" onClick={() => setReload((n) => n + 1)}>
          Count again
        </button>
      </div>
      {problem && (
        <div className="notice warning" role="alert">
          <div>
            <p>{problem}</p>
          </div>
        </div>
      )}
      {!data && !problem && <p className="muted">Counting…</p>}
      {data && <Figures data={data} />}
    </section>
  );
}

function Figures({ data }: { data: AcquisitionMetrics }) {
  const stage = data.discoveryStages.find((s) => data.discovery.validated < s) ?? data.discoveryStages.at(-1) ?? 100;
  const cost = data.cost;
  return (
    <>
      <dl className="acq-figures" aria-label="Jobs">
        <div>
          <dt>Unique open jobs</dt>
          <dd>{number(data.uniqueActiveJobs)}
            <span className="acq-sub">of {number(data.activeJobs)} listings · {percent(data.duplicateRate)} duplicates</span>
          </dd>
        </div>
        <div>
          <dt>Unique in {data.country} or unknown place</dt>
          <dd>{number(data.uniqueRelevantJobs)}
            <span className="acq-sub">{number(data.relevantActiveJobs)} listings</span>
          </dd>
        </div>
        <div>
          <dt>New</dt>
          <dd>{number(data.new24h)}
            <span className="acq-sub">past day · {number(data.new7d)} past week</span>
          </dd>
        </div>
        <div>
          <dt>Closed</dt>
          <dd>{number(data.closed24h)}
            <span className="acq-sub">past day · {number(data.closed7d)} past week</span>
          </dd>
        </div>
        <div>
          <dt>Unverified</dt>
          <dd>{number(data.unverifiedJobs)}
            <span className="acq-sub">their board keeps failing; not closed</span>
          </dd>
        </div>
        <div>
          <dt>Employers read</dt>
          <dd>{number(data.employersEnabled)}
            <span className="acq-sub">of {number(data.employers)} · {number(data.employersFailing)} failing · {data.schedule ? `read every ${data.syncHours} hours` : "schedule off"}</span>
          </dd>
        </div>
      </dl>

      <div className="acq-grid">
        <section className="acq-part acq-wide" aria-labelledby="acq-sources">
          <h3 id="acq-sources">Sources</h3>
          <div className="table-scroll" tabIndex={0} role="group" aria-label="Sources, scrolls sideways on a narrow screen">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">System</th>
                  <th scope="col">Boards on</th>
                  <th scope="col">Failing</th>
                  <th scope="col">Open jobs</th>
                  <th scope="col">Unique</th>
                  <th scope="col">Last success</th>
                  <th scope="col">Past day: readings</th>
                  <th scope="col">Requests</th>
                  <th scope="col">Retries</th>
                  <th scope="col">Cut short</th>
                </tr>
              </thead>
              <tbody>
                {data.sources.map((s) => (
                  <tr key={s.system}>
                    <th scope="row">{SYSTEM[s.system] ?? s.system}</th>
                    <td>
                      {number(s.enabled)} of {number(s.employers)}
                    </td>
                    <td>{number(s.failing)}</td>
                    <td>{number(s.activeJobs)}</td>
                    <td>{number(s.uniqueActiveJobs)}</td>
                    <td>{when(s.lastSuccessAt)}</td>
                    <td>
                      {number(s.readings24h)}
                      {s.failed24h > 0 && <span className="field-msg error"> {number(s.failed24h)} failed</span>}
                    </td>
                    <td>{number(s.requests24h)}</td>
                    <td>{number(s.retries24h)}</td>
                    <td>{number(s.incomplete24h)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="acq-part" aria-labelledby="acq-cost">
          <h3 id="acq-cost">Cost in {cost.month}</h3>
          <dl className="acq-list">
            <div>
              <dt>Budget</dt>
              <dd>{dollars(cost.budgetUsd, 0)} a month</dd>
            </div>
            <div>
              <dt>Employers’ boards</dt>
              <dd>$0 · {number(cost.boardRequests)} requests</dd>
            </div>
            <div>
              <dt>Paid listings service</dt>
              <dd>
                {number(cost.paidRequests)} of {number(cost.paidAllowance)} requests
              </dd>
            </div>
            <div>
              <dt>Spent</dt>
              <dd>{cost.spentUsd === null ? "Not known: enter the plan’s price in the server’s settings" : dollars(cost.spentUsd)}</dd>
            </div>
            <div>
              <dt>Per unique relevant job</dt>
              <dd>{cost.perUniqueRelevantJobUsd === null ? (cost.spentUsd === null ? "Not known" : "No jobs yet") : dollars(cost.perUniqueRelevantJobUsd, 4)}</dd>
            </div>
          </dl>
        </section>

        <section className="acq-part" aria-labelledby="acq-fresh">
          <h3 id="acq-fresh">Freshness and detail</h3>
          <dl className="acq-list">
            <div>
              <dt>Posted in the past week</dt>
              <dd>{number(data.postedLast7d)}</dd>
            </div>
            <div>
              <dt>Posted in the past 30 days</dt>
              <dd>{number(data.postedLast30d)}</dd>
            </div>
            <div>
              <dt>Posted over 90 days ago</dt>
              <dd>{number(data.postedOver90d)}</dd>
            </div>
            <div>
              <dt>With pay as numbers</dt>
              <dd>{number(data.withSalary)}</dd>
            </div>
            <div>
              <dt>Saying remote, hybrid or on site</dt>
              <dd>{number(data.withWorkplace)}</dd>
            </div>
            <div>
              <dt>Last successful reading</dt>
              <dd>{when(data.lastSuccessAt)}</dd>
            </div>
          </dl>
        </section>

        <section className="acq-part" aria-labelledby="acq-discovery">
          <h3 id="acq-discovery">Employer discovery</h3>
          <p>
            <strong>{number(data.discovery.validated)}</strong> employers with a board found, toward {number(stage)}.
          </p>
          <progress className="acq-progress" max={stage} value={Math.min(stage, data.discovery.validated)} aria-label={`Employers found, toward ${stage}`} />
          <dl className="acq-list">
            <div>
              <dt>Checked, not found</dt>
              <dd>{number(data.discovery.notFound)}</dd>
            </div>
            <div>
              <dt>Still to check</dt>
              <dd>{number(data.discovery.pending)}</dd>
            </div>
            <div>
              <dt>Named another employer</dt>
              <dd>{number(data.discovery.nameMismatches)}</dd>
            </div>
            <div>
              <dt>Name to check by you</dt>
              <dd>{number(data.employersNameUnconfirmed)}</dd>
            </div>
          </dl>
        </section>

        <section className="acq-part" aria-labelledby="acq-industries">
          <h3 id="acq-industries">Open jobs by industry</h3>
          {data.industries.length === 0 ? (
            <p className="muted">None yet.</p>
          ) : (
            <ul className="acq-bars">
              {data.industries.map((i) => (
                <li key={i.name}>
                  <span>{i.name}</span>
                  <span className="acq-bar" aria-hidden="true">
                    <span style={{ width: `${Math.max(2, Math.round((i.count / Math.max(1, data.industries[0]!.count)) * 100))}%` }} />
                  </span>
                  <span>{number(i.count)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="acq-part" aria-labelledby="acq-recruiters">
          <h3 id="acq-recruiters">Recruiters</h3>
          <dl className="acq-list">
            <div>
              <dt>Contacts named on postings</dt>
              <dd>{number(data.recruiterContacts ?? 0)}</dd>
            </div>
            <div>
              <dt>Open jobs naming one</dt>
              <dd>{number(data.jobsWithContacts ?? 0)}</dd>
            </div>
            <div>
              <dt>AI-written messages this month</dt>
              <dd>{number(data.outreachAiMessages ?? 0)}</dd>
            </div>
            <div>
              <dt>People writing messages</dt>
              <dd>{number(data.outreachUsers ?? 0)}</dd>
            </div>
          </dl>
          <p className="hint">Finding recruiters costs nothing; each AI-written message costs less than a quarter of a cent. The budget is $1.50 per person a month.</p>
        </section>

        <section className="acq-part" aria-labelledby="acq-errors">
          <h3 id="acq-errors">Recent errors</h3>
          {data.recentErrors.length === 0 ? (
            <p className="muted">None.</p>
          ) : (
            <ul className="acq-errors">
              {data.recentErrors.map((e) => (
                <li key={`${e.employer}-${e.at}`}>
                  <strong>{e.employer}</strong> <span className="muted">({SYSTEM[e.system] ?? e.system}, {when(e.at)})</span>
                  <p>{e.error}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
