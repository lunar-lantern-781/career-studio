"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError, api, describeError, type JobInventory } from "@/lib/api";
import { useSession } from "./Session";
import { issueText, toIssues } from "@/lib/formErrors";

/** The boxes of the add-an-employer form, by the names the server uses. */
const SOURCE_LABELS = { name: "Employer name", ats: "Hiring system", boardId: "Board name" };

export const SYSTEM: Record<string, string> = { greenhouse: "Greenhouse", lever: "Lever", ashby: "Ashby", smartrecruiters: "SmartRecruiters", usajobs: "USAJobs", hackernews: "Hacker News" };
const number = (n: number) => n.toLocaleString("en-US");
const time = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "never");

/**
 * The owner's: which employers' own job boards Career Studio reads (ADR 0048), and reading them. A board is
 * read only once it is switched on, which is the owner's say that it is the employer's real board and may be
 * read. Reading goes on behind the page, which asks how it stands until it has finished.
 */
export function JobSources() {
  const owner = useSession()?.owner === true;
  const [data, setData] = useState<JobInventory | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const [form, setForm] = useState({ name: "", ats: "greenhouse", boardId: "" });
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const wasRunning = useRef(false);

  useEffect(() => {
    if (!owner) return;
    const controller = new AbortController();
    api
      .getJobInventory(controller.signal)
      .then((r) => setData(r.data))
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setProblem(describeError(e));
      });
    return () => controller.abort();
  }, [owner]);

  // While boards are being read or employers checked, ask how far it has got every two seconds.
  const running = data?.running === true;
  const discovering = data?.discovery?.running === true;
  const wasDiscovering = useRef(false);
  useEffect(() => {
    if (!discovering && wasDiscovering.current && data?.discovery)
      setSaid(`Finished checking. ${number(data.discovery.validated)} employers have a board; ${number(data.discovery.notFound)} were not found.`);
    wasDiscovering.current = discovering;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [discovering]);
  useEffect(() => {
    if (!running && !discovering) {
      if (wasRunning.current && data) setSaid(`Finished reading. ${number(data.activeJobs)} open jobs are kept.`);
      wasRunning.current = false;
      return;
    }
    if (running) wasRunning.current = true;
    const timer = window.setInterval(() => {
      api
        .getJobInventory()
        .then((r) => setData(r.data))
        .catch(() => undefined);
    }, 2000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, discovering]);

  if (!owner) return null;

  const act = async (what: () => Promise<{ data: JobInventory }>, done: string) => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      setData((await what()).data);
      setSaid(done);
    } catch (e) {
      setProblem(describeError(e));
    } finally {
      setBusy(false);
    }
  };

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setFormErrors([]);
    try {
      setData((await api.addEmployer({ name: form.name.trim(), ats: form.ats, boardId: form.boardId.trim() })).data);
      setSaid(`${form.name.trim()} was added, switched off.`);
      setForm({ name: "", ats: form.ats, boardId: "" });
    } catch (err) {
      setFormErrors(err instanceof ApiError && err.status === 422 ? toIssues(err.errors, SOURCE_LABELS).map(issueText) : [describeError(err)]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card job-sources" aria-labelledby="job-sources-heading">
      <h2 id="job-sources-heading">Job sources: employers’ own boards</h2>
      <p className="hint">
        Jobs read straight from the boards employers publish on Greenhouse, Lever, Ashby and SmartRecruiters, from USAJobs, and from Hacker News’ monthly “Who is hiring?” thread (board name <strong>whoishiring</strong>; its posts are free text). They cost nothing to read. A board is read only after
        you switch it on: check that it is the employer’s real board first. Only you see this.
      </p>
      {problem && (
        <div className="notice warning" role="alert">
          <div>
            <p>{problem}</p>
          </div>
        </div>
      )}
      {!data && !problem && <p className="muted is-loading">Loading…</p>}
      {data && (
        <>
          {!data.shown && (
            <div className="notice" role="note">
              <div>
                <strong>Not shown in Search jobs yet</strong>
                <p>You can add boards and read them now. Their jobs appear in Search jobs once the server setting JobInventory:Enabled is turned on.</p>
              </div>
            </div>
          )}
          <dl className="job-sources-figures">
            <div>
              <dt>Open jobs kept</dt>
              <dd>{number(data.activeJobs)}</dd>
            </div>
            <div>
              <dt>First seen in the past day</dt>
              <dd>{number(data.addedToday)}</dd>
            </div>
            <div>
              <dt>Boards switched on</dt>
              <dd>
                {number(data.enabledEmployers)} of {number(data.employers)}
              </dd>
            </div>
            <div>
              <dt>Read again</dt>
              <dd>{data.schedule ? `every ${data.syncHours ?? 6} hours` : "only when asked"}</dd>
            </div>
          </dl>

          {data.discovery && (
            <div className="job-sources-discovery" role="group" aria-labelledby="discovery-heading">
              <h3 id="discovery-heading">Find employers’ boards</h3>
              <p className="hint">
                Checks the next employers in Career Studio’s directory, across many industries, on each system. A board found is added switched
                off. Greenhouse and SmartRecruiters say whose a board is; Lever and Ashby do not, so those are marked for you to check.
              </p>
              <p>
                {number(data.discovery.validated)} found · {number(data.discovery.notFound)} not found · {number(data.discovery.pending)} still to check
                {data.discovery.nameMismatches > 0 && ` · ${number(data.discovery.nameMismatches)} named another employer and were left out`}
                {data.discovery.errors > 0 && ` · ${number(data.discovery.errors)} could not be checked`}
              </p>
              <div className="reply-actions">
                <button type="button" className="btn" disabled={busy || discovering || (data.discovery.candidates > 0 && data.discovery.pending + data.discovery.errors === 0)} aria-busy={discovering}
                  onClick={() => void act(() => api.discoverEmployers(), "Checking employers…")}>
                  {discovering ? `Checking… ${data.discovery.done} of ${data.discovery.total}` : "Find more employers"}
                </button>
              </div>
            </div>
          )}
          <div className="reply-actions">
            <button type="button" className="btn btn-primary" disabled={busy || running || data.enabledEmployers === 0} aria-busy={running} onClick={() => void act(() => api.readJobBoards(), "Reading the boards…")}>
              {running ? `Reading… ${data.done} of ${data.total}` : "Read the boards now"}
            </button>
            <button type="button" className="btn" disabled={busy || running} onClick={() => void act(() => api.seedJobInventory(), "The proposed boards were added, switched off.")}>
              Add the proposed boards
            </button>
            {data.employers > 0 && (
              <>
                <button type="button" className="btn" disabled={busy || running || data.enabledEmployers === data.employers}
                  onClick={() => void act(() => api.enableEmployer(null, true, true), "Every board whose employer is confirmed is switched on.")}>
                  Switch on the confirmed ones
                </button>
                <button type="button" className="btn" disabled={busy || running || data.enabledEmployers === data.employers} onClick={() => void act(() => api.enableEmployer(null, true), "Every board is switched on.")}>
                  Switch all on
                </button>
                <button type="button" className="btn" disabled={busy || running || data.enabledEmployers === 0} onClick={() => void act(() => api.enableEmployer(null, false), "Every board is switched off.")}>
                  Switch all off
                </button>
              </>
            )}
          </div>
          <p className="sr-only" role="status">
            {said}
          </p>
          {said && <p className="hint" aria-hidden="true">{said}</p>}

          {data.items.length > 0 && (
            <div className="table-scroll" tabIndex={0} role="group" aria-label="Employers’ boards, scrolls sideways on a narrow screen">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Employer</th>
                    <th scope="col">Industry</th>
                    <th scope="col">Board</th>
                    <th scope="col">Open jobs</th>
                    <th scope="col">Last read</th>
                    <th scope="col">Read it?</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((e) => (
                    <tr key={e.id}>
                      <th scope="row">
                        {e.name}
                        {e.origin === "discovery" && !e.nameConfirmed && <span className="badge job-sources-check">Check the name</span>}
                      </th>
                      <td>{e.industry ?? <span className="muted">Not known</span>}</td>
                      <td>
                        <a href={e.boardAddress} target="_blank" rel="noopener noreferrer nofollow">
                          {SYSTEM[e.ats] ?? e.ats}: {e.boardId}
                          <span className="sr-only"> (opens in a new tab)</span>
                        </a>
                      </td>
                      <td>{number(e.activeJobs)}</td>
                      <td>
                        {time(e.lastSuccessAt)}
                        {e.lastError && <span className="field-msg error"> {e.lastError}</span>}
                        {e.enabled && e.nextRunAt && <span className="hint job-sources-next"> Next: {time(e.nextRunAt)}</span>}
                      </td>
                      <td>
                        <label className="choice">
                          <input
                            type="checkbox"
                            checked={e.enabled}
                            disabled={busy || running}
                            onChange={(ev) => void act(() => api.enableEmployer(e.id, ev.target.checked), `${e.name} is switched ${ev.target.checked ? "on" : "off"}.`)}
                          />
                          <span>
                            On<span className="sr-only"> (read {e.name})</span>
                          </span>
                        </label>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <form className="job-sources-add" onSubmit={add} noValidate>
            <h3>Add an employer’s board</h3>
            <p className="hint">
              The board’s name is the last part of its address: boards.greenhouse.io/<strong>name</strong>, jobs.lever.co/<strong>name</strong>, jobs.ashbyhq.com/<strong>name</strong> or
              jobs.smartrecruiters.com/<strong>name</strong>. For USAJobs, <strong>all</strong> or an agency’s code (it needs USAJobs’ free key in the server’s settings). For Hacker News, <strong>whoishiring</strong>.
            </p>
            <div className="job-sources-fields">
              <div className="field">
                <label htmlFor="source-name">Employer</label>
                <input id="source-name" className="input" value={form.name} maxLength={120} autoComplete="off" onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="source-ats">Hiring system</label>
                <select id="source-ats" className="input" value={form.ats} onChange={(e) => setForm({ ...form, ats: e.target.value })}>
                  {data.systems.map((s) => (
                    <option key={s} value={s}>
                      {SYSTEM[s] ?? s}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="source-board">Board name</label>
                <input id="source-board" className="input" value={form.boardId} maxLength={63} autoComplete="off" spellCheck={false} onChange={(e) => setForm({ ...form, boardId: e.target.value })} />
              </div>
              <button type="submit" className="btn" disabled={busy}>
                Add
              </button>
            </div>
            {formErrors.length > 0 && (
              <div className="notice warning" role="alert">
                <div>
                  {formErrors.map((m) => (
                    <p key={m}>{m}</p>
                  ))}
                </div>
              </div>
            )}
          </form>
        </>
      )}
    </section>
  );
}
