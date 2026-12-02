"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ApiError, api, describeError } from "@/lib/api";
import { relativeDay } from "@/lib/format";
import { DEFAULT_FORMAT, downloadResume, formatName, originalFormatNote, type DownloadFormat } from "@/lib/download";
import { changeTypeLabel, droppedLabel, initialSelection, isAddition, keywordSummary, newPointCount, suggestedSkillIds, toggleSelection, type KeywordMatch, type Tailoring } from "@/lib/jobs";
import { DownloadControl, FormatChoice } from "./DownloadControl";

type LoadState = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready" };
type Problem = { message: string; needsBase: boolean };

/** The application's own count of how many of the job's keywords the resume covers, and what is left. */
function KeywordMatchBlock({ match, applied }: { match: KeywordMatch; applied: boolean }) {
  const s = keywordSummary(match, applied);
  if (match.terms.length === 0) return <p className="hint">{s.headline}</p>;
  return (
    <div className="keyword-match" role="group" aria-label="Keyword match">
      <p>
        <strong>{s.headline}</strong>
      </p>
      <div className="match-bar" aria-hidden="true">
        <span style={{ width: `${match.before}%` }} />
        <span className="gain" style={{ width: `${Math.max(match.after - match.before, 0)}%` }} />
      </div>
      <dl className="keyword-groups">
        {s.covered.length > 0 && (
          <div>
            <dt>Already in your resume</dt>
            <dd>{s.covered.join(", ")}</dd>
          </div>
        )}
        {s.added.length > 0 && (
          <div>
            <dt>{applied ? "Covered by the changes" : "Covered by these changes"}</dt>
            <dd>{s.added.join(", ")}</dd>
          </div>
        )}
        {s.declined.length > 0 && (
          <div>
            <dt>In your profile but left out</dt>
            <dd>{s.declined.join(", ")}</dd>
          </div>
        )}
        {s.notYours.length > 0 && (
          <div>
            <dt>Not in your resume or profile</dt>
            <dd>{s.notYours.join(", ")}</dd>
          </div>
        )}
      </dl>
      {s.notYours.length > 0 && (
        <p className="hint">
          These are not skills that can be added to a skills list (a degree, a certification, a kind of experience), so the app does
          not add them. If your resume should say one of them, add it to the resume yourself. Skills you have can also be added to{" "}
          <Link href="/profile">your profile</Link>.
        </p>
      )}
      {s.complete && <p className="hint">Every keyword found for this job is covered.</p>}
    </div>
  );
}

/** Tailoring for one position: propose changes to the base resume, choose which to use, create the tailored copy. */
export function TailoringPanel({
  positionId,
  announce,
  autoPropose = false,
  onAutoProposeStarted,
}: {
  positionId: string;
  announce: (message: string) => void;
  /** Propose straight away if nothing has been proposed yet (used when arriving from "Generate tailored resume"). */
  autoPropose?: boolean;
  onAutoProposeStarted?: () => void;
}) {
  const [load, setLoad] = useState<LoadState>({ kind: "loading" });
  const [reloadToken, setReloadToken] = useState(0);
  const [tailoring, setTailoring] = useState<Tailoring | null>(null);
  const [aiEnabled, setAiEnabled] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState<"propose" | "apply" | null>(null);
  const [format, setFormat] = useState<DownloadFormat>(DEFAULT_FORMAT);
  const [downloadProblem, setDownloadProblem] = useState<string | null>(null);
  const autoStarted = useRef(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusHeading = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoad({ kind: "loading" });
    api
      .getTailoring(positionId, controller.signal)
      .then((r) => {
        setTailoring(r.data.tailoring);
        setAiEnabled(r.data.aiEnabled);
        setSelected(r.data.tailoring ? initialSelection(r.data.tailoring) : []);
        setLoad({ kind: "ready" });
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setLoad({ kind: "error", message: describeError(e) });
      });
    return () => controller.abort();
  }, [positionId, reloadToken]);

  // After a proposal or a created resume, move focus to the section so the result is read next.
  useEffect(() => {
    if (focusHeading.current && tailoring) {
      focusHeading.current = false;
      headingRef.current?.focus();
    }
  }, [tailoring]);

  const fail = (e: unknown, what: string) => {
    const message = describeError(e);
    setProblem({ message, needsBase: e instanceof ApiError && e.code === "base_resume_missing" });
    announce(`${what} ${message}`);
  };

  /** `fresh` asks the AI agent again; without it, wording the agent already proposed for this resume and job is used again. */
  const propose = async (fresh = false) => {
    if (busy) return;
    setBusy("propose");
    setProblem(null);
    announce("Working out changes for this position…");
    try {
      const r = await api.proposeTailoring(positionId, fresh);
      focusHeading.current = true;
      setTailoring(r.data);
      setSelected(initialSelection(r.data));
      announce(`${r.data.changes.length} ${r.data.changes.length === 1 ? "change" : "changes"} proposed.`);
    } catch (e) {
      fail(e, "Changes could not be proposed.");
    } finally {
      setBusy(null);
    }
  };

  const apply = async () => {
    if (busy || !tailoring || selected.length === 0) return;
    setBusy("apply");
    setProblem(null);
    setDownloadProblem(null);
    try {
      const r = await api.applyTailoring(positionId, tailoring.id, selected);
      focusHeading.current = true;
      setTailoring(r.data);
      // The resume now exists whatever happens to the download, so a failed download is reported on its own.
      if (r.data.tailoredResume) {
        try {
          const name = await downloadResume(r.data.tailoredResume.id, format);
          announce(`Tailored resume created and downloaded as ${name}.`);
        } catch (e) {
          setDownloadProblem(describeError(e));
          announce(`Tailored resume created, but the ${formatName(format)} file could not be downloaded. ${describeError(e)}`);
        }
      } else {
        announce("Tailored resume created.");
      }
    } catch (e) {
      fail(e, "The tailored resume could not be created.");
    } finally {
      setBusy(null);
    }
  };

  // Arriving from "Generate tailored resume": propose once, and only if there is nothing proposed yet.
  useEffect(() => {
    if (!autoPropose || autoStarted.current || load.kind !== "ready") return;
    autoStarted.current = true;
    onAutoProposeStarted?.();
    if (!tailoring) void propose();
    // Deliberately not re-run when propose or tailoring change: this fires once, when loading finishes.
  }, [autoPropose, load.kind]);

  const proposed = tailoring?.status === "proposed" ? tailoring : null;
  const applied = tailoring?.status === "applied" ? tailoring : null;

  return (
    <section className="card" aria-labelledby="tailoring-heading">
      <h2 id="tailoring-heading" ref={headingRef} tabIndex={-1}>
        Tailored resume
      </h2>

      {load.kind === "loading" && <p className="hint">Loading…</p>}
      {load.kind === "error" && (
        <div className="notice error" role="alert">
          <div>
            <strong>Tailoring could not be loaded.</strong>
            <p>{load.message}</p>
          </div>
          <div className="actions">
            <button type="button" className="btn btn-sm" onClick={() => setReloadToken((n) => n + 1)}>
              Try again
            </button>
          </div>
        </div>
      )}

      {load.kind === "ready" && (
        <>
          {!tailoring && (
            <p className="muted">
              Propose changes to your base resume for this position. You choose which ones to use, and they go into a new copy:
              your base resume is never changed.{" "}
              {aiEnabled
                ? "The AI agent rewords bullet points and the summary and reorders skills. It is sent your base resume without your name or contact details, your skills, the job description and any client research."
                : "Without the AI agent only the order of your skills is changed, on this computer; nothing is reworded and nothing is sent anywhere."}
            </p>
          )}

          {tailoring && tailoring.warnings.length > 0 && (
            <div className="notice warning">
              <div>
                {tailoring.warnings.map((w) => (
                  <p key={w}>{w}</p>
                ))}
              </div>
            </div>
          )}

          {applied && (
            <div className="notice success">
              <div>
                <strong>
                  Tailored resume created
                  {applied.tailoredResume ? ": " : "."}
                  {applied.tailoredResume && <Link href={`/resumes/${applied.tailoredResume.id}/edit`}>{applied.tailoredResume.name}</Link>}
                </strong>
                <p>
                  {applied.tailoredResume
                    ? "It is a new resume in your library. Your base resume was not changed."
                    : "That resume has since been deleted. Your base resume was not changed."}
                </p>
                {applied.tailoredResume && originalFormatNote(applied.originalFormat) && <p>{originalFormatNote(applied.originalFormat)}</p>}
              </div>
            </div>
          )}

          {applied?.tailoredResume && downloadProblem && (
            <div className="notice error" role="alert">
              <div>
                <strong>The file could not be downloaded.</strong>
                <p>{downloadProblem} The resume was created; download it below.</p>
              </div>
            </div>
          )}
          {applied?.tailoredResume && <DownloadControl resumeId={applied.tailoredResume.id} announce={announce} />}

          {tailoring && (
            <p className="hint">
              {tailoring.method === "ai" ? `Proposed by the AI agent${tailoring.model ? ` (${tailoring.model})` : ""}` : "Basic tailoring (skill order only)"} ·{" "}
              {relativeDay(tailoring.createdAt)}.{" "}
              {proposed && tailoring.changes.length > 0 && "Each change shows the wording now and the proposed wording. Untick any you do not want."}
            </p>
          )}

          {tailoring && tailoring.droppedCount > 0 && <p className="hint">{droppedLabel(tailoring.droppedCount)}</p>}
          {tailoring && tailoring.status === "proposed" && suggestedSkillIds(tailoring).length > 0 && (
            <div className="notice" role="note">
              <div>
                <strong>
                  {suggestedSkillIds(tailoring).length} {suggestedSkillIds(tailoring).length === 1 ? "skill" : "skills"} the job asks for {suggestedSkillIds(tailoring).length === 1 ? "is" : "are"} not in your
                  resume or profile.
                </strong>
                <p>They are listed below, unticked. Tick the ones you really have and they are added to your skills, which raises the keyword match.</p>
              </div>
              <div className="actions">
                <button type="button" className="btn btn-sm" onClick={() => setSelected((s) => [...new Set([...s, ...suggestedSkillIds(tailoring)])])}>
                  Tick all suggested skills
                </button>
              </div>
            </div>
          )}
          {tailoring && tailoring.status === "proposed" && newPointCount(tailoring) > 0 && (
            <p className="notice" role="note">
              {newPointCount(tailoring)} new bullet {newPointCount(tailoring) === 1 ? "point is" : "points are"} suggested to fill the page with content for this job instead of wider spacing. They
              were written from the job description, not taken from your resume: untick any that are not true of your work.
            </p>
          )}

          {tailoring?.keywordMatch && <KeywordMatchBlock match={tailoring.keywordMatch} applied={tailoring.status === "applied"} />}

          {tailoring && tailoring.changes.length === 0 && (
            <p className="muted">No changes were proposed: nothing in your base resume needed changing for this position.</p>
          )}

          {tailoring && tailoring.changes.length > 0 && (
            <ul className="change-list" aria-label="Proposed changes">
              {tailoring.changes.map((c) => (
                <li key={c.id} className={`change${c.decision === "rejected" ? " rejected" : ""}`}>
                  <div className="change-head">
                    {proposed ? (
                      <label className="check">
                        <input
                          type="checkbox"
                          checked={selected.includes(c.id)}
                          onChange={(e) => setSelected((s) => toggleSelection(s, c.id, e.target.checked))}
                        />
                        <span>
                          <strong>{changeTypeLabel(c.type)}</strong> <span className="muted">· {c.where}</span>
                        </span>
                      </label>
                    ) : (
                      <span>
                        <strong>{changeTypeLabel(c.type)}</strong> <span className="muted">· {c.where}</span>
                      </span>
                    )}
                    {c.decision && <span className={`badge ${c.decision}`}>{c.decision === "accepted" ? "Used" : "Not used"}</span>}
                  </div>
                  <dl className="change-diff">
                    <div>
                      <dt>Now</dt>
                      <dd className="description-text">{isAddition(c.type) ? <span className="muted">Not in your resume</span> : c.before}</dd>
                    </div>
                    <div>
                      <dt>{c.type === "add_skill" || c.type === "suggest_skill" ? "Add to your skills" : c.type === "add_bullet" ? "Add to this position" : "Proposed"}</dt>
                      <dd className="description-text">{c.type === "remove_bullet" ? <span className="muted">Taken out</span> : c.after}</dd>
                    </div>
                  </dl>
                  {c.type === "add_bullet" && !c.decision && (
                    <p className="req-note">
                      <strong>Check this one.</strong> It was written from the job description, not taken from your resume. Keep it ticked only if it is true of your work in this role.
                    </p>
                  )}
                  {c.reason && <p className="req-note">Why: {c.reason}</p>}
                </li>
              ))}
            </ul>
          )}

          {problem && (
            <div className="notice error" role="alert">
              <div>
                <strong>That did not work.</strong>
                <p>{problem.message}</p>
              </div>
              {problem.needsBase && (
                <div className="actions">
                  <Link className="btn btn-sm" href="/profile">
                    Go to your profile
                  </Link>
                </div>
              )}
            </div>
          )}

          {proposed && proposed.changes.length > 0 && (
            <FormatChoice value={format} onChange={setFormat} disabled={busy !== null} legend="Download the tailored resume as" />
          )}

          <div className="change-actions">
            {proposed && proposed.changes.length > 0 && (
              <span className="save-status">
                {selected.length} of {proposed.changes.length} selected
              </span>
            )}
            <button type="button" className="btn" onClick={() => propose(tailoring !== null)} disabled={busy !== null} aria-busy={busy === "propose"}>
              {busy === "propose" ? "Working…" : tailoring ? "Propose again" : "Propose changes"}
            </button>
            {proposed && proposed.changes.length > 0 && (
              <button type="button" className="btn btn-primary" onClick={apply} disabled={busy !== null || selected.length === 0} aria-busy={busy === "apply"}>
                {busy === "apply" ? "Creating…" : `Create and download ${formatName(format)}`}
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
