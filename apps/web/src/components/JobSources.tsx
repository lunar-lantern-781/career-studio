"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError, api, describeError, type JobInventory } from "@/lib/api";
import { useSession } from "./Session";

const SYSTEM: Record<string, string> = { greenhouse: "Greenhouse", lever: "Lever", ashby: "Ashby" };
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

  // While boards are being read, ask how far it has got every two seconds.
  const running = data?.running === true;
  useEffect(() => {
    if (!running) {
      if (wasRunning.current && data) setSaid(`Finished reading. ${number(data.activeJobs)} open jobs are kept.`);
      wasRunning.current = false;
      return;
    }
    wasRunning.current = true;
    const timer = window.setInterval(() => {
      api
        .getJobInventory()
        .then((r) => setData(r.data))
        .catch(() => undefined);
    }, 2000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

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
      setFormErrors(err instanceof ApiError && err.status === 422 ? Object.values(err.errors).flat() : [describeError(err)]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card job-sources" aria-labelledby="job-sources-heading">
      <h2 id="job-sources-heading">Job sources: employers’ own boards</h2>
      <p className="hint">
        Jobs read straight from the boards employers publish on Greenhouse, Lever and Ashby. They cost nothing to read. A board is read only after you switch it on: check that it is
        the employer’s real board first. Only you see this.
      </p>
      {problem && (
        <div className="notice warning" role="alert">
          <div>
            <p>{problem}</p>
          </div>
        </div>
      )}
      {!data && !problem && <p className="muted">Loading…</p>}
      {data && (
        <>
          {!data.shown && (
            <div className="notice" role="note">
              <div>
                <strong>Not shown in Find jobs yet</strong>
                <p>You can add boards and read them now. Their jobs appear in Find jobs once the server setting JobInventory:Enabled is turned on.</p>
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
          </dl>
          <div className="reply-actions">
            <button type="button" className="btn btn-primary" disabled={busy || running || data.enabledEmployers === 0} aria-busy={running} onClick={() => void act(() => api.readJobBoards(), "Reading the boards…")}>
              {running ? `Reading… ${data.done} of ${data.total}` : "Read the boards now"}
            </button>
            <button type="button" className="btn" disabled={busy || running} onClick={() => void act(() => api.seedJobInventory(), "The proposed boards were added, switched off.")}>
              Add the proposed boards
            </button>
            {data.employers > 0 && (
              <>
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
                    <th scope="col">Board</th>
                    <th scope="col">Open jobs</th>
                    <th scope="col">Last read</th>
                    <th scope="col">Read it?</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((e) => (
                    <tr key={e.id}>
                      <th scope="row">{e.name}</th>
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
            <p className="hint">The board’s name is the last part of its address: boards.greenhouse.io/<strong>name</strong>, jobs.lever.co/<strong>name</strong> or jobs.ashbyhq.com/<strong>name</strong>.</p>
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
