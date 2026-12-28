"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ApiError, api, describeError } from "@/lib/api";
import { relativeDay } from "@/lib/format";
import { originalFormatNote } from "@/lib/download";
import {
  droppedLabel,
  followNewPoints,
  initialSelection,
  keywordSummary,
  type KeywordMatch,
  type Tailoring,
  claimsUnstatedSkill,
  listOf,
  initialAnswered,
  unanswered,
} from "@/lib/jobs";
import { editsToSend } from "@/lib/pointEdit";
import { invalidateNeeds } from "@/lib/needs";
import { TailoredPreview } from "./TailoredPreview";
import { ConfirmDialog } from "./Dialog";
import { TailoringReview } from "./TailoringReview";
import { Says } from "./Says";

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
      <details className="keyword-details">
        <summary>Which keywords</summary>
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
          <Link href="/me/profile">your profile</Link>.
        </p>
      )}
      </details>
      {s.complete && <p className="hint">Every keyword found for this job is covered.</p>}
    </div>
  );
}

/** The set in use with the person's ticks applied: only what they ticked or unticked changes. */
const applyTicks = (accepted: readonly string[], ticks: Record<string, boolean>) => [...new Set([...accepted, ...Object.keys(ticks).filter((id) => ticks[id])])].filter((id) => ticks[id] !== false);

/** The set with the points a save flipped flipped back. */
const flipBack = (accepted: readonly string[], flipped: readonly string[]) => [...accepted.filter((id) => !flipped.includes(id)), ...flipped.filter((id) => !accepted.includes(id))];

const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));

/** A point in words, for "Kept as you edited it: ...": the new text, or what was taken out, with where it is. */
function describePoint(t: Tailoring, id: string): string {
  const c = t.changes.find((x) => x.id === id);
  if (!c) return "a point";
  const text = c.type === "remove_bullet" ? c.before : c.after;
  return `“${text.length > 80 ? `${text.slice(0, 77)}…` : text}”${c.where ? ` (${c.where})` : ""}`;
}

/** Tailoring for one position: propose changes to the base resume, choose which to use, create the tailored copy. */
export function TailoringPanel({
  positionId,
  announce,
  autoPropose = false,
  onAutoProposeStarted,
  onLoaded,
  onTailoring,
  adjustSignal = 0,
  proposeSignal = 0,
  onFilled,
  confirmRecent = false,
}: {
  /** The person said on the job form that the job's skills were used in their most recent position: those points start ticked. */
  confirmRecent?: boolean;
  positionId: string;
  announce: (message: string) => void;
  /** Propose straight away if nothing has been proposed yet (used when arriving from "Generate tailored resume"). */
  autoPropose?: boolean;
  onAutoProposeStarted?: () => void;
  /** Told once what was found when the section first loaded: whether changes have been proposed for this position. */
  onLoaded?: (hasTailoring: boolean) => void;
  /** Told the tailoring whenever it is loaded, proposed or applied (the job page's Resume block shows "N of M changes used" from it). */
  onTailoring?: (tailoring: Tailoring | null) => void;
  /** Raised by one each time the page asks to adjust (the Resume block's "Adjust"): opens the list of used points for changing. */
  adjustSignal?: number;
  /** Raised by one each time the page's "Tailor my resume" is pressed: proposes the changes now, unless some are already waiting or made. */
  proposeSignal?: number;
  /** Told when the panel shows a filled button of its own (Create and preview, or Save while adjusting): the page's next step is then drawn plain. */
  onFilled?: (filled: boolean) => void;
}) {
  const [load, setLoad] = useState<LoadState>({ kind: "loading" });
  const [reloadToken, setReloadToken] = useState(0);
  const [tailoring, setTailoring] = useState<Tailoring | null>(null);
  const [aiEnabled, setAiEnabled] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  // The person's own wording for some changes (id to text), kept here until Create; and a reason the server gave for one of them.
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [editErrors, setEditErrors] = useState<Record<string, string>>({});
  // The new points the person has said yes or no to. The resume is not made until all of them are here.
  const [answered, setAnswered] = useState<string[]>([]);
  const [busy, setBusy] = useState<"propose" | "apply" | null>(null);
  const autoStarted = useRef(false);
  // Adjust (Sprint 03, story 4): after the resume is made, points can be taken out or put back, with no AI.
  const [adjusting, setAdjusting] = useState(false);
  /** The ticks the person made in the list (id to on or off). Everything else is as the server last said. */
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [adjustBusy, setAdjustBusy] = useState(false);
  const [adjustResult, setAdjustResult] = useState<{ used: number; total: number; kept: { id: string; reason: string }[]; reconciled: string[]; changed: number } | null>(null);
  /** The points the last save flipped (from the server's `changed`): Undo flips back exactly these and nothing else. */
  const [undoFlip, setUndoFlip] = useState<string[] | null>(null);
  const [confirmUndo, setConfirmUndo] = useState(false);
  const [previewKey, setPreviewKey] = useState(0);
  const [problem, setProblem] = useState<Problem | null>(null);
  // Room-making removals the person has ticked or unticked themselves: these no longer follow the new points.
  const byHand = useRef(new Set<string>());
  const onLoadedRef = useRef(onLoaded);
  onLoadedRef.current = onLoaded;
  const onTailoringRef = useRef(onTailoring);
  onTailoringRef.current = onTailoring;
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
        setSelected(r.data.tailoring ? initialSelection(r.data.tailoring, confirmRecent) : []);
        setAnswered(r.data.tailoring ? initialAnswered(r.data.tailoring, confirmRecent) : []);
        setLoad({ kind: "ready" });
        onLoadedRef.current?.(r.data.tailoring !== null);
        onTailoringRef.current?.(r.data.tailoring);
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
      // A created resume: the section is brought to the top of the screen, so its Download is in view (on a phone the job's next step and tabs are above it).
      if (tailoring.status === "applied" && tailoring.tailoredResume) headingRef.current?.scrollIntoView({ block: "start" });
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
      onTailoringRef.current?.(r.data);
      setEdits({});
      setEditErrors({});
      byHand.current = new Set();
      setSelected(initialSelection(r.data, confirmRecent));
      setAnswered(initialAnswered(r.data, confirmRecent));
      const waiting = unanswered(r.data, initialAnswered(r.data, confirmRecent)).length;
      announce(`${r.data.changes.length} ${r.data.changes.length === 1 ? "change" : "changes"} proposed.${waiting > 0 ? ` ${waiting} ${waiting === 1 ? "needs" : "need"} your answer.` : ""}`);
    } catch (e) {
      fail(e, "Changes could not be proposed.");
    } finally {
      setBusy(null);
    }
  };

  const apply = async () => {
    if (busy || !tailoring || selected.length === 0 || unanswered(tailoring, answered).length > 0) return;
    setBusy("apply");
    setProblem(null);
    setEditErrors({});
    const sending = editsToSend(tailoring.changes, edits, selected);
    try {
      const r = await api.applyTailoring(positionId, tailoring.id, selected, sending);
      focusHeading.current = true;
      setTailoring(r.data);
      onTailoringRef.current?.(r.data);
      // Nothing is downloaded yet: the resume is shown first, to be checked and changed (ADR 0046).
      setEdits({});
      invalidateNeeds(); // a saved job with a tailored resume no longer needs one
      announce(r.data.tailoredResume ? "Tailored resume created. Check the preview, change anything you want, then download it." : "Tailored resume created.");
    } catch (e) {
      // A refused wording (empty, too long, not allowed for this change) is said on the row it is about, and the proposal stays as it was.
      if (e instanceof ApiError && e.status === 422) {
        // One message for each change that was refused (`edits.<changeId>`), each on its own row.
        const rows = Object.entries(e.errors).flatMap(([key, messages]) => (key.startsWith("edits.") && messages[0] ? [[key.slice(6), messages[0]] as const] : []));
        const general = e.errors["edits"]?.[0];
        if (rows.length > 0) setEditErrors(Object.fromEntries(rows));
        else if (general && sending) setEditErrors(Object.fromEntries(Object.keys(sending).map((id) => [id, general])));
      }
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

  const acceptedIds = (t: Tailoring) => t.changes.filter((c) => c.decision === "accepted").map((c) => c.id);

  /** The points in use if the person's ticks are applied to what the server last said. */
  const adjustSel = tailoring ? applyTicks(acceptedIds(tailoring), touched) : [];

  /** What the server holds now (the list is never built from an older copy). */
  const latest = async (): Promise<Tailoring | null> => {
    try {
      const t = (await api.getTailoring(positionId)).data.tailoring;
      if (t) {
        setTailoring(t);
        onTailoringRef.current?.(t);
      }
      return t;
    } catch {
      return tailoring;
    }
  };

  const startAdjust = async () => {
    if (!tailoring || tailoring.status !== "applied" || !tailoring.tailoredResume) return;
    setProblem(null);
    setAdjustResult(null);
    const fresh = await latest();
    if (!fresh || fresh.status !== "applied" || !fresh.tailoredResume) return;
    setTouched({});
    setAdjusting(true);
    focusHeading.current = true;
    headingRef.current?.focus();
  };
  const onFilledRef = useRef(onFilled);
  onFilledRef.current = onFilled;
  const filledNow = adjusting || (tailoring?.status === "proposed" && tailoring.changes.length > 0);
  useEffect(() => {
    onFilledRef.current?.(filledNow);
  }, [filledNow]);
  const proposeSeen = useRef(0);
  useEffect(() => {
    if (proposeSignal === proposeSeen.current || load.kind !== "ready") return;
    proposeSeen.current = proposeSignal;
    if (!tailoring) void propose();
    // Fires when the page asks, once the tailoring is loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proposeSignal, load.kind]);
  const adjustSeen = useRef(0);
  useEffect(() => {
    if (adjustSignal === adjustSeen.current || load.kind !== "ready" || !tailoring) return;
    adjustSeen.current = adjustSignal;
    void startAdjust();
    // Fires when the page asks, once the tailoring is loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adjustSignal, load.kind, tailoring]);

  /** Saves which points are in use (the server's own list with the person's ticks applied). `undo` flips back what the last save flipped. */
  const saveAdjust = async (undo = false) => {
    if (adjustBusy || !tailoring) return;
    setAdjustBusy(true);
    setProblem(null);
    announce(undo ? "Putting the resume back…" : "Saving the changes used…");
    try {
      const now = (await latest()) ?? tailoring;
      const ids = undo ? flipBack(acceptedIds(now), undoFlip ?? []) : applyTicks(acceptedIds(now), touched);
      // Only a point the person ticked again, that the server shows as not used, may be put back; Undo never puts one back.
      const readd = undo ? [] : Object.keys(touched).filter((id) => touched[id] && !acceptedIds(now).includes(id));
      const r = await api.adjustTailoring(positionId, now.id, ids, readd);
      const t = r.data.tailoring;
      setTailoring(t);
      onTailoringRef.current?.(t);
      setPreviewKey((n) => n + 1);
      setAdjusting(false);
      setConfirmUndo(false);
      setTouched({});
      setUndoFlip(undo ? null : r.data.changed.length > 0 ? r.data.changed : undoFlip);
      const used = acceptedIds(t).length;
      setAdjustResult({ used, total: t.changes.length, kept: r.data.kept, reconciled: r.data.reconciled, changed: r.data.changed.length });
      announce(`${undo ? "The resume is back as it was. " : ""}${used} of ${t.changes.length} changes used.`);
    } catch (e) {
      setConfirmUndo(false);
      fail(e, "The changes could not be saved.");
    } finally {
      setAdjustBusy(false);
    }
  };

  const toggle = (ids: string[], on: boolean) => {
    if (!tailoring) return;
    for (const id of ids) if (tailoring.changes.some((c) => c.id === id && c.type === "remove_bullet" && c.forNewPoints)) byHand.current.add(id);
    // Ticking or unticking a new point, either way, is its answer.
    const points = ids.filter((id) => tailoring.changes.some((c) => c.id === id && c.type === "add_bullet"));
    if (points.length > 0) setAnswered((current) => [...new Set([...current, ...points])]);
    setSelected((current) => {
      const next = on ? [...new Set([...current, ...ids])] : current.filter((id) => !ids.includes(id));
      return followNewPoints(tailoring, next, byHand.current);
    });
  };

  const proposed = tailoring?.status === "proposed" ? tailoring : null;
  const waiting = proposed ? unanswered(proposed, answered) : [];
  const applied = tailoring?.status === "applied" ? tailoring : null;
  // Points for the most recent position that name a skill it does not state, and were not used: say so, since
  // a resume made in one go leaves them out and they are how the job's skills reach that position.
  const leftOut = applied ? applied.changes.filter((c) => claimsUnstatedSkill(c) && c.decision !== "accepted") : [];
  const leftOutSkills = [...new Set(leftOut.flatMap((c) => c.unstated ?? []))];

  return (
    <section className="card" aria-labelledby="tailoring-heading">
      <h2 id="tailoring-heading" ref={headingRef} tabIndex={-1}>
        Tailored resume
      </h2>

      {load.kind === "loading" && <p className="hint is-loading">Loading…</p>}
      {load.kind === "error" && (
        <div className="notice error" role="alert">
          <div>
            <strong>Tailoring could not be loaded.</strong>
            <p>
              <Says text={load.message} />
            </p>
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
                ? "The AI agent rewords bullet points and the summary and reorders skills. It is sent your base resume without your name or contact details, your skills, the job description and any company research."
                : "Without the AI agent only the order of your skills is changed, on this computer; nothing is reworded and nothing is sent anywhere."}
            </p>
          )}

          {tailoring && tailoring.warnings.length > 0 && (
            <div className="notice warning">
              <div>
                {tailoring.warnings.map((w) => (
                  <p key={w}>
                    <Says text={w} />
                  </p>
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
                  {applied.tailoredResume && <Link href={`/me/resumes/${applied.tailoredResume.id}/edit`}>{applied.tailoredResume.name}</Link>}
                </strong>
                <p>
                  {applied.tailoredResume
                    ? "It is a new resume in your library. Your base resume was not changed."
                    : "That resume has since been deleted. Your base resume was not changed."}
                </p>
                {applied.tailoredResume && originalFormatNote(applied.originalFormat) && <p>{originalFormatNote(applied.originalFormat)}</p>}
                {applied.tailoredResume && applied.changes.length > 0 && (
                  <p data-testid="resume-changes">
                    {applied.changes.filter((c) => c.decision === "accepted").length} of {applied.changes.length} {applied.changes.length === 1 ? "change" : "changes"} used
                  </p>
                )}
              </div>
            </div>
          )}

          {leftOut.length > 0 && (
            <div className="notice warning" role="status">
              <div>
                <strong>
                  {leftOut.length === 1 ? "One suggested point was" : `${leftOut.length} suggested points were`} left out of your most recent positions
                </strong>
                <p>
                  {leftOut.length === 1 ? "It says" : "They say"} you used {listOf(leftOutSkills)} there, which your resume does not say, so{" "}
                  {leftOut.length === 1 ? "it was" : "they were"} not added without your say. If that is true of your work, choose Propose again, tick{" "}
                  {leftOut.length === 1 ? "it" : "them"} under “Needs your confirmation”, and create the resume again.
                </p>
              </div>
            </div>
          )}

          {applied?.tailoredResume && <TailoredPreview key={`${applied.tailoredResume.id}:${previewKey}`} resumeId={applied.tailoredResume.id} announce={announce} />}

          {tailoring && (
            <p className="hint">
              {tailoring.method === "ai" ? `Proposed by the AI agent${tailoring.model ? ` (${tailoring.model})` : ""}` : "Basic tailoring (skill order only)"} ·{" "}
              {relativeDay(tailoring.createdAt)}.{" "}
              {proposed && tailoring.changes.length > 0 && "Tick what to use and answer each new point. Nothing changes until you create it."}
            </p>
          )}

          {tailoring && tailoring.droppedCount > 0 && <p className="hint">{droppedLabel(tailoring.droppedCount)}</p>}
          {tailoring?.keywordMatch && <KeywordMatchBlock match={tailoring.keywordMatch} applied={tailoring.status === "applied"} />}

          {tailoring && tailoring.changes.length === 0 && (
            <p className="muted">No changes were proposed: nothing in your base resume needed changing for this position.</p>
          )}

          {adjustResult && !adjusting && applied && (
            <div className="notice success" role="status" data-testid="adjust-result">
              <div>
                <strong>
                  {adjustResult.changed === 0 && adjustResult.kept.length === 0 ? "Nothing needed changing." : "Saved."} {adjustResult.used} of {adjustResult.total} {adjustResult.total === 1 ? "change" : "changes"} used.
                </strong>
                {adjustResult.kept.some((k) => k.reason !== "taken_out_by_you") && (
                  <p data-testid="adjust-kept">
                    Kept as you edited it: {adjustResult.kept.filter((k) => k.reason !== "taken_out_by_you").map((k) => describePoint(applied, k.id) + (k.reason === "not_found" ? " (no longer in the resume)" : "")).join("; ")}. Change it in the editor if you want it different.
                  </p>
                )}
                {adjustResult.kept.some((k) => k.reason === "taken_out_by_you") && (
                  <p data-testid="adjust-taken-out">
                    Left out, because you took {adjustResult.kept.filter((k) => k.reason === "taken_out_by_you").length === 1 ? "it" : "them"} out of the resume yourself:{" "}
                    {adjustResult.kept.filter((k) => k.reason === "taken_out_by_you").map((k) => describePoint(applied, k.id)).join("; ")}. Tick {adjustResult.kept.filter((k) => k.reason === "taken_out_by_you").length === 1 ? "it" : "them"} again to put {adjustResult.kept.filter((k) => k.reason === "taken_out_by_you").length === 1 ? "it" : "them"} back.
                  </p>
                )}
                {adjustResult.reconciled.length > 0 && (
                  <p data-testid="adjust-reconciled">
                    Marked not used, because you took {adjustResult.reconciled.length === 1 ? "it" : "them"} out of the resume yourself: {adjustResult.reconciled.map((id) => describePoint(applied, id)).join("; ")}.
                  </p>
                )}
                {undoFlip && (
                  <p>
                    <button type="button" className="btn btn-sm" onClick={() => setConfirmUndo(true)} disabled={adjustBusy} data-testid="adjust-undo">
                      Undo this change
                    </button>
                  </p>
                )}
              </div>
            </div>
          )}

          {tailoring && tailoring.changes.length > 0 && adjusting && (
            <TailoringReview
              tailoring={tailoring}
              selected={adjustSel}
              answered={tailoring.changes.filter((c) => c.type === "add_bullet").map((c) => c.id)}
              adjusting
              onToggle={(ids, on) => setTouched((cur) => ({ ...cur, ...Object.fromEntries(ids.map((id) => [id, on])) }))}
            />
          )}
          {tailoring && tailoring.changes.length > 0 && !adjusting && <TailoringReview
              tailoring={tailoring}
              selected={selected}
              answered={answered}
              onToggle={proposed ? toggle : undefined}
              edits={edits}
              announce={announce}
              editErrors={editErrors}
              onEdit={proposed ? (id, text) => {
                setEditErrors({});
                setEdits((cur) => {
                  const next = { ...cur };
                  if (text === null) delete next[id];
                  else next[id] = text;
                  return next;
                });
              } : undefined}
            />}

          {problem && (
            <div className="notice error" role="alert">
              <div>
                <strong>That did not work.</strong>
                <p>
                  <Says text={problem.message} />
                </p>
              </div>
              {problem.needsBase && (
                <div className="actions">
                  <Link className="btn btn-sm" href="/me/profile">
                    Go to your profile
                  </Link>
                </div>
              )}
            </div>
          )}

          {/* Stays in view while the list is scrolled, so the count and the button are always at hand. */}
          <div className={`apply-bar${proposed && proposed.changes.length > 0 ? " sticky" : ""}`}>
            {proposed && proposed.changes.length > 0 && (
              <>
                <span className="save-status" role="status">
                  {selected.length} of {proposed.changes.length} selected
                </span>
                {waiting.length > 0 && (
                  <a className="apply-waiting" id="apply-waiting-why" href="#rv-confirm">
                    {waiting.length} new {waiting.length === 1 ? "point needs" : "points need"} your answer before the resume can be made
                  </a>
                )}
              </>
            )}
            {adjusting && tailoring && (
              <span className="save-status" role="status">
                {adjustSel.length} of {tailoring.changes.length} used
              </span>
            )}
            <span className="apply-buttons">
              {adjusting ? (
                <>
                  <button type="button" className="btn" onClick={() => setAdjusting(false)} disabled={adjustBusy} data-testid="adjust-cancel">
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => void saveAdjust()}
                    disabled={adjustBusy || !tailoring || sameSet(adjustSel, acceptedIds(tailoring))}
                    aria-busy={adjustBusy}
                    data-testid="adjust-save"
                  >
                    {adjustBusy ? "Saving…" : "Save"}
                  </button>
                </>
              ) : (
                <>
                  {applied?.tailoredResume && applied.changes.length > 0 && (
                    <button type="button" className="btn" onClick={() => void startAdjust()} data-testid="adjust-open">
                      Adjust changes
                    </button>
                  )}
                  <button type="button" className="btn" onClick={() => propose(tailoring !== null)} disabled={busy !== null} aria-busy={busy === "propose"}>
                    {busy === "propose" ? "Working…" : tailoring ? "Propose again" : "Propose changes"}
                  </button>
              {proposed && proposed.changes.length > 0 && (
                <button type="button" className="btn btn-primary" onClick={apply} disabled={busy !== null || selected.length === 0 || waiting.length > 0} aria-busy={busy === "apply"} aria-describedby={waiting.length > 0 ? "apply-waiting-why" : undefined}>
                  {busy === "apply" ? "Creating…" : "Create and preview"}
                </button>
              )}
                </>
              )}
            </span>
          </div>
          <ConfirmDialog
            open={confirmUndo}
            title="Put the resume back?"
            message="The points you just changed go back to how they were, and the resume is saved as it was before. Anything you wrote yourself stays."
            confirmLabel="Undo the change"
            busy={adjustBusy}
            onConfirm={() => undoFlip && void saveAdjust(true)}
            onClose={() => setConfirmUndo(false)}
          />
        </>
      )}
    </section>
  );
}
