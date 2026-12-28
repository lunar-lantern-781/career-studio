"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ApiError, NetworkError, api, describeError } from "@/lib/api";
import type { ImportedRecords, ResumeImport } from "@/lib/profile";
import { REVIEW_SECTIONS, applyCount, buildApply, defaultChecked, fieldKey, reviewRows, rowTicked, type ReviewBase, type ReviewRow, type ReviewSection } from "@/lib/profileRecords";
import { Tabs } from "../Tabs";
import type { RecordsContext } from "./RecordSection";
import { describeFields, importLabel, toIssues, type FormIssue } from "@/lib/formErrors";
import { FormErrorNotice } from "../FormErrorNotice";


/** A changed item whose differences are all fields the resume leaves empty: there is nothing to tick. */
const isNoop = (r: ReviewRow) => r.status === "changed" && r.diffs.length === 0 && r.section !== "links";

const STATUS_WORD: Record<ReviewRow["status"], string> = { new: "New", changed: "Changed", same: "Already in your profile" };

interface ReviewProps {
  records: ImportedRecords;
  /** The profile as it is now: what each found item is compared with. */
  profile: ReviewBase | undefined;
  checked: ReadonlySet<string>;
  onChecked: (next: Set<string>) => void;
  /** Reading the resume left things out; said in words above the lists. */
  notes?: string[];
}

/**
 * The review of what a resume would add: one tab per kind of record, new and changed items ticked, items already in the
 * profile hidden until asked for. It only chooses; the caller applies, and nothing is ever deleted.
 */
export function RecordsReview({ records, profile, checked, onChecked, notes }: ReviewProps) {
  const idp = useId();
  const rows = useMemo(() => reviewRows(records, profile), [records, profile]);
  const bySection = (s: ReviewSection) => rows.filter((r) => r.section === s);
  const firstWithItems = REVIEW_SECTIONS.find((s) => bySection(s.id).some((r) => r.status !== "same"))?.id ?? REVIEW_SECTIONS.find((s) => bySection(s.id).length > 0)?.id ?? "experience";
  const [section, setSection] = useState<ReviewSection>(firstWithItems);
  const [showSame, setShowSame] = useState(false);
  const sameCount = rows.filter((r) => r.status === "same").length;

  // A changed item with visible differences is ticked field by field; every other row by its own box.
  const setRow = (next: Set<string>, r: ReviewRow, on: boolean) => {
    const keys = r.status === "changed" && r.diffs.length > 0 ? r.diffs.map((d) => fieldKey(r.id, d.field)) : [r.id];
    for (const k of keys) (on ? next.add(k) : next.delete(k));
  };
  const toggle = (r: ReviewRow, on: boolean) => {
    const next = new Set(checked);
    setRow(next, r, on);
    onChecked(next);
  };
  const toggleField = (r: ReviewRow, field: string, on: boolean) => {
    const next = new Set(checked);
    const k = fieldKey(r.id, field);
    if (on) next.add(k);
    else next.delete(k);
    onChecked(next);
  };
  const setAll = (s: ReviewSection, on: boolean) => {
    const next = new Set(checked);
    for (const r of bySection(s)) if (r.status !== "same" || showSame) setRow(next, r, on);
    onChecked(next);
  };

  return (
    <div className="prof-review" data-testid="records-review">
      {notes && notes.length > 0 && (
        <div className="notice warning">
          <div>
            {notes.map((n) => (
              <p key={n}>{n}</p>
            ))}
          </div>
        </div>
      )}
      <Tabs
        label="What was found"
        tabs={REVIEW_SECTIONS.map((s) => {
          const own = bySection(s.id);
          const open = own.filter((r) => r.status !== "same" && !isNoop(r)).length;
          return { id: s.id, label: s.label, note: own.length === 0 ? 0 : open };
        })}
        value={section}
        onChange={(id) => setSection(id as ReviewSection)}
        tabPrefix={`${idp}-rtab`}
        panelPrefix={`${idp}-rpanel`}
      />
      {REVIEW_SECTIONS.map((s) => {
        const own = bySection(s.id);
        const visible = own.filter((r) => showSame || r.status !== "same");
        const ticked = own.filter((r) => rowTicked(r, checked)).length;
        return (
          <div key={s.id} role="tabpanel" id={`${idp}-rpanel-${s.id}`} aria-labelledby={`${idp}-rtab-${s.id}`} hidden={section !== s.id} className="prof-review-panel">
            {own.length === 0 ? (
              <p className="muted">Nothing of this kind was found in your resume.</p>
            ) : (
              <>
                <div className="prof-review-bar">
                  <span className="hint" role="status">
                    {ticked} of {visible.filter((r) => !isNoop(r)).length} ticked
                  </span>
                  {visible.length > 0 && (
                    <span className="prof-review-all">
                      <button type="button" className="btn btn-sm" onClick={() => setAll(s.id, true)}>
                        Tick all
                      </button>
                      <button type="button" className="btn btn-sm" onClick={() => setAll(s.id, false)}>
                        Tick none
                      </button>
                    </span>
                  )}
                </div>
                {visible.length === 0 ? (
                  <p className="muted">Everything found here is already in your profile.</p>
                ) : (
                  <ul className="prof-review-list" aria-label={`${s.label} found`}>
                    {visible.map((r) => {
                      if (isNoop(r))
                        return (
                          <li key={r.id} data-status={r.status}>
                            <p className="prof-review-item prof-noop">
                              <span>
                                <strong>{r.title}</strong> <span className={`prof-status is-${r.status}`}>{STATUS_WORD[r.status]}</span>
                                <span className="prof-row-detail">Nothing changes</span>
                              </span>
                            </p>
                          </li>
                        );
                      const fields = r.status === "changed" && r.diffs.length > 0;
                      const on = fields ? r.diffs.every((d) => checked.has(fieldKey(r.id, d.field))) : checked.has(r.id);
                      const some = fields && !on && rowTicked(r, checked);
                      return (
                        <li key={r.id} data-status={r.status}>
                          <label className="check prof-review-item">
                            <input
                              type="checkbox"
                              checked={on}
                              ref={(el) => {
                                if (el) el.indeterminate = some;
                              }}
                              onChange={(e) => toggle(r, e.target.checked)}
                            />
                            <span>
                              <strong>{r.title}</strong> <span className={`prof-status is-${r.status}`}>{STATUS_WORD[r.status]}</span>
                              {r.detail && <span className="prof-row-detail">{r.detail}</span>}
                              {r.note && <span className="prof-row-note">{r.note}</span>}
                            </span>
                          </label>
                          {fields && (
                            <ul className="prof-diffs" aria-label={`What would change in ${r.title}`}>
                              {r.diffs.map((d) => (
                                <li key={d.field}>
                                  <label className="check prof-diff">
                                    <input type="checkbox" checked={checked.has(fieldKey(r.id, d.field))} onChange={(e) => toggleField(r, d.field, e.target.checked)} />
                                    <span>
                                      <strong>{d.label}</strong>
                                      <span className="prof-diff-old">
                                        <span className="prof-diff-tag">Now in your profile:</span> {d.from}
                                      </span>
                                      <span className="prof-diff-new">
                                        <span className="prof-diff-tag">From your resume:</span> {d.to}
                                      </span>
                                    </span>
                                  </label>
                                </li>
                              ))}
                            </ul>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </>
            )}
          </div>
        );
      })}
      {sameCount > 0 && (
        <button type="button" className="btn btn-sm btn-ghost prof-same" aria-pressed={showSame} onClick={() => setShowSame((v) => !v)}>
          {showSame ? "Hide" : "Show"} {sameCount} already in your profile
        </button>
      )}
    </div>
  );
}

type State =
  | { kind: "idle" }
  | { kind: "reading" }
  | { kind: "error"; message: string }
  | { kind: "review"; result: ResumeImport; records: ImportedRecords; stale: boolean }
  | { kind: "done"; count: number; sections: { tab: "experience" | "projects" | "education"; label: string; n: number }[] };

/**
 * "Fill from my resume": reads the saved base resume with no AI (nothing is stored), shows what it would add, and adds the ticked
 * items when confirmed. It never deletes. Start it from anywhere by raising `startToken`.
 */
export function FillFromResume({ ctx, startToken, bare = false }: { ctx: RecordsContext; startToken: number; bare?: boolean }) {
  const idp = useId();
  const [state, setState] = useState<State>({ kind: "idle" });
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [applying, setApplying] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // The items the server refused, one line each, and a count that goes up when Add fails (the notice takes focus).
  const [refused, setRefused] = useState<FormIssue[]>([]);
  const [attempt, setAttempt] = useState(0);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const request = useRef<AbortController | null>(null);

  const base = ctx.profile.baseResume;

  const read = async () => {
    if (state.kind === "reading") return;
    setState({ kind: "reading" });
    setProblem(null);
    ctx.announce("Reading your saved resume…");
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    try {
      const r = await api.readBaseResume(controller.signal);
      const records = r.data.records;
      if (!records) {
        setState({ kind: "error", message: "Nothing could be read from your saved resume." });
        return;
      }
      const rows = reviewRows(records, ctx.profile);
      setChecked(defaultChecked(rows));
      setState({ kind: "review", result: r.data, records, stale: false });
      ctx.announce("Your resume was read. Choose what to add to your profile.");
    } catch (e) {
      if (controller.signal.aborted) return;
      const message = e instanceof ApiError && e.status === 404 ? "You have no saved base resume yet. Upload one below." : describeError(e);
      setState({ kind: "error", message });
    }
  };

  // Other tabs offer this button too: they raise the token and the Resume tab starts reading.
  const lastToken = useRef(startToken);
  useEffect(() => {
    if (startToken !== lastToken.current) {
      lastToken.current = startToken;
      void read();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startToken]);
  useEffect(() => () => request.current?.abort(), []);

  const reviewing = state.kind === "review";
  useEffect(() => {
    if (reviewing) headingRef.current?.focus();
  }, [reviewing]);
  // While the review is open its "Add to my profile" is the screen's persimmon button.
  const { formOpen } = ctx;
  useEffect(() => {
    formOpen("fill", reviewing);
    return () => formOpen("fill", false);
  }, [reviewing, formOpen]);

  const apply = async () => {
    if (state.kind !== "review" || applying) return;
    const body = buildApply(state.records, checked, "base-resume", ctx.profile);
    if (applyCount(body) === 0) return;
    setApplying(true);
    setProblem(null);
    setRefused([]);
    try {
      const r = await api.applyProfileImport(body, ctx.etag);
      ctx.changed(r.data, r.etag);
      const named = [
        { tab: "experience" as const, label: "Experience", n: body.experience?.length ?? 0 },
        { tab: "projects" as const, label: "Projects", n: body.projects?.length ?? 0 },
        { tab: "education" as const, label: "Education & certifications", n: (body.education?.length ?? 0) + (body.certifications?.length ?? 0) },
      ].filter((x) => x.n > 0);
      setState({ kind: "done", count: applyCount(body), sections: named });
      ctx.announce(`Added ${applyCount(body)} ${applyCount(body) === 1 ? "item" : "items"} to your profile. Nothing was deleted.`);
    } catch (e) {
      if (e instanceof ApiError && (e.status === 412 || e.status === 428)) {
        setState({ ...state, stale: true });
        setProblem("Your profile was changed somewhere else. Nothing was added.");
      } else if (e instanceof ApiError && e.status === 422) {
        const lines = toIssues(e.errors, importLabel);
        if (lines.length > 0) {
          setRefused(lines);
          setAttempt((n) => n + 1);
        } else setProblem(`Nothing was added. ${describeFields(e, importLabel)}`);
      } else if (e instanceof NetworkError) {
        setProblem("Nothing was added. Could not reach the server; your ticks are kept, try again when you are back online.");
      } else setProblem(`Nothing was added. ${describeError(e)}`);
    } finally {
      setApplying(false);
    }
  };

  const reloadAndRetry = async () => {
    try {
      await ctx.reload();
      if (state.kind === "review") setState({ ...state, stale: false });
      setProblem(null);
      ctx.announce("Reloaded. Your ticks are kept. Choose Add to my profile again.");
    } catch (e) {
      setProblem(`The profile could not be reloaded. ${describeError(e)}`);
    }
  };

  if (!base) return null;
  const count = state.kind === "review" ? applyCount(buildApply(state.records, checked, "base-resume", ctx.profile)) : 0;

  const Wrap = bare ? "div" : "section";
  return (
    <Wrap className={bare ? "prof-fill" : "card"} {...(bare ? {} : { "aria-labelledby": `${idp}-h` })} data-testid="fill-from-resume">
      {!bare && <h2 id={`${idp}-h`}>Fill from my resume</h2>}
      <p className="hint">
        Reads your saved resume, <strong>{base.name}</strong>, and lets you choose what to add. No AI.
      </p>

      {state.kind !== "review" && (
        <div className="prof-fill-actions">
          <button type="button" className="btn" onClick={read} disabled={state.kind === "reading"} aria-busy={state.kind === "reading"} data-testid="fill-read">
            {state.kind === "reading" ? "Reading…" : "Fill from my resume"}
          </button>
        </div>
      )}

      {state.kind === "error" && (
        <div className="notice error" role="alert">
          <div>
            <strong>Your resume could not be read.</strong>
            <p>{state.message}</p>
          </div>
        </div>
      )}
      {state.kind === "done" && (
        <div className="notice success" role="status" data-testid="fill-done">
          <div>
            <strong>
              Added {state.count} {state.count === 1 ? "item" : "items"} to your profile.
            </strong>
            <p>
              Nothing was deleted.{state.sections.length > 0 && " See them in "}
              {state.sections.map((x, i) => (
                <span key={x.tab}>
                  {i > 0 && (i === state.sections.length - 1 ? " and " : ", ")}
                  <button type="button" className="link-btn" onClick={() => ctx.openTab(x.tab)}>
                    {x.label} ({x.n})
                  </button>
                </span>
              ))}
              {state.sections.length > 0 && "."}
            </p>
          </div>
        </div>
      )}

      {state.kind === "review" && (
        <div role="group" aria-labelledby={`${idp}-rv`} className="prof-fill-review">
          <h3 id={`${idp}-rv`} ref={headingRef} tabIndex={-1}>
            Found in {base.name}
          </h3>
          <RecordsReview records={state.records} profile={ctx.profile} checked={checked} onChecked={setChecked} notes={state.records.notes} />
          <FormErrorNotice title={`Nothing was added. ${refused.length} ${refused.length === 1 ? "item needs" : "items need"} a fix. Untick ${refused.length === 1 ? "it" : "them"} or change ${refused.length === 1 ? "it" : "them"} in your profile, then add again:`} issues={refused} attempt={attempt} testId="fill-refused" />
          {problem && (
            <div className="notice error" role="alert" data-testid="fill-problem">
              <div>{problem}</div>
              {state.stale && (
                <div className="actions">
                  <button type="button" className="btn btn-sm" onClick={reloadAndRetry}>
                    Reload and keep my ticks
                  </button>
                </div>
              )}
            </div>
          )}
          <div className="import-actions end">
            <button type="button" className="btn" disabled={applying} onClick={() => setState({ kind: "idle" })}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" disabled={count === 0 || applying || state.stale} aria-busy={applying} onClick={apply} data-testid="fill-apply">
              {applying ? "Adding…" : `Add to my profile${count > 0 ? ` (${count})` : ""}`}
            </button>
          </div>
        </div>
      )}
    </Wrap>
  );
}
