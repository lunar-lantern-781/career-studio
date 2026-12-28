"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Segmented, Tabs } from "./Tabs";
import { ApiError, api, describeError } from "@/lib/api";
import { learnLinkFor } from "@/lib/learn/skillLinks";
import { RecruiterDetails } from "./RecruiterDetails";
import {
  KIND_LABELS,
  LEVELS,
  LIMITS,
  PERSON_FIELDS,
  SENIORITIES,
  addSkill,
  applyServerErrors,
  becauseLabel,
  cleanName,
  canMarkTop,
  fromDto,
  groupForView,
  hasSkill,
  highlightParts,
  isEmptyProfile,
  removeSkill,
  seniorityLabel,
  skillMeta,
  snapshot,
  toSaveBody,
  topStrengthCount,
  updateSkill,
  validate,
  type DraftErrors,
  type ApplyImport,
  type BaseResume,
  type ProfileDto,
  type ProfileSkillDto,
  type ProfileDraft,
  type RelatedSkill,
  type RoleMatch,
  type RoleSkill,
  type RoleSkills,
  type SkillDraft,
  type SkillKind,
  type SkillLevel,
} from "@/lib/profile";
import { FormErrorNotice } from "./FormErrorNotice";
import { fixTitle, type FormIssue } from "@/lib/formErrors";
import Link from "next/link";
import { AppShell } from "./AppShell";
import { ConfirmDialog } from "./Dialog";
import { OriginalFormat } from "./OriginalFormat";
import { ResumeImportCard } from "./ResumeImportCard";
import { EducationTab, ExperienceTab, ProjectsTab } from "./profile/RecordTabs";
import { FillCard } from "./profile/FillCard";
import { SkillWhere } from "./profile/SkillWhere";
import { JOB_TYPES } from "@/lib/jobSearch";
import type { RecordsContext } from "./profile/RecordSection";
import {
  LINK_FIELDS,
  baseResumeIsNewer,
  currentMonth,
  hasNoRecords,
  mergeRecordChange,
  safeHref,
} from "@/lib/profileRecords";

type LoadState = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready" };
type Suggestions = { kind: "idle" } | { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; data: RoleSkills };

const NO_ERRORS: DraftErrors = { skills: {}, links: {}, count: 0 };
const KINDS: SkillKind[] = ["technology", "professional", "knowledge"];
const COLLAPSED_TECH = 24;
const newKey = () => crypto.randomUUID();

/** The parts of the profile, one at a time, so that nothing is below the rest and missed. Suggestions sit beside Your skills. */
const PARTS = [
  { id: "about", label: "About you" },
  { id: "role", label: "Target role" },
  { id: "experience", label: "Experience" },
  { id: "projects", label: "Projects" },
  { id: "education", label: "Education & certifications" },
  { id: "skills", label: "Skills" },
  { id: "resume", label: "Resume" },
] as const;
type Part = (typeof PARTS)[number]["id"];

export function ProfileEditor() {
  const [load, setLoad] = useState<LoadState>({ kind: "loading" });
  const [reloadToken, setReloadToken] = useState(0);
  const [draft, setDraft] = useState<ProfileDraft | null>(null);
  const [saved, setSaved] = useState<ProfileDraft | null>(null);
  // A saved profile is shown as plain labels; "Edit profile" switches to the form.
  const [mode, setMode] = useState<"view" | "edit">("edit");
  // A new profile starts on the resume, which can fill in everything else at once.
  const [part, setPart] = useState<Part>("about");
  // Goes up each time Save finds something to fix: the notice at the end of the page takes focus.
  const [attempt, setAttempt] = useState(0);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [related, setRelated] = useState<RelatedSkill[]>([]);
  const [baseResume, setBaseResume] = useState<BaseResume | null>(null);
  // The profile as the server last returned it: the records and where each skill was used come from here; the form's draft is separate.
  const [profile, setProfile] = useState<ProfileDto | null>(null);
  const [today] = useState(() => currentMonth());
  const [skillsView, setSkillsView] = useState<"mine" | "suggest">("mine");
  const [untiedOnly, setUntiedOnly] = useState(false);
  const [fillToken, setFillToken] = useState(0);
  const [addRequest, setAddRequest] = useState<{ part: string; n: number } | null>(null);
  const [openForms, setOpenForms] = useState<ReadonlySet<string>>(new Set());
  const draftRef = useRef<ProfileDraft | null>(null);
  const savedRef = useRef<ProfileDraft | null>(null);
  const snapshotRef = useRef("");
  const partRefs = useRef<Partial<Record<Part, HTMLButtonElement | null>>>({});
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusAfterMode = useRef(false);
  const [savedSnapshot, setSavedSnapshot] = useState("");
  const [etag, setEtag] = useState<string | null>(null);
  const [errors, setErrors] = useState<DraftErrors>(NO_ERRORS);
  const [formMessages, setFormMessages] = useState<string[]>([]);
  const [conflict, setConflict] = useState(false);
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [announcement, setAnnouncement] = useState("");

  const [roleMatches, setRoleMatches] = useState<RoleMatch[] | null>(null);
  const [roleSearchError, setRoleSearchError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [roleOpen, setRoleOpen] = useState(false);
  const [activeRole, setActiveRole] = useState(-1);
  const [suggestions, setSuggestions] = useState<Suggestions>({ kind: "idle" });
  const [showAllTech, setShowAllTech] = useState(false);

  const [newName, setNewName] = useState("");
  const [newKind, setNewKind] = useState<SkillKind>("technology");
  const [addError, setAddError] = useState<string | null>(null);
  const addInputRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLDivElement>(null);

  // ---- Load ----
  useEffect(() => {
    const controller = new AbortController();
    setLoad({ kind: "loading" });
    api
      .getProfile(controller.signal)
      .then((r) => {
        const next = fromDto(r.data);
        setDraft(next);
        setSaved(next);
        setBaseResume(r.data.baseResume);
        setProfile(r.data);
        snapshotRef.current = snapshot(next);
        const empty = isEmptyProfile(next) && hasNoRecords(r.data);
        setMode(empty ? "edit" : "view");
        setPart(empty ? "resume" : "about");
        setSavedSnapshot(snapshot(next));
        setEtag(r.etag);
        setErrors(NO_ERRORS);
        setFormMessages([]);
        setConflict(false);
        setJustSaved(false);
        setRoleMatches(null);
        setLoad({ kind: "ready" });
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setLoad({ kind: "error", message: describeError(e) });
      });
    return () => controller.abort();
  }, [reloadToken]);

  draftRef.current = draft;
  savedRef.current = saved;
  const dirty = draft !== null && snapshot(draft) !== savedSnapshot;

  // Leaving with unsaved edits asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const edit = useCallback((change: (d: ProfileDraft) => ProfileDraft) => {
    setDraft((d) => (d ? change(d) : d));
    setJustSaved(false);
  }, []);

  // ---- Role search (debounced; only after the person types) ----
  const [roleQuery, setRoleQuery] = useState<string | null>(null);
  useEffect(() => {
    if (roleQuery === null) return;
    const q = roleQuery.trim();
    if (q.length < 2) {
      setRoleMatches(null);
      setSearching(false);
      return;
    }
    const controller = new AbortController();
    setSearching(true);
    const t = setTimeout(() => {
      api
        .searchRoles(q, controller.signal)
        .then((r) => {
          const items = r.data.items;
          setRoleMatches(items);
          setActiveRole(-1);
          setRoleSearchError(null);
          setSearching(false);
          setAnnouncement(
            items.length === 0
              ? "No matching role."
              : `${items.length} matching ${items.length === 1 ? "role" : "roles"}. Use the arrow keys to choose one.`,
          );
        })
        .catch((e: unknown) => {
          if (controller.signal.aborted) return;
          setRoleMatches(null);
          setRoleSearchError(describeError(e));
          setSearching(false);
        });
    }, 250);
    return () => {
      clearTimeout(t);
      controller.abort();
    };
  }, [roleQuery]);

  // ---- Suggestions for the chosen role ----
  const roleCode = draft?.roleCode ?? null;
  const [suggestionToken, setSuggestionToken] = useState(0);
  useEffect(() => {
    if (!roleCode) {
      setSuggestions({ kind: "idle" });
      return;
    }
    const controller = new AbortController();
    setSuggestions({ kind: "loading" });
    setShowAllTech(false);
    api
      .getRoleSkills(roleCode, controller.signal)
      .then((r) => setSuggestions({ kind: "ready", data: r.data }))
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setSuggestions({ kind: "error", message: describeError(e) });
      });
    return () => controller.abort();
  }, [roleCode, suggestionToken]);

  const chooseRole = (match: RoleMatch) => {
    edit((d) => ({
      ...d,
      targetRole: match.matchedTitle ?? match.title,
      roleCode: match.code,
      roleTitle: match.title,
      // A level word in what was typed ("Senior …") fills in seniority, unless one is already chosen.
      seniority: d.seniority || match.seniority || "",
    }));
    setRoleQuery(null);
    setRoleMatches(null);
    setRoleOpen(false);
    setActiveRole(-1);
    setAnnouncement(`Skill suggestions for ${match.title} are under Suggestions on the Skills tab.`);
  };

  const roleListOpen = roleOpen && roleQuery !== null && roleQuery.trim().length >= 2;
  const roleOptions = roleListOpen && !roleSearchError && roleMatches ? roleMatches : [];

  const onRoleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      if (roleListOpen) e.preventDefault();
      setRoleOpen(false);
      setActiveRole(-1);
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!roleListOpen) {
        setRoleOpen(true);
        if (roleQuery === null) setRoleQuery(draft?.targetRole ?? "");
        return;
      }
      if (roleOptions.length === 0) return;
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActiveRole((i) => (i === -1 && step === -1 ? roleOptions.length - 1 : (i + step + roleOptions.length) % roleOptions.length));
      return;
    }
    if (e.key === "Enter" && roleListOpen && activeRole >= 0 && roleOptions[activeRole]) {
      e.preventDefault();
      chooseRole(roleOptions[activeRole]);
    }
  };

  const clearRole = () => {
    edit((d) => ({ ...d, roleCode: null, roleTitle: null }));
    setAnnouncement("Skill suggestions hidden.");
  };

  // A chosen chip leaves its group, so keyboard focus moves to the first chip still in that group
  // (or to the section heading if the group is now empty).
  const focusGroup = (id: string) =>
    setTimeout(
      () => (document.querySelector<HTMLElement>(`#${id} .chip`) ?? document.getElementById("suggest-heading"))?.focus(),
      0,
    );

  const addSuggestion = (s: RoleSkill) => {
    if (!draft) return;
    const result = addSkill(draft.skills, { name: s.name, kind: s.kind, group: s.group, source: "role" }, newKey);
    if (result.ok) {
      edit((d) => ({ ...d, skills: result.skills }));
      setAnnouncement(`Added ${s.name} to your skills.`);
      focusGroup(`sg-role-${s.kind}`);
    } else {
      setAnnouncement(result.reason);
      setFormMessages([result.reason]);
    }
  };

  const deselect = (skill: SkillDraft) => {
    edit((d) => ({ ...d, skills: removeSkill(d.skills, skill.key) }));
    setAnnouncement(`Removed ${skill.name || "skill"} from your skills.`);
    focusGroup("sg-selected");
  };

  const addManual = (e: FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    const result = addSkill(draft.skills, { name: newName, kind: newKind, source: "manual" }, newKey);
    if (!result.ok) {
      setAddError(result.reason);
      addInputRef.current?.focus();
      return;
    }
    edit((d) => ({ ...d, skills: result.skills }));
    setAnnouncement(`Added ${result.skills.at(-1)!.name} to your skills.`);
    setNewName("");
    setAddError(null);
    addInputRef.current?.focus();
  };

  const remove = (skill: SkillDraft) => {
    edit((d) => ({ ...d, skills: removeSkill(d.skills, skill.key) }));
    setAnnouncement(`Removed ${skill.name || "skill"} from your skills.`);
    addInputRef.current?.focus();
  };

  const patchSkill = (key: string, patch: Partial<Omit<SkillDraft, "key" | "id">>) =>
    edit((d) => ({ ...d, skills: updateSkill(d.skills, key, patch) }));

  // ---- Related skills: what usually goes with the skills already listed ----
  const skillNamesKey = mode === "edit" && draft ? draft.skills.map((s) => s.name.trim()).filter(Boolean).join("\n") : "";
  useEffect(() => {
    if (!skillNamesKey) {
      setRelated([]);
      return;
    }
    const controller = new AbortController();
    const t = setTimeout(() => {
      api
        .relatedSkills(skillNamesKey.split("\n"), controller.signal)
        .then((r) => setRelated(r.data.items))
        .catch(() => {
          // Optional help: if it cannot be fetched, keep what is shown and let the person carry on.
        });
    }, 300);
    return () => {
      clearTimeout(t);
      controller.abort();
    };
  }, [skillNamesKey]);

  const addRelated = (r: RelatedSkill) => {
    if (!draft) return;
    const result = addSkill(draft.skills, { name: r.name, kind: r.kind, source: "related" }, newKey);
    if (result.ok) {
      edit((d) => ({ ...d, skills: result.skills }));
      setRelated((list) => list.filter((x) => x.name !== r.name));
      setAnnouncement(`Added ${r.name} to your skills.`);
      focusGroup("sg-related");
    } else {
      setAnnouncement(result.reason);
      setFormMessages([result.reason]);
    }
  };

  // ---- View / edit ----
  const switchMode = (next: "view" | "edit") => {
    focusAfterMode.current = true;
    setMode(next);
  };
  useEffect(() => {
    if (!focusAfterMode.current) return;
    focusAfterMode.current = false;
    (mode === "view" ? editButtonRef.current : headingRef.current)?.focus();
  }, [mode]);

  const discardEdits = () => {
    if (!saved) return;
    setDraft(saved);
    setErrors(NO_ERRORS);
    setFormMessages([]);
    setRoleQuery(null);
    setRoleMatches(null);
    setNewName("");
    setAddError(null);
    setConfirmDiscard(false);
    setJustSaved(false);
    setAnnouncement("Changes discarded.");
    switchMode("view");
  };

  // What is to fix, each line a link to its box, on whichever tab holds it.
  const toFix = (): FormIssue[] => {
    const lines: FormIssue[] = [];
    for (const { field, label } of PERSON_FIELDS)
      if (errors[field]) lines.push({ id: `about-${field}`, label, message: errors[field]!, reveal: () => setPart("about") });
    for (const l of LINK_FIELDS)
      if (errors.links[l.field]) lines.push({ id: `link-${l.field}`, label: l.label, message: errors.links[l.field]!, reveal: () => setPart("about") });
    if (errors.targetRole) lines.push({ id: "target-role", label: "Job title", message: errors.targetRole, reveal: () => setPart("role") });
    for (const s of draft?.skills ?? []) {
      const row = errors.skills[s.key];
      const name = s.name.trim() || "new skill";
      if (row?.name) lines.push({ id: `${s.key}-name`, label: `Skill ${name}`, message: row.name, reveal: () => setPart("skills") });
      if (row?.years) lines.push({ id: `${s.key}-years`, label: `Years with ${name}`, message: row.years, reveal: () => setPart("skills") });
    }
    return lines;
  };
  const revealFirstProblem = () => setAttempt((n) => n + 1);
  const showSuggestions = () => {
    setSkillsView("suggest");
    setPart("skills");
    setTimeout(() => document.getElementById("suggest-heading")?.focus(), 0);
  };
  const choosePart = (next: Part, focus = false) => {
    setPart(next);
    if (focus) partRefs.current[next]?.focus();
  };
  const panel = (id: Part) => ({ role: "tabpanel" as const, id: `profile-panel-${id}`, "aria-labelledby": `profile-tab-${id}`, hidden: part !== id });

  // ---- Save ----
  const save = async () => {
    if (!draft || !etag || saving) return;
    const local = validate(draft);
    setErrors(local);
    setFormMessages([]);
    if (local.count > 0) {
      revealFirstProblem();
      return;
    }

    setSaving(true);
    try {
      const r = await api.saveProfile(toSaveBody(draft), etag);
      const next = fromDto(r.data);
      setDraft(next);
      setSaved(next);
      setBaseResume(r.data.baseResume);
      setProfile(r.data);
      snapshotRef.current = snapshot(next);
      setSavedSnapshot(snapshot(next));
      setEtag(r.etag);
      setJustSaved(true);
      if (!isEmptyProfile(next) || !hasNoRecords(r.data)) switchMode("view");
      setAnnouncement("Profile saved.");
    } catch (e) {
      if (e instanceof ApiError && e.status === 412) {
        setConflict(true);
        setAnnouncement("Not saved. Your profile was changed elsewhere.");
      } else if (e instanceof ApiError && e.status === 422) {
        const mapped = applyServerErrors(draft, e.errors);
        setErrors(mapped.errors);
        setFormMessages(mapped.other.length > 0 || mapped.errors.count > 0 ? mapped.other : [e.message]);
        if (mapped.errors.count > 0) revealFirstProblem();
      } else {
        setFormMessages([`Not saved. ${describeError(e)}`]);
        setAnnouncement(`Not saved. ${describeError(e)}`);
      }
    } finally {
      setSaving(false);
    }
  };

  const grouped = useMemo(() => {
    if (suggestions.kind !== "ready") return null;
    return KINDS.map((kind) => ({ kind, items: suggestions.data.skills.filter((s) => s.kind === kind) })).filter((g) => g.items.length > 0);
  }, [suggestions]);


  // ---- Jobs, projects and qualifications save on their own: the profile page follows what the server returns ----
  const changed = useCallback((dto: ProfileDto, newEtag: string | null) => {
    const server = fromDto(dto);
    const wasClean = !draftRef.current || snapshot(draftRef.current) === snapshotRef.current;
    setProfile(dto);
    if (newEtag) setEtag(newEtag);
    setBaseResume(dto.baseResume);
    setSaved(server);
    // Edits waiting on the About you, Target role or Skills parts are kept; which skills exist follows the server.
    setDraft((d) => (d && !wasClean ? mergeRecordChange(d, server, savedRef.current ?? undefined) : server));
    const snap = snapshot(server);
    snapshotRef.current = snap;
    setSavedSnapshot(snap);
    setConflict(false);
  }, []);

  const reload = useCallback(async () => {
    const r = await api.getProfile();
    changed(r.data, r.etag);
  }, [changed]);

  const formOpen = useCallback((key: string, open: boolean) => {
    setOpenForms((cur) => {
      if (cur.has(key) === open) return cur;
      const next = new Set(cur);
      if (open) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);

  /** A skill that went with a deleted job or project, put back as the person's own (same level, kind and years). */
  const addSkillBack = async (skill: ProfileSkillDto) => {
    if (!profile || !etag) return;
    const base = fromDto(profile);
    const result = addSkill(base.skills, { name: skill.name, kind: skill.kind, group: skill.group, source: "manual" }, newKey);
    if (!result.ok) throw new Error(result.reason);
    const skills = result.skills.map((s, i) =>
      i === result.skills.length - 1 ? { ...s, level: skill.level, years: skill.years === null ? "" : String(skill.years) } : s,
    );
    const r = await api.saveProfile(toSaveBody({ ...base, skills }), etag);
    changed(r.data, r.etag);
  };

  const applyRecords = async (body: ApplyImport) => {
    if (!etag) throw new Error("The profile has not loaded yet.");
    const r = await api.applyProfileImport(body, etag);
    changed(r.data, r.etag);
  };

  const addHandled = useCallback((n: number) => setAddRequest((r) => (r && r.n === n ? null : r)), []);
  const startAdd = (part: "experience") => {
    setPart(part);
    setAddRequest((r) => ({ part, n: (r?.n ?? 0) + 1 }));
  };
  const startFill = () => {
    setPart("resume");
    setFillToken((n) => n + 1);
  };

  // ---- Render ----
  if (load.kind !== "ready" || !draft || !profile) {
    return (
      <AppShell>
        <div className="page-head">
          <h1>Profile</h1>
        </div>
        {load.kind === "error" ? (
          <div className="notice error" role="alert">
            <div>
              <strong>Your profile could not be loaded.</strong>
              <p>{load.message}</p>
            </div>
            <div className="actions">
              <button type="button" className="btn btn-sm" onClick={() => setReloadToken((n) => n + 1)}>
                Try again
              </button>
            </div>
          </div>
        ) : (
          <div role="status" aria-busy="true" aria-label="Loading profile">
            <div className="skeleton" style={{ marginBottom: 10 }} />
            <div className="skeleton" />
          </div>
        )}
      </AppShell>
    );
  }

  const viewing = mode === "view";
  const formIsOpen = openForms.size > 0;
  const tops = topStrengthCount(draft.skills);
  const canCancel = saved !== null && (!isEmptyProfile(saved) || !hasNoRecords(profile));
  const status = saving ? "Saving…" : dirty ? "Unsaved changes" : justSaved ? "Saved" : "No unsaved changes";
  const serverSkill = (s: SkillDraft) => (s.id ? profile.skills.find((x) => x.id === s.id) : undefined);
  const isUntied = (s: SkillDraft) => (serverSkill(s)?.usedIn?.length ?? 0) === 0;
  const goExperience = () => choosePart("experience");

  const recordsCtx: RecordsContext = {
    profile,
    etag: etag ?? "",
    today,
    skillNames: Array.from(new Set([...draft.skills.map((s) => cleanName(s.name)), ...profile.skills.map((s) => s.name)])).filter(Boolean),
    changed,
    reload,
    announce: setAnnouncement,
    addSkillBack,
    fill: profile.baseResume ? startFill : null,
    formOpen,
    addRequest,
    addHandled,
    openTab: (tab) => choosePart(tab === "education" ? "education" : tab),
  };
  const staleBase = !hasNoRecords(profile) && baseResumeIsNewer(profile);
  const staleNotice = staleBase && (
    <div className="notice" role="status" data-testid="stale-base-resume">
      <div>
        <strong>Your base resume is newer than your profile.</strong>
        <p>Fill from my resume shows what it has that your profile does not. Nothing is deleted.</p>
      </div>
      <div className="actions">
        <button type="button" className="btn btn-sm" onClick={startFill}>
          Fill from my resume
        </button>
      </div>
    </div>
  );

  // Links are shown as facts; only web addresses become links.
  const linkFacts = (
    <dl className="facts" aria-label="Your links">
      {LINK_FIELDS.map((l) => {
        // Only the saved value is ever a link; an unsaved draft is never put in an href.
        const value = profile.links?.[l.field] ?? null;
        const href = safeHref(value);
        return (
          <div key={l.field}>
            <dt>{l.label}</dt>
            <dd>
              {value && href ? (
                <a href={href} target="_blank" rel="noopener noreferrer">
                  {value.replace(/^https?:\/\//, "")}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              ) : (
                <span className="muted">Not set</span>
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );

  // The skills, read-only: top strengths first, with the years from dates and where each was used.
  const viewGroups = groupForView(draft.skills)
    .map((g) => ({ ...g, skills: untiedOnly ? g.skills.filter(isUntied) : g.skills }))
    .filter((g) => g.skills.length > 0);
  const untiedFilter = draft.skills.length > 0 && (
    <label className="check prof-untied">
      <input type="checkbox" checked={untiedOnly} onChange={(e) => setUntiedOnly(e.target.checked)} />
      <span>Only skills not tied to a job or project ({draft.skills.filter(isUntied).length})</span>
    </label>
  );

  return (
    <AppShell back={viewing || !canCancel}>
      {viewing ? (
        <div className="page-head">
          <div>
            <h1>Profile</h1>
            <p className="muted">Resumes start from what is here.</p>
          </div>
          <div className="head-actions">
            <button
              ref={editButtonRef}
              type="button"
              className={`btn${formIsOpen ? "" : " btn-primary"}`}
              onClick={() => {
                setJustSaved(false);
                switchMode("edit");
              }}
            >
              Edit profile
            </button>
            {/* The two things people come to do most are one press from the top: fill from the saved resume, and add a job. */}
            {profile.baseResume && (
              <button type="button" className="btn" onClick={startFill} data-testid="profile-fill">
                Fill from my resume
              </button>
            )}
            <button type="button" className="btn" onClick={() => startAdd("experience")} data-testid="profile-add-experience">
              Add an experience
            </button>
          </div>
        </div>
      ) : (
        <div className="page-head">
          <div>
            {/* Editing a saved profile: the round arrow goes back to the profile view, asking first about unsaved edits just as Cancel does. */}
            {canCancel && !formIsOpen && (
              <button type="button" className="back-link" disabled={saving} title="Back to your profile" onClick={() => (dirty ? setConfirmDiscard(true) : discardEdits())}>
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M19 12H5" />
                  <path d="M11 6l-6 6 6 6" />
                </svg>
                <span className="sr-only">Back to your profile</span>
              </button>
            )}
            <h1 ref={headingRef} tabIndex={-1}>
              {canCancel ? "Edit profile" : "Profile"}
            </h1>
            <p className="muted">Resumes start from what is here.</p>
          </div>
        </div>
      )}

      {viewing && justSaved && (
        <div className="notice success profile-saved">
          <div>
            <strong>Profile saved.</strong>
          </div>
        </div>
      )}

      <div ref={formRef} className="profile">
        {/* At the top of the form, above the tabs, whichever tab the problem is on. */}
        {errors.count > 0 && (
          <FormErrorNotice title={fixTitle("Your profile is not saved yet.", toFix().length)} issues={toFix()} attempt={attempt} testId="profile-form-errors" />
        )}
        <Tabs
          label="Parts of your profile"
          tabs={PARTS.map((p) => ({ id: p.id, label: p.label, note: p.id === "skills" ? draft.skills.length : undefined }))}
          value={part}
          onChange={(id) => choosePart(id as Part)}
          tabRef={(id, el) => {
            partRefs.current[id as Part] = el;
          }}
          tabPrefix="profile-tab"
          panelPrefix="profile-panel"
        />

        {/* ---- About you, with the four links ---- */}
        <div {...panel("about")}>
          {viewing ? (
            <div className="profile-view">
              <section className="card" aria-labelledby="view-about-heading">
                <h2 id="view-about-heading">About you</h2>
                <dl className="facts">
                  {PERSON_FIELDS.map(({ field, label }) => (
                    <div key={field}>
                      <dt>{label}</dt>
                      <dd>{draft[field].trim() || <span className="muted">Not set</span>}</dd>
                    </div>
                  ))}
                </dl>
                <h3 className="sub-heading">Links</h3>
                {linkFacts}
              </section>
              <RecruiterDetails />
            </div>
          ) : (
            <section className="card" aria-labelledby="about-heading">
              <h2 id="about-heading">About you</h2>
              <div className="field-row three">
                {PERSON_FIELDS.map(({ field, label }) => (
                  <div className="field" key={field}>
                    <label htmlFor={`about-${field}`}>{label}</label>
                    <input
                      id={`about-${field}`}
                      className="input"
                      value={draft[field]}
                      maxLength={LIMITS.maxPersonText}
                      autoComplete={field === "fullName" ? "name" : field === "currentTitle" ? "organization-title" : "organization"}
                      aria-invalid={errors[field] ? true : undefined}
                      aria-describedby={errors[field] ? `about-${field}-error` : field === "currentClient" ? "about-client-hint" : undefined}
                      onChange={(e) => {
                        const value = e.target.value;
                        edit((d) => ({ ...d, [field]: value }));
                      }}
                    />
                    {field === "currentClient" && !errors[field] && (
                      <span id="about-client-hint" className="hint">
                        The company you work for now, or your employer.
                      </span>
                    )}
                    {errors[field] && (
                      <span id={`about-${field}-error`} className="field-msg error">
                        <span className="tag">Error:</span> {errors[field]}
                      </span>
                    )}
                  </div>
                ))}
              </div>
              <h3 className="sub-heading">Links</h3>
              <p className="hint">Each is optional. LinkedIn and GitHub must be on their own sites; leave one empty to leave it out.</p>
              <div className="field-row two">
                {LINK_FIELDS.map((l) => (
                  <div className="field" key={l.field}>
                    <label htmlFor={`link-${l.field}`}>{l.label}</label>
                    <input
                      id={`link-${l.field}`}
                      className="input"
                      inputMode="url"
                      autoComplete="url"
                      placeholder={l.placeholder}
                      value={draft.links[l.field]}
                      maxLength={400}
                      aria-invalid={errors.links[l.field] ? true : undefined}
                      aria-describedby={errors.links[l.field] ? `link-${l.field}-error` : undefined}
                      onChange={(e) => {
                        const value = e.target.value;
                        edit((d) => ({ ...d, links: { ...d.links, [l.field]: value } }));
                      }}
                    />
                    {errors.links[l.field] && (
                      <span id={`link-${l.field}-error`} className="field-msg error">
                        <span className="tag">Error:</span> {errors.links[l.field]}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* ---- Target role ---- */}
        <div {...panel("role")}>
          {viewing ? (
            <section className="card" aria-labelledby="view-role-heading">
              <h2 id="view-role-heading">Target role</h2>
              <dl className="facts">
                <div>
                  <dt>Job title</dt>
                  <dd>{draft.targetRole.trim() || <span className="muted">Not set</span>}</dd>
                </div>
                <div>
                  <dt>Seniority</dt>
                  <dd>{seniorityLabel(draft.seniority) || <span className="muted">Not set</span>}</dd>
                </div>
                <div>
                  <dt>Looking for</dt>
                  <dd>{JOB_TYPES.find((t) => t.value === (draft.jobType ?? "all"))?.label ?? "All"}</dd>
                </div>
                {draft.roleTitle && (
                  <div>
                    <dt>Role used for suggestions</dt>
                    <dd>{draft.roleTitle}</dd>
                  </div>
                )}
              </dl>
            </section>
          ) : (
        <section className="card" aria-labelledby="role-heading">
          <h2 id="role-heading">Target role</h2>
          <p className="hint">The position you are aiming for. It can differ from your current one.</p>
          <div className="field-row">
            <div className="field">
              <label htmlFor="target-role">Job title</label>
              <div className="combo">
                <input
                  id="target-role"
                  className="input"
                  role="combobox"
                  aria-expanded={roleListOpen}
                  aria-controls="role-listbox"
                  aria-autocomplete="list"
                  aria-activedescendant={activeRole >= 0 && roleOptions[activeRole] ? `role-option-${activeRole}` : undefined}
                  value={draft.targetRole}
                  maxLength={LIMITS.maxTargetRole}
                  autoComplete="off"
                  aria-invalid={errors.targetRole ? true : undefined}
                  aria-describedby="target-role-hint"
                  onChange={(e) => {
                    const value = e.target.value;
                    edit((d) => ({ ...d, targetRole: value }));
                    setRoleQuery(value);
                    setRoleOpen(true);
                    setActiveRole(-1);
                  }}
                  onKeyDown={onRoleKeyDown}
                  onBlur={() => {
                    setRoleOpen(false);
                    setActiveRole(-1);
                  }}
                />
                <div className="combo-popup" hidden={!roleListOpen}>
                  {roleSearchError ? (
                    <p className="combo-note field-msg error">
                      <span className="tag">Error:</span> Roles could not be searched. {roleSearchError}
                    </p>
                  ) : roleMatches === null ? (
                    <p className="combo-note">Searching roles…</p>
                  ) : roleMatches.length === 0 ? (
                    <p className="combo-note">No matching role. You can keep your own title and add skills by hand on the Skills tab.</p>
                  ) : (
                    <p className="combo-head" aria-hidden="true">
                      Matching roles
                    </p>
                  )}
                  <ul id="role-listbox" role="listbox" aria-label="Matching roles" aria-busy={searching} hidden={roleOptions.length === 0}>
                    {roleOptions.map((m, i) => (
                      <li
                        key={m.code}
                        id={`role-option-${i}`}
                        role="option"
                        aria-selected={i === activeRole}
                        // Keep focus in the input so choosing with the mouse does not close the list first.
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => chooseRole(m)}
                      >
                        <strong>
                          {highlightParts(m.matchedTitle ?? m.title, roleQuery ?? "").map((part, n) =>
                            part.hit ? <mark key={n}>{part.text}</mark> : <span key={n}>{part.text}</span>,
                          )}
                        </strong>{" "}
                        {m.matchedTitle && <span className="combo-sub">in {m.title}</span>}
                      </li>
                    ))}
                  </ul>
                  {roleOptions.length > 0 && (
                    <p className="combo-foot" aria-hidden="true">
                      <kbd>↑</kbd> <kbd>↓</kbd> to move · <kbd>Enter</kbd> to choose · <kbd>Esc</kbd> to close
                    </p>
                  )}
                </div>
              </div>
              <span id="target-role-hint" className="hint">
                Type a title and choose a role from the list to get skill suggestions.
              </span>
              {errors.targetRole && (
                <span className="field-msg error">
                  <span className="tag">Error:</span> {errors.targetRole}
                </span>
              )}
            </div>
            <div className="field">
              <label htmlFor="looking-for">Looking for</label>
              <select
                id="looking-for"
                className="select"
                value={draft.jobType ?? "all"}
                aria-describedby="looking-for-hint"
                onChange={(e) => {
                  const value = e.target.value as NonNullable<typeof draft.jobType>;
                  edit((d) => ({ ...d, jobType: value, jobTypeEdited: true }));
                }}
              >
                {JOB_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
              <span id="looking-for-hint" className="hint">
                Search jobs starts with this kind of job, and so does New for you on Home. All means no preference.
              </span>
            </div>
            <div className="field">
              <label htmlFor="seniority">
                Seniority <span className="optional">(optional)</span>
              </label>
              <select
                id="seniority"
                className="select"
                value={draft.seniority}
                onChange={(e) => {
                  const value = e.target.value;
                  edit((d) => ({ ...d, seniority: value }));
                }}
              >
                <option value="">Not set</option>
                {SENIORITIES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {draft.roleCode && (
            <p className="role-chosen">
              <span>
                Suggestions are for <strong>{draft.roleTitle ?? "the selected role"}</strong>.
              </span>
              <button type="button" className="btn btn-sm" onClick={showSuggestions}>
                See the suggested skills
              </button>
              <button type="button" className="btn btn-sm" onClick={clearRole}>
                Clear role
              </button>
            </p>
          )}
        </section>
          )}
        </div>

        {/* ---- Experience, Projects, Education and certifications: each entry saves on its own ---- */}
        <div {...panel("experience")}>
          {staleNotice}
          <ExperienceTab ctx={recordsCtx} />
        </div>
        <div {...panel("projects")}>
          {staleNotice}
          <ProjectsTab ctx={recordsCtx} />
        </div>
        <div {...panel("education")}>
          {staleNotice}
          <EducationTab ctx={recordsCtx} />
        </div>

        {/* ---- Skills: yours, and (editing) the suggestions beside them ---- */}
        <div {...panel("skills")}>
          {viewing ? (
            <section className="card" aria-labelledby="view-skills-heading">
              <h2 id="view-skills-heading">Skills</h2>
              {viewGroups.some((g) => g.skills.some((s) => learnLinkFor(s.name))) && (
                <p className="hint">A skill marked “Learn →” opens its lesson or course. More are linked as lessons are added.</p>
              )}
              {untiedFilter}
              {viewGroups.length === 0 ? (
                <p className="muted">{untiedOnly ? "Every skill is tied to a job or project." : "No skills yet. Choose Edit profile to add some."}</p>
              ) : (
                viewGroups.map((g) => (
                  <div key={g.title} className="skill-group">
                    <h3>
                      {g.title} <span className="muted">({g.skills.length})</span>
                    </h3>
                    <ul className="skill-labels" aria-label={g.title}>
                      {g.skills.map((s) => {
                        // A skill that Learn has a lesson or course for leads there; the others are plain until one is written.
                        const learn = learnLinkFor(s.name);
                        return (
                          <li key={s.key} className={`skill-label${s.topStrength ? " top" : ""}${learn ? " has-lesson" : ""}`}>
                            {learn ? (
                              <Link href={learn.href} className="skill-learn" title={learn.label}>
                                <strong>{s.name}</strong>
                                <span className="skill-learn-mark" aria-hidden="true">
                                  Learn →
                                </span>
                                <span className="sr-only"> ({learn.label})</span>
                              </Link>
                            ) : (
                              <strong>{s.name}</strong>
                            )}
                            <span className="skill-meta">{skillMeta(s)}</span>
                            <SkillWhere skill={serverSkill(s)} onAddWhere={goExperience} />
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))
              )}
            </section>
          ) : (
            <>
              <Segmented
                className="prof-switch prof-skills-switch"
                label="Your skills or suggestions"
                value={skillsView}
                onChange={(id) => setSkillsView(id as "mine" | "suggest")}
                options={[
                  { id: "mine", label: "Your skills" },
                  { id: "suggest", label: "Suggestions" },
                ]}
              />
              <div className="prof-skills-pane" hidden={skillsView !== "mine"}>
        <section className="card" aria-labelledby="skills-heading">
          <h2 id="skills-heading">Your skills</h2>
          {untiedFilter}
          <p className="hint" id="skills-summary">
            {draft.skills.length} {draft.skills.length === 1 ? "skill" : "skills"} · {tops} of {LIMITS.maxTopStrengths} top
            strengths marked
          </p>


          {draft.skills.length === 0 ? (
            <div className="empty">
              <h3>No skills yet</h3>
              <p className="muted">Choose a role on the Target role tab for suggestions, or add your skills one at a time.</p>
            </div>
          ) : (
            <>
              <div className="skill-head" aria-hidden="true">
                <span>Skill</span>
                <span>Level</span>
                <span>Years</span>
                <span>Top strength</span>
                <span />
              </div>
              <ul className="skill-list" aria-label="Your skills">
                {draft.skills.filter((s) => !untiedOnly || isUntied(s)).map((s) => {
                  const rowErrors = errors.skills[s.key];
                  const label = s.name.trim() || "new skill";
                  const topAllowed = canMarkTop(draft.skills, s.key);
                  return (
                    <li key={s.key} className="skill-row">
                      <div className="field">
                        <input
                          className="input"
                          id={`${s.key}-name`}
                          aria-label={`Name of ${label}`}
                          value={s.name}
                          maxLength={LIMITS.maxSkillName}
                          autoComplete="off"
                          aria-invalid={rowErrors?.name ? true : undefined}
                          aria-describedby={rowErrors?.name ? `${s.key}-name-error` : undefined}
                          onChange={(e) => patchSkill(s.key, { name: e.target.value })}
                        />
                        <span className="hint">{KIND_LABELS[s.kind]}</span>
                        {rowErrors?.name && (
                          <span id={`${s.key}-name-error`} className="field-msg error">
                            <span className="tag">Error:</span> {rowErrors.name}
                          </span>
                        )}
                      </div>
                      <select
                        className="select"
                        aria-label={`Level for ${label}`}
                        value={s.level}
                        onChange={(e) => patchSkill(s.key, { level: e.target.value as SkillLevel })}
                      >
                        {LEVELS.map((l) => (
                          <option key={l.value} value={l.value}>
                            {l.label}
                          </option>
                        ))}
                      </select>
                      <div className="field">
                        <input
                          className="input"
                          inputMode="numeric"
                          id={`${s.key}-years`}
                          aria-label={`Years of experience with ${label}`}
                          value={s.years}
                          maxLength={3}
                          autoComplete="off"
                          aria-invalid={rowErrors?.years ? true : undefined}
                          aria-describedby={rowErrors?.years ? `${s.key}-years-error` : undefined}
                          onChange={(e) => patchSkill(s.key, { years: e.target.value })}
                        />
                        {rowErrors?.years && (
                          <span id={`${s.key}-years-error`} className="field-msg error">
                            <span className="tag">Error:</span> {rowErrors.years}
                          </span>
                        )}
                      </div>
                      <label className="check">
                        <input
                          type="checkbox"
                          checked={s.topStrength}
                          disabled={!topAllowed}
                          aria-label={`${label} is a top strength`}
                          onChange={(e) => patchSkill(s.key, { topStrength: e.target.checked })}
                        />
                        <span aria-hidden="true">Top strength</span>
                      </label>
                      <button type="button" className="btn btn-sm" aria-label={`Remove ${label}`} onClick={() => remove(s)}>
                        Remove
                      </button>
                      <SkillWhere skill={serverSkill(s)} onAddWhere={goExperience} />
                    </li>
                  );
                })}
              </ul>
              {tops >= LIMITS.maxTopStrengths && (
                <p className="hint">
                  You have marked {LIMITS.maxTopStrengths} top strengths, the most allowed. Unmark one to choose another.
                </p>
              )}
            </>
          )}

          <form className="add-skill" onSubmit={addManual} noValidate>
            <div className="field grow">
              <label htmlFor="new-skill">Add a skill</label>
              <input
                id="new-skill"
                ref={addInputRef}
                className="input"
                value={newName}
                maxLength={LIMITS.maxSkillName}
                autoComplete="off"
                aria-invalid={addError ? true : undefined}
                aria-describedby={addError ? "new-skill-error" : undefined}
                onChange={(e) => {
                  setNewName(e.target.value);
                  setAddError(null);
                }}
              />
            </div>
            <div className="field">
              <label htmlFor="new-skill-kind">Type</label>
              <select id="new-skill-kind" className="select" value={newKind} onChange={(e) => setNewKind(e.target.value as SkillKind)}>
                {KINDS.map((k) => (
                  <option key={k} value={k}>
                    {KIND_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>
            <button type="submit" className="btn">
              Add skill
            </button>
            {addError && (
              <span id="new-skill-error" className="field-msg error full">
                <span className="tag">Error:</span> {addError}
              </span>
            )}
          </form>
        </section>
              </div>
              <div className="prof-skills-pane" hidden={skillsView !== "suggest"}>
        {(draft.skills.length > 0 || related.length > 0 || draft.roleCode) && (
          <section className="card" aria-labelledby="suggest-heading">
            <h2 id="suggest-heading" tabIndex={-1}>
              Suggested skills
            </h2>

            {draft.skills.length > 0 && (
              <fieldset id="sg-selected" className="plain chip-group">
                <legend>Selected ({draft.skills.length})</legend>
                <p className="hint">These are in your skills. Select one again to take it out.</p>
                <div className="chips">
                  {draft.skills.map((s) => (
                    <button key={s.key} type="button" className="chip" aria-pressed={true} onClick={() => deselect(s)}>
                      <span aria-hidden="true">✓</span> {s.name.trim() || "new skill"}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}

            {related.length > 0 && (
              <fieldset id="sg-related" className="plain chip-group">
                <legend>Goes with your skills</legend>
                <p className="hint">Often used together with what you have selected. Add only the ones you really know.</p>
                <div className="chips">
                  {related.map((r) => (
                    <button key={r.name} type="button" className="chip" aria-pressed={false} onClick={() => addRelated(r)}>
                      <span aria-hidden="true">+</span> {r.name}
                      <span className="chip-flag">{becauseLabel(r.because)}</span>
                    </button>
                  ))}
                </div>
              </fieldset>
            )}

            {draft.roleCode && suggestions.kind === "loading" && <p className="hint is-loading">Loading suggestions for the role…</p>}
            {draft.roleCode && suggestions.kind === "error" && (
              <div className="notice error" role="alert">
                <div>
                  <strong>Suggestions for the role could not be loaded.</strong>
                  <p>{suggestions.message}</p>
                </div>
                <div className="actions">
                  <button type="button" className="btn btn-sm" onClick={() => setSuggestionToken((n) => n + 1)}>
                    Try again
                  </button>
                </div>
              </div>
            )}
            {draft.roleCode && grouped && suggestions.kind === "ready" && (
              <>
                <h3 className="sub-heading">Common for {suggestions.data.title}</h3>
                <p className="hint">Common for the role, not a statement about you. You can rename a skill after adding it.</p>
                {grouped.map((g) => {
                  const isTech = g.kind === "technology";
                  const open = g.items.filter((s) => !hasSkill(draft.skills, s.name));
                  const visible = isTech && !showAllTech ? open.slice(0, COLLAPSED_TECH) : open;
                  if (open.length === 0) return null;
                  return (
                    <fieldset key={g.kind} id={`sg-role-${g.kind}`} className="plain chip-group">
                      <legend>{KIND_LABELS[g.kind]}</legend>
                      <div className="chips">
                        {visible.map((s) => (
                          <button key={s.name} type="button" className="chip" aria-pressed={false} onClick={() => addSuggestion(s)}>
                            <span aria-hidden="true">+</span> {s.name}
                            {s.inDemand && <span className="chip-flag">in demand</span>}
                          </button>
                        ))}
                      </div>
                      {isTech && open.length > COLLAPSED_TECH && (
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          aria-expanded={showAllTech}
                          onClick={() => setShowAllTech((v) => !v)}
                        >
                          {showAllTech ? "Show fewer" : `Show all ${open.length}`}
                        </button>
                      )}
                    </fieldset>
                  );
                })}
                <p className="hint attribution">
                  Role suggestions include information from the {suggestions.data.source} Database by the U.S. Department
                  of Labor, Employment and Training Administration (USDOL/ETA), used under the CC BY 4.0 license. O*NET®
                  is a trademark of USDOL/ETA. Career Studio has modified this information; USDOL/ETA has not approved,
                  endorsed, or tested these modifications.
                </p>
              </>
            )}
          </section>
        )}
        {!(draft.skills.length > 0 || related.length > 0 || draft.roleCode) && (
          <section className="card" aria-labelledby="suggest-empty-heading">
            <h2 id="suggest-empty-heading">Suggested skills</h2>
            <p className="muted">
              Choose a role on the Target role tab, or add a skill under Your skills, and the skills that usually go with it are suggested here.
            </p>
          </section>
        )}
              </div>
            </>
          )}
        </div>

        {/* ---- Resume: fill from the saved one, or read a new one ---- */}
        <div {...panel("resume")}>
          {viewing && (
            <section className="card" aria-labelledby="view-base-heading">
              <h2 id="view-base-heading">Base resume</h2>
              {baseResume ? (
                <p>
                  <Link href={`/me/resumes/${baseResume.id}/edit`}>{baseResume.name}</Link>{" "}
                  <span className="muted">· Tailored resumes are made as copies of this one; it is never changed.</span>
                </p>
              ) : (
                <p className="muted">None yet. Choose Edit profile and upload your resume to save your work history as the base for tailored resumes.</p>
              )}
              {baseResume && <OriginalFormat resumeId={baseResume.id} announce={setAnnouncement} />}
            </section>
          )}
          <FillCard
            ctx={recordsCtx}
            startToken={fillToken}
            editing={!viewing}
            upload={(showUpload) => (
              <ResumeImportCard
                bare
                showUpload={showUpload}
                draft={draft}
                announce={setAnnouncement}
                profile={profile}
                onBaseResume={(saved, newEtag) => {
                  // Saving the base resume changed the profile row, so later saves must carry its new ETag.
                  setBaseResume(saved);
                  if (newEtag) setEtag(newEtag);
                }}
                onApplyRecords={applyRecords}
                onApply={(merge) => {
                  edit(merge);
                  setErrors(NO_ERRORS);
                }}
              />
            )}
          />
          {viewing && (
            <p className="prof-quick-links">
              <Link href="/me/resumes">Your resumes</Link> <span aria-hidden="true">·</span> <Link href="/me/portfolio">Your portfolio</Link>
            </p>
          )}
        </div>

        {/* ---- Save: the About you, Target role and Skills form (each job, project or qualification saves on its own) ---- */}
        {!viewing && (part === "about" || part === "role" || part === "skills" || part === "resume" || dirty) && (
        <div className="save-bar">
          <div className="save-messages">
            {conflict && (
              <div className="notice error" role="alert">
                <div>
                  <strong>Your profile was changed elsewhere.</strong>
                  <p>Reloading shows the latest saved version and discards the edits on this page.</p>
                </div>
                <div className="actions">
                  <button type="button" className="btn btn-sm" onClick={() => setReloadToken((n) => n + 1)}>
                    Reload profile
                  </button>
                </div>
              </div>
            )}
            {formMessages.length > 0 && (
              <div className="notice error" role="alert">
                <div>
                  {formMessages.map((m) => (
                    <p key={m}>{m}</p>
                  ))}
                </div>
              </div>
            )}
          </div>
          <div className="save-actions">
            <span className={`save-status${dirty ? " dirty" : ""}`}>{status}</span>
            {canCancel && (
              <button type="button" className="btn" disabled={saving} onClick={() => (dirty ? setConfirmDiscard(true) : discardEdits())}>
                Cancel
              </button>
            )}
            <button type="button" className={`btn${formIsOpen ? "" : " btn-primary"}`} disabled={!dirty || saving || conflict} onClick={save}>
              Save profile
            </button>
          </div>
        </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmDiscard}
        title="Discard changes?"
        message="Your unsaved edits to the profile will be lost."
        confirmLabel="Discard changes"
        danger
        onConfirm={discardEdits}
        onClose={() => setConfirmDiscard(false)}
      />

      <div className="sr-only" role="status" aria-live="polite">
        {announcement}
      </div>
    </AppShell>
  );
}
