"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ApiError, NetworkError, api, describeError } from "@/lib/api";
import type { ProfileDto, ProfileSkillDto, RecordSection as Section } from "@/lib/profile";
import { firstProblem, mapServerErrors, removedSkills, skillsOnlyNamedBy, type FieldErrors } from "@/lib/profileRecords";
import { Avatar, type AvatarTone } from "../Avatar";
import { ConfirmDialog } from "../Dialog";
import { MoreDetails } from "./fields";
import { FormErrorNotice } from "../FormErrorNotice";
import { fixTitle, humanize, type FormIssue } from "@/lib/formErrors";

/** What every record tab needs from the profile page. */
export interface RecordsContext {
  profile: ProfileDto;
  /** The profile's current ETag: every write sends it and returns the next one. */
  etag: string;
  /** "YYYY-MM" of the current month (injected so nothing reads the clock itself). */
  today: string;
  /** Skill names the profile has, including ones being edited on the Skills tab. */
  skillNames: string[];
  changed: (profile: ProfileDto, etag: string | null) => void;
  /** Reads the profile again (after a 412) without touching what the person is typing. */
  reload: () => Promise<void>;
  announce: (message: string) => void;
  /** Adds a skill that a deleted record took with it, back to the profile. */
  addSkillBack: (skill: ProfileSkillDto) => Promise<void>;
  /** Opens "Fill from my resume" (shown only when a base resume exists). */
  fill: (() => void) | null;
  formOpen: (key: string, open: boolean) => void;
  /** The page asks a tab to open its Add form (the header's "Add an experience"); `n` changes with each ask. */
  addRequest?: { part: string; n: number } | null;
  /** The tab has answered the ask `n`, so it is not asked again when another tab or view mounts it. */
  addHandled?: (n: number) => void;
  /** Opens another tab of the profile (the fill result links to the tabs it names). */
  openTab: (tab: "experience" | "projects" | "education") => void;
}

export interface RowView {
  title: string;
  detail: string;
  note?: string;
  /** Plain words shown after the title, such as "Expired". */
  flag?: string;
}

interface Props<T extends { id: string }, F> {
  ctx: RecordsContext;
  section: Section;
  /** Stable name for data-testid and ids, for example "experience". */
  name: string;
  /** "job": used in "Add job", "Edit job", "Delete this job?". */
  noun: string;
  heading: string;
  addLabel: string;
  listLabel: string;
  empty: { title: string; text: string };
  tone: AvatarTone;
  items: T[];
  rowOf: (item: T) => RowView;
  avatarOf: (item: T) => string;
  blank: () => F;
  fromItem: (item: T) => F;
  validate: (form: F) => FieldErrors;
  toBody: (form: F) => unknown;
  fieldOrder: string[];
  /** Fields that sit behind the "More details" disclosure, so it can open for an error. */
  detailFields?: string[];
  /** Deleting can take skills with it (jobs and projects). */
  warnSkills?: boolean;
  render: (a: { form: F; set: (patch: Partial<F>) => void; errors: FieldErrors; idp: string; detailsError: boolean; isNew: boolean }) => ReactNode;
  /** A second heading level: in a column beside another section the heading is an h3. */
  headingLevel?: 2 | 3;
}

/** The words for each box of the four record forms. */
const RECORD_LABELS: Record<string, string> = {
  employer: "Employer", title: "Job title", start: "Start month", end: "End month", client: "Client", location: "Location", bullets: "Points",
  skills: "Skills", kind: "Type", repositoryUrl: "Repository link", liveUrl: "Live link", role: "Your role", experienceId: "Related job",
  description: "Description", institution: "Institution", degree: "Degree", field: "Field of study", graduation: "Graduation month",
  honors: "Honors", name: "Certification name", issuer: "Issuer", earned: "Earned", expires: "Expires", credentialUrl: "Credential link",
};

type Mode<F> = { kind: "list" } | { kind: "form"; id: string | null; form: F; initial: string };

/**
 * One tab's list and its add/edit form (ADR 0054: each entry saves on its own). The list is dense, newest first; a row opens its form;
 * the form's Save is the screen's one persimmon action. Delete says which skills would go with a job or project and asks first.
 */
export function RecordSection<T extends { id: string }, F>(p: Props<T, F>) {
  const { ctx } = p;
  const uid = useId();
  const [mode, setMode] = useState<Mode<F>>({ kind: "list" });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [conflict, setConflict] = useState<"stale" | "reloaded" | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [removed, setRemoved] = useState<{ label: string; skills: ProfileSkillDto[] } | null>(null);
  const [addingBack, setAddingBack] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const pendingFocus = useRef<{ id: string | null } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const open = mode.kind === "form";
  const dirty = mode.kind === "form" && JSON.stringify(mode.form) !== mode.initial;

  // The page keeps the persimmon button for this form while it is open, and asks before the browser leaves with typing in it.
  const { formOpen } = ctx;
  useEffect(() => {
    formOpen(p.name, open);
    return () => formOpen(p.name, false);
  }, [open, formOpen, p.name]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // Focus: the form's heading when it opens; the row (or the Add button) when it closes.
  useEffect(() => {
    if (mode.kind === "form") headingRef.current?.focus();
  }, [mode.kind]);
  const closeForm = (focusId?: string | null) => {
    pendingFocus.current = { id: focusId ?? null };
    setMode({ kind: "list" });
    setErrors({});
    setProblem(null);
    setConflict(null);
  };
  useEffect(() => {
    if (mode.kind !== "list") return;
    const pending = pendingFocus.current;
    if (!pending) return;
    pendingFocus.current = null;
    const target = pending.id ? document.getElementById(`${uid}-row-${pending.id}`) : null;
    (target ?? addRef.current)?.focus();
  }, [mode.kind, uid]);

  const openAdd = () => {
    const form = p.blank();
    setRemoved(null);
    setMode({ kind: "form", id: null, form, initial: JSON.stringify(form) });
  };
  // The page's "Add an experience" asks this tab to open its Add form. A form already open is never thrown away: one with typing in it (or
  // an Add form) is brought into focus instead. The ask is answered once (also when this section only mounted because of it), then cleared.
  const answerAdd = useRef<() => void>(() => undefined);
  answerAdd.current = () => {
    if (mode.kind === "form" && (dirty || mode.id === null)) {
      headingRef.current?.focus();
      return;
    }
    openAdd();
  };
  const asked = ctx.addRequest;
  const { addHandled } = ctx;
  useEffect(() => {
    if (!asked || asked.part !== p.name) return;
    answerAdd.current();
    addHandled?.(asked.n);
  }, [asked, p.name, addHandled]);
  const openEdit = (item: T) => {
    const form = p.fromItem(item);
    setRemoved(null);
    setMode({ kind: "form", id: item.id, form, initial: JSON.stringify(form) });
  };
  const [attempt, setAttempt] = useState(0);
  const set = (patch: Partial<F>) => {
    setMode((m) => (m.kind === "form" ? { ...m, form: { ...m.form, ...patch } } : m));
    setErrors((e) => {
      const next = { ...e };
      for (const k of Object.keys(patch)) delete next[k];
      return next;
    });
  };

  const leave = () => (dirty ? setConfirmLeave(true) : closeForm(mode.kind === "form" ? mode.id : null));

  const showProblems = (found: FieldErrors) => {
    setErrors(found);
    // The notice at the top of the form takes focus; each of its lines leads to a box (the details disclosure opens for those inside it).
    setAttempt((n) => n + 1);
  };
  const toFix = (): FormIssue[] =>
    [...p.fieldOrder, ...Object.keys(errors).filter((k) => !p.fieldOrder.includes(k))]
      .filter((k) => errors[k])
      // A project's box is "Project name", and a key that has no box in this form (a full list) is plain text: there is nothing to go to.
      .map((k) => ({ id: p.fieldOrder.includes(k) ? `${uid}-${k}` : null, label: (p.section === "projects" && k === "title" ? "Project name" : RECORD_LABELS[k]) ?? humanize(k), message: errors[k]! }));

  const save = async (e?: FormEvent) => {
    e?.preventDefault();
    if (mode.kind !== "form" || saving) return;
    const local = p.validate(mode.form);
    setProblem(null);
    if (Object.keys(local).length > 0) {
      showProblems(local);
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      const body = p.toBody(mode.form);
      const r = mode.id ? await api.saveProfileRecord(p.section, mode.id, body, ctx.etag) : await api.addProfileRecord(p.section, body, ctx.etag);
      ctx.changed(r.data, r.etag);
      ctx.announce(`${cap(p.noun)} saved.`);
      closeForm(mode.id);
    } catch (err) {
      if (err instanceof ApiError && err.status === 412) {
        setConflict("stale");
        ctx.announce("Not saved. Your profile was changed somewhere else.");
      } else if (err instanceof ApiError && err.status === 428) {
        setConflict("stale");
      } else if (err instanceof ApiError && err.status === 404) {
        setProblem(`This ${p.noun} no longer exists. It may have been deleted somewhere else. Close this and check the list.`);
      } else if (err instanceof ApiError && err.status === 422) {
        const mapped = mapServerErrors(err.errors);
        if (Object.keys(mapped.fields).length > 0) {
          showProblems(mapped.fields);
        } else setProblem(err.message);
      } else if (err instanceof NetworkError) {
        setProblem("Not saved. Could not reach the server. Your entry is still here; try again when you are back online.");
        ctx.announce("Not saved. Could not reach the server.");
      } else {
        setProblem(`Not saved. ${describeError(err)}`);
      }
    } finally {
      setSaving(false);
    }
  };

  const reloadKeepTyping = async () => {
    try {
      await ctx.reload();
      setConflict("reloaded");
      ctx.announce("Reloaded. Your typing is kept. Save again.");
    } catch (err) {
      setProblem(`The profile could not be reloaded. ${describeError(err)}`);
    }
  };

  // ---- Delete: say which skills go with it, ask, then offer to bring them back ----
  const editing = mode.kind === "form" && mode.id ? p.items.find((i) => i.id === mode.id) : undefined;
  const losing = p.warnSkills && editing ? skillsOnlyNamedBy(ctx.profile.skills, editing.id) : [];

  const remove = async () => {
    if (!editing || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    const before = ctx.profile.skills;
    const label = p.rowOf(editing).title;
    try {
      const r = await api.deleteProfileRecord(p.section, editing.id, ctx.etag);
      ctx.changed(r.data, r.etag);
      const gone = removedSkills(before, r.data.skills);
      setRemoved({ label, skills: gone });
      setConfirmDelete(false);
      closeForm(null);
      ctx.announce(`Deleted ${label}.${gone.length > 0 ? ` Skills removed with it: ${gone.map((s) => s.name).join(", ")}.` : ""}`);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 412 || err.status === 428)) {
        try {
          await ctx.reload();
          setDeleteError("Your profile was changed somewhere else. It has been reloaded; check what is listed and delete again if you still want to.");
        } catch (again) {
          setDeleteError(`Your profile was changed somewhere else and could not be reloaded. ${describeError(again)}`);
        }
      } else if (err instanceof ApiError && err.status === 404) {
        setConfirmDelete(false);
        closeForm(null);
      } else setDeleteError(`Not deleted. ${describeError(err)}`);
    } finally {
      setDeleting(false);
    }
  };

  const bringBack = async (skill: ProfileSkillDto) => {
    setAddingBack(skill.id);
    try {
      await ctx.addSkillBack(skill);
      setRemoved((r) => (r ? { ...r, skills: r.skills.filter((s) => s.id !== skill.id) } : r));
      ctx.announce(`Added ${skill.name} back as a skill.`);
    } catch (err) {
      ctx.announce(`${skill.name} could not be added back. ${describeError(err)}`);
    } finally {
      setAddingBack(null);
    }
  };

  const Heading = (p.headingLevel ?? 2) === 2 ? "h2" : "h3";
  const hid = `${uid}-heading`;

  // ---- The form ----
  if (mode.kind === "form") {
    const isNew = mode.id === null;
    const detailsError = (p.detailFields ?? []).some((f) => errors[f]);
    const count = Object.keys(errors).length;
    return (
      <>
        <form ref={formRef} className="card prof-form" aria-labelledby={hid} onSubmit={save} noValidate data-testid={`${p.name}-form`}>
          <div className="prof-form-head">
            <Heading id={hid} ref={headingRef as never} tabIndex={-1}>
              {isNew ? `Add ${p.noun}` : `Edit ${p.noun}`}
            </Heading>
          </div>

          <FormErrorNotice title={fixTitle(`This ${p.noun} is not saved yet.`, count)} issues={toFix()} attempt={attempt} testId={`${p.name}-form-errors`} />
          {p.render({ form: mode.form, set, errors, idp: uid, detailsError, isNew })}

          {conflict === "stale" && (
            <div className="notice error" role="alert" data-testid={`${p.name}-conflict`}>
              <div>
                <strong>Your profile was changed somewhere else.</strong>
                <p>Nothing was saved. Reload to get the latest version; what you typed here is kept, and you can save again.</p>
              </div>
              <div className="actions">
                <button type="button" className="btn btn-sm" onClick={reloadKeepTyping} data-testid={`${p.name}-reload`}>
                  Reload and keep my typing
                </button>
              </div>
            </div>
          )}
          {conflict === "reloaded" && (
            <div className="notice success" role="status">
              <div>
                <strong>Reloaded.</strong>
                <p>Your typing is still here. Choose Save to try again.</p>
              </div>
            </div>
          )}
          {problem && (
            <div className="notice error" role="alert" data-testid={`${p.name}-problem`}>
              <div>{problem}</div>
            </div>
          )}

          {/* Delete is away from Save: behind "More" at the end of the form, and it asks first. */}
          {!isNew && (
            <MoreDetails summary="More">
              <div>
                <button type="button" className="btn btn-danger prof-delete" disabled={saving} onClick={() => { setDeleteError(null); setConfirmDelete(true); }} data-testid={`${p.name}-delete`}>
                  Delete this {p.noun}
                </button>
              </div>
            </MoreDetails>
          )}

          <div className="prof-form-actions">
            <button type="button" className="btn" disabled={saving} onClick={leave} data-testid={`${p.name}-cancel`}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving || conflict === "stale"} aria-busy={saving} data-testid={`${p.name}-save`}>
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </form>

        <ConfirmDialog
          open={confirmLeave}
          title="Discard changes?"
          message={`Your unsaved changes to this ${p.noun} will be lost.`}
          confirmLabel="Discard changes"
          danger
          onConfirm={() => {
            setConfirmLeave(false);
            closeForm(mode.id);
          }}
          onClose={() => setConfirmLeave(false)}
        />
        <ConfirmDialog
          open={confirmDelete}
          title={`Delete this ${p.noun}?`}
          confirmLabel={`Delete ${p.noun}`}
          danger
          busy={deleting}
          error={deleteError}
          onConfirm={remove}
          onClose={() => setConfirmDelete(false)}
          message={
            <div data-testid={`${p.name}-delete-message`}>
              <p>{editing ? p.rowOf(editing).title : ""}</p>
              {losing.length > 0 ? (
                <>
                  <p>
                    <strong>
                      {losing.length === 1 ? "This skill will also disappear" : "These skills will also disappear"}
                    </strong>{" "}
                    from your profile, because only this {p.noun} named {losing.length === 1 ? "it" : "them"}:
                  </p>
                  <p data-testid={`${p.name}-delete-skills`}>{losing.map((s) => s.name).join(", ")}</p>
                  <p className="hint">Skills you added yourself stay. You can add them back right after.</p>
                </>
              ) : (
                <p className="hint">{p.warnSkills ? "No skills will disappear: every skill it names is also entered by hand or used elsewhere." : "This cannot be undone."}</p>
              )}
            </div>
          }
        />
      </>
    );
  }

  // ---- The list ----
  return (
    <section className="prof-section" aria-labelledby={hid} data-testid={`${p.name}-section`}>
      <div className="prof-section-head">
        <Heading id={hid}>{p.heading}</Heading>
        <button ref={addRef} type="button" className="btn" onClick={openAdd} data-testid={`add-${p.name}`}>
          <span aria-hidden="true">+</span> {p.addLabel}
        </button>
      </div>

      {removed && (
        <div className="notice" role="status" data-testid={`${p.name}-removed`}>
          <div>
            <strong>Deleted “{removed.label}”.</strong>
            {removed.skills.length > 0 && <p>Skills that went with it: {removed.skills.map((s) => s.name).join(", ")}.</p>}
          </div>
          <div className="actions">
            {removed.skills.slice(0, 4).map((s) => (
              <button key={s.id} type="button" className="btn btn-sm" disabled={addingBack !== null} aria-busy={addingBack === s.id} onClick={() => bringBack(s)} data-testid={`add-back-${s.name}`}>
                Add {s.name} back as a skill
              </button>
            ))}
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setRemoved(null)}>
              Dismiss
            </button>
          </div>
        </div>
      )}

      {p.items.length === 0 ? (
        <div className="empty prof-empty" data-testid={`${p.name}-empty`}>
          <h3>{p.empty.title}</h3>
          <p className="muted">{p.empty.text}</p>
          {ctx.fill && (
            <button type="button" className="btn btn-sm" onClick={ctx.fill} data-testid={`${p.name}-fill`}>
              Fill from my resume
            </button>
          )}
        </div>
      ) : (
        <ul className="prof-list" aria-label={p.listLabel}>
          {p.items.map((item) => {
            const row = p.rowOf(item);
            return (
              <li key={item.id} className="prof-row is-row" data-testid={`${p.name}-row`}>
                <Avatar name={p.avatarOf(item)} tone={p.tone} />
                <div className="prof-row-text">
                  <button id={`${uid}-row-${item.id}`} type="button" className="row-main prof-row-main" onClick={() => openEdit(item)}>
                    {row.title}
                  </button>
                  {row.flag && <span className="prof-flag">{row.flag}</span>}
                  {row.detail && <span className="prof-row-detail">{row.detail}</span>}
                  {row.note && <span className="prof-row-note">{row.note}</span>}
                </div>
                <span className="prof-row-arrow" aria-hidden="true">
                  Edit
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
