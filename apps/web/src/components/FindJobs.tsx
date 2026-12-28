"use client";

import Link from "next/link";
import { freshSaved, tailorFromListing } from "@/lib/tailorListing";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, useState, type FormEvent } from "react";
import { Segmented } from "./Tabs";
import { ApiError, api, describeError } from "@/lib/api";
import { problemOf } from "@/lib/formErrors";
import { POSTED, SEARCH_LIMITS, employmentLabel, keepListing, listingsAside, noteAside, postedAgo, savedJobFor, searchProblems, searchQuery, sortListings, tabCounts, toHandoff, inTab, JOB_TABS, type JobTab, type JobListing, type ListingOrder, type SearchProblems, type JobSearch, type JobSearchForm, type JobType, JOB_TYPES, postingOf, meaningNote } from "@/lib/jobSearch";
import { POSITION_LIMITS, type PositionSummary } from "@/lib/jobs";
import { takeSearchPress } from "@/lib/similarJobs";
import { installBackSignal, takeBackSignal } from "@/lib/backSignal";
import { AppShell } from "./AppShell";
import { JobsNav } from "./PlaceNav";
import { usePhone } from "./useWide";
import { Avatar } from "./Avatar";
import { SkillChips } from "./SkillChips";

type State =
  | { kind: "starting" }
  | { kind: "unavailable" }
  | { kind: "idle" }
  | { kind: "searching" }
  | { kind: "error"; message: string }
  | { kind: "results"; found: JobSearch };

/** How many matched skills a listing shows before "and N more". */
const SKILLS_SHOWN = 8;

// The page is for the latest jobs, so it opens on the past 24 hours; a longer period is one choice away.
const KIND_KEY = "careerstudio:find-jobs-kind";
const rememberedKind = (): JobType | null => {
  try {
    const v = window.sessionStorage.getItem(KIND_KEY);
    return JOB_TYPES.some((t) => t.value === v) ? (v as JobType) : null;
  } catch {
    return null;
  }
};

// The sort and the source tab are kept for the visit like the kind, so Back from a listing returns to the same view.
const ORDER_KEY = "careerstudio:find-jobs-order";
const TAB_KEY = "careerstudio:find-jobs-tab";
const remembered = <T extends string>(key: string, allowed: readonly T[]): T | null => {
  try {
    const v = window.sessionStorage.getItem(key);
    return allowed.includes(v as T) ? (v as T) : null;
  } catch {
    return null;
  }
};
// Set when a listing is opened from the results; read once on the next arrival, so only Back from a listing brings the chosen source tab back.
const LEFT_KEY = "careerstudio:find-jobs-left";
installBackSignal();
/** A listing was opened from here and the person has since come back the way Back works (not by the menu or a link). Both markers are used up. */
const cameBack = (): boolean => {
  let left = false;
  try {
    left = window.sessionStorage.getItem(LEFT_KEY) === "1";
    window.sessionStorage.removeItem(LEFT_KEY);
  } catch {
    left = false;
  }
  return takeBackSignal() && left;
};
// The results this tab last got, kept in this tab only, so Back from a listing shows the same list (and its sort, tab and place) without asking again.
// Written only by a search this tab ran, never from the address. The server's own cache lasts three hours and does not cover every part of an
// answer, so it is not relied on for Back.
const LAST_KEY = "careerstudio:find-jobs-last";
const SCROLL_KEY = "careerstudio:find-jobs-scroll";
const saveLast = (form: JobSearchForm, found: JobSearch, fresh: boolean) => {
  try {
    window.sessionStorage.setItem(LAST_KEY, JSON.stringify({ form, found }));
    // Only a new search starts the set-aside jobs afresh; turning the page keeps them.
    if (fresh) noteAside(null);
  } catch {
    // Too big or not allowed: Back then fills the box and waits for Search.
  }
};
const loadLast = (): { form: JobSearchForm; found: JobSearch; y: number } | null => {
  try {
    const v = JSON.parse(window.sessionStorage.getItem(LAST_KEY) ?? "null") as { form?: JobSearchForm; found?: JobSearch } | null;
    if (!v?.form || !v.found || !Array.isArray(v.found.items)) return null;
    const aside = listingsAside();
    return { form: v.form, found: { ...v.found, items: v.found.items.filter((j) => !aside.includes(j.id)) }, y: Number(window.sessionStorage.getItem(SCROLL_KEY)) || 0 };
  } catch {
    return null;
  }
};
const remember = (key: string, value: string) => {
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // Not kept: the choice still works for this visit.
  }
};

const EMPTY: JobSearchForm = { keywords: "", skills: "", location: "", remote: false, posted: "today" };

/**
 * Finding jobs: the latest listings for the role and place in the person's profile, a search of their own, and
 * for each listing a way straight into tailoring a resume for it. Listings come from a service outside the
 * app and are shown as plain text.
 */
/** `embedded` is the search inside the Jobs sheet: no page shell and no page heading (the sheet has its own). */
export function FindJobs({ embedded = false, framed = false }: { embedded?: boolean; /** The page around it already has the AppShell. */ framed?: boolean } = {}) {
  const router = useRouter();
  const [form, setForm] = useState<JobSearchForm>(EMPTY);
  const [problems, setProblems] = useState<SearchProblems>({});
  const [state, setState] = useState<State>({ kind: "starting" });
  const [left, setLeft] = useState<number | null>(null);
  const [noSkills, setNoSkills] = useState(false);
  // The skills the profile put in the skills field, so the page can say where they came from while they are still there.
  const [fromProfile, setFromProfile] = useState("");
  const [order, setOrder] = useState<ListingOrder>("recent");
  const [tab, setTab] = useState<JobTab>("all");
  const restoreTab = useRef<JobTab | null>(null);
  // The kind of job: the profile's "Looking for" to begin with, then whatever was chosen here (kept for this browser session).
  const [kind, setKind] = useState<JobType>("all");
  const preferred = useRef<JobType>("all");
  const [said, setSaid] = useState("");
  // The jobs already kept, so a listing that is one of them leads to its own preparation and is not kept twice.
  const [saved, setSaved] = useState<PositionSummary[]>([]);
  const [preparing, setPreparing] = useState<string | null>(null);
  const [prepProblem, setPrepProblem] = useState<{ id: string; text: string; href?: string | null; needsProfile?: boolean } | null>(null);
  // Applying happens on the employer's page, in another tab. Coming back, the person is asked whether they did,
  // so that the job can be kept as applied for: asked: the listing; done: the job it became under My jobs.
  const [applied, setApplied] = useState<{ id: string; state: "asked" | "saving" | "done" | "failed"; job?: string; text?: string } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    api
      .listPositions(controller.signal)
      .then((r) => setSaved(r.data.items))
      .catch(() => undefined);
    return () => controller.abort();
  }, []);
  // Listings whose description is open (the toggle in the last row of each card).
  const [openJobs, setOpenJobs] = useState<string[]>([]);
  const toggleJob = (id: string) => setOpenJobs((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]));
  // Opening a listing from here: remembered, so that Back (the arrow or the browser's) finds the results as they were.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const link = (e.target as Element | null)?.closest?.('a[href^="/jobs/search/"]') as HTMLAnchorElement | null;
      // A plain press that opens it here; one that opens a new tab or window leaves this page as it is.
      if (link && e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey && link.target !== "_blank") {
        remember(LEFT_KEY, "1");
        remember(SCROLL_KEY, String(Math.round(window.scrollY)));
      }
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
  // Back from a listing: the place the list was scrolled to, put back once the list is drawn.
  const pendingScroll = useRef<number | null>(null);
  useEffect(() => {
    if (state.kind !== "results" || pendingScroll.current === null) return;
    const y = pendingScroll.current;
    pendingScroll.current = null;
    requestAnimationFrame(() => window.scrollTo(0, y));
  }, [state]);
  const keywordsRef = useRef<HTMLInputElement>(null);
  const skillsRef = useRef<HTMLInputElement>(null);
  const locationRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLHeadingElement>(null);
  const request = useRef<AbortController | null>(null);
  // After a search the person asked for, keyboard focus goes to the results once they are on the page.
  const focusResults = useRef(false);
  useEffect(() => {
    if (state.kind === "results" && focusResults.current) {
      focusResults.current = false;
      resultsRef.current?.focus();
    }
  }, [state]);

  const run = async (wanted: JobSearchForm, page: number, focus: boolean, paging = false) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setState({ kind: "searching" });
    // A new search shows every source again, and that is what is kept; only Back from a listing restores the tab that was chosen.
    const shown = restoreTab.current ?? "all";
    setTab(shown);
    remember(TAB_KEY, shown);
    restoreTab.current = null;
    setSaid("Searching…");
    try {
      const r = await api.searchJobs(searchQuery(wanted, page), controller.signal);
      if (controller.signal.aborted) return;
      if (!r.data.configured) return setState({ kind: "unavailable" });
      setLeft(r.data.searchesLeftToday);
      setState({ kind: "results", found: r.data });
      saveLast(wanted, r.data, !paging);
      // With jobs found, focus moves to the "N jobs" heading, which says the same; the status speaks only when there is nothing to focus.
      setSaid(r.data.items.length === 0 ? "No jobs found." : "");
      focusResults.current = focus;
    } catch (e) {
      if (controller.signal.aborted) return;
      const message = problemOf(e, { keywords: "Job title or skills", skills: "Skills", location: "Place" });
      setState({ kind: "error", message });
      setSaid(`The search did not work. ${message}`);
    }
  };

  // Starts with the latest jobs for the role and place in the profile, when it has a role.
  useEffect(() => {
    const controller = new AbortController();
    api
      .getJobSearchDefaults(controller.signal)
      .then((r) => {
        if (!r.data.configured) return setState({ kind: "unavailable" });
        setLeft(r.data.searchesLeftToday);
        setNoSkills(r.data.skills === 0);
        setFromProfile(r.data.skillWords ?? "");
        preferred.current = r.data.jobType ?? "all";
        const chosen = rememberedKind() ?? preferred.current;
        setOrder(remembered<ListingOrder>(ORDER_KEY, ["recent", "skills"]) ?? "recent");
        // "Search for (title)" pressed in the app comes first: it is a new search, never a return.
        const asked = new URLSearchParams(window.location.search).get("keywords");
        const fromLink = asked === null ? "" : asked.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, SEARCH_LIMITS.keywords).trim();
        const linkOk = fromLink.length >= 2 && !new URLSearchParams(window.location.search).get("job");
        const pressed = linkOk && takeSearchPress(fromLink);
        const comeBack = cameBack();
        const back = comeBack && !pressed;
        restoreTab.current = back ? remembered<JobTab>(TAB_KEY, JOB_TABS.map((t) => t.value)) : null;
        setKind(chosen);
        // The server uses the profile's choice when none is sent, so only a different one is asked for.
        const first: JobSearchForm = { ...EMPTY, keywords: r.data.keywords ?? "", skills: r.data.skillWords ?? "", location: r.data.location ?? "", ...(chosen !== preferred.current ? { type: chosen } : {}) };
        setForm(first);
        // Back from a listing: the list this tab had, with its words, sort and tab; no search is made.
        const last = back ? loadLast() : null;
        if (last) {
          setForm(last.form);
          setState({ kind: "results", found: last.found });
          setTab(restoreTab.current ?? "all");
          restoreTab.current = null;
          pendingScroll.current = last.y;
          return;
        }
        // /jobs/search?keywords=<title> (from "Jobs like this one") searches for that title alone. The text is only ever
        // shown as text: trimmed, stripped of control characters and cut to the box's own limit.
        if (linkOk) {
          const linked: JobSearchForm = { ...EMPTY, keywords: fromLink, ...(chosen !== preferred.current ? { type: chosen } : {}) };
          setForm(linked);
          // A link searches by itself only when it was pressed inside the app (a one-time marker, not the address): typed, bookmarked, opened from
          // outside, reloaded or come back to, it fills the box and waits for Search, so no link can use up someone's searches.
          // With no searches left, the form is filled and the person presses Search.
          if (!pressed || r.data.searchesLeftToday === 0) {
            restoreTab.current = null;
            setState({ kind: "idle" });
          }
          else void run(linked, 1, false);
          return;
        }
        const normal = () => {
          if (first.keywords.trim().length >= 2 || first.skills.trim().length >= 2) void run(first, 1, false);
          else {
            restoreTab.current = null;
            setState({ kind: "idle" });
          }
        };
        // /find-jobs?job=<id> is the old address of a listing's own page.
        const wanted = new URLSearchParams(window.location.search).get("job");
        if (wanted) return router.replace(`/jobs/search/${encodeURIComponent(wanted)}`);
        normal();
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setState({ kind: "error", message: describeError(e) });
      });
    return () => {
      controller.abort();
      request.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const chooseKind = (next: JobType) => {
    if (next === kind || state.kind === "searching") return;
    setKind(next);
    try {
      window.sessionStorage.setItem(KIND_KEY, next);
    } catch {
      // Not kept: the choice still works for this visit.
    }
    const wanted: JobSearchForm = { ...form, type: next === preferred.current ? undefined : next };
    setForm(wanted);
    void run(wanted, 1, false);
  };

  // On a phone, once a search has answered, the filled-in search folds to one line ("Backend Engineer · Chicago · Past 24 hours", Change): the fields
  // are all still there behind Change, and the skills and keywords behind a link of their own.
  const phone = usePhone();
  const [changing, setChanging] = useState(false);
  const [showSkills, setShowSkills] = useState(false);
  const folded = phone && state.kind === "results" && !changing;
  const skillsFolded = phone && !showSkills && !problems.skills;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setChanging(false);
    const found = searchProblems(form);
    setProblems(found);
    if (found.keywords) return keywordsRef.current?.focus();
    if (found.skills) return skillsRef.current?.focus();
    if (found.location) return locationRef.current?.focus();
    void run(form, 1, true);
  };

  /** One step: the job and its proposed changes are made together, and the person lands on the job's Tailor tab (Sprint 03). */
  const tailoringRef = useRef(false);
  const tailor = async (job: JobListing) => {
    // A ref, not state: a second click in the same moment must not start a second call.
    if (preparing || tailoringRef.current) return;
    tailoringRef.current = true;
    setPrepProblem(null);
    setPreparing(job.id);
    const outcome = await tailorFromListing(job, saved);
    if (outcome.kind === "go") return router.push(outcome.href);
    tailoringRef.current = false;
    setPrepProblem({ id: job.id, text: outcome.text, href: outcome.keptHref, needsProfile: outcome.needsProfile });
    setPreparing(null);
  };

  /**
   * Interview preparation belongs to a job that is kept. A listing that is already one of the person's jobs goes
   * to that job: to the preparation it has, or to make one if it has none. Any other listing is kept first.
   */
  const prepareFor = async (job: JobListing) => {
    if (preparing) return;
    setPrepProblem(null);
    setPreparing(job.id);
    const kept = savedJobFor(job, await freshSaved(saved));
    setPreparing(null);
    if (kept) return router.push(`/jobs/${kept.id}${kept.hasPrep ? "" : "?prepare=1"}#prepare`);
    const listing = toHandoff(job);
    if (listing.description.trim().length < POSITION_LIMITS.minDescription)
      return setPrepProblem({ id: job.id, text: "This listing says too little to prepare from. Open the listing, and paste its full description on My jobs." });
    setPreparing(job.id);
    try {
      const r = await api.createPosition({ title: listing.title.trim(), clientName: listing.clientName.trim() || null, description: listing.description.trim(), keywords: [], notes: null, ...postingOf(job) });
      router.push(`/jobs/${r.data.id}?prepare=1#prepare`);
    } catch (e) {
      setPrepProblem({ id: job.id, text: `The job could not be kept, so nothing was prepared. ${describeError(e)}` });
      setPreparing(null);
    }
  };

  const markApplied = async (job: JobListing) => {
    setApplied({ id: job.id, state: "saving" });
    try {
      let kept = savedJobFor(job, saved);
      if (!kept) {
        const listing = toHandoff(job);
        // A job is kept with its description; a listing that hardly has one is kept with what it does say.
        const description = listing.description.trim().length >= POSITION_LIMITS.minDescription ? listing.description.trim() : `${listing.title} at ${listing.clientName || "the employer"}. ${listing.description.trim()} The listing gave no fuller description.`;
        const r = await api.createPosition({ title: listing.title.trim(), clientName: listing.clientName.trim() || null, description, keywords: [], notes: null, ...postingOf(job) });
        kept = { ...r.data, analysis: null } as unknown as PositionSummary;
        setSaved((s) => [...s, kept!]);
      }
      await api.setStage(kept.id, "applied");
      setApplied({ id: job.id, state: "done", job: kept.id });
    } catch (e) {
      setApplied({ id: job.id, state: "failed", text: describeError(e) });
    }
  };

  const results = state.kind === "results" ? state.found : null;
  const counts = results ? tabCounts(results.items) : null;
  const shown = results ? sortListings(results.items.filter((job) => inTab(job, tab)), order) : [];
  const busy = state.kind === "searching" || state.kind === "starting";

  // The sort, the kind and the source: in the results on a wide screen, behind one "Sort and filter" on a phone (every one of them is still there).
  const sortEl =
    results && results.skillsCompared > 0 && results.items.length > 1 ? (
      <div className="find-sort">
        <label htmlFor="find-sort">Sort by</label>
        <select id="find-sort" className="input" value={order} onChange={(e) => {
            setOrder(e.target.value as ListingOrder);
            remember(ORDER_KEY, e.target.value);
          }}>
          <option value="recent">Most recent</option>
          <option value="skills">Best match for my skills</option>
        </select>
      </div>
    ) : null;
  const countEl = results ? (
    <p className="hint find-count">
      {results.fromKept && results.fetchedAt ? `Fetched ${postedAgo(results.fetchedAt)}. ` : ""}
      {left !== null && `${left} new ${left === 1 ? "search" : "searches"} left today.`}
    </p>
  ) : null;
  const kindsEl = results ? (
    <div className="find-kinds">
      <p className="small-h" aria-hidden="true">
        Kind of job
      </p>
      {phone ? (
        <select className="input find-kind-select" aria-label="Kind of job" value={kind} onChange={(e) => chooseKind(e.target.value as JobType)}>
          {JOB_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
              {results.typeCounts ? ` (${results.typeCounts[t.value] ?? 0})` : ""}
            </option>
          ))}
        </select>
      ) : (
        <Segmented
          label="Kind of job"
          options={JOB_TYPES.map((t) => ({
            id: t.value,
            label: (
              <>
                {t.label}
                {results.typeCounts && <span className="find-tab-count"> {results.typeCounts[t.value] ?? 0}</span>}
              </>
            ),
          }))}
          value={kind}
          onChange={(id) => chooseKind(id as JobType)}
        />
      )}
    </div>
  ) : null;
  const tabsEl =
    results && results.items.length > 0 && counts ? (
      <div className="find-tabs">
        <p className="small-h" aria-hidden="true">
          Show jobs from
        </p>
        <Segmented
          label="Show jobs from"
          options={JOB_TABS.map((t) => ({
            id: t.value,
            label: (
              <>
                {t.label} <span className="find-tab-count">{counts[t.value]}</span>
              </>
            ),
          }))}
          value={tab}
          onChange={(id) => {
            setTab(id as JobTab);
            remember(TAB_KEY, id);
          }}
        />
      </div>
    ) : null;

  // What is on, in words, while "Sort and filter" is closed: a filtered or re-sorted list is not read as the whole one.
  const on = [
    // Only the controls that are drawn: a setting whose control is not there is not in force, so the label does not name it.
    kindsEl && kind !== "all" ? JOB_TYPES.find((t) => t.value === kind)?.label : null,
    tabsEl && tab !== "all" ? JOB_TABS.find((t) => t.value === tab)?.label : null,
    sortEl && order !== "recent" ? "Best match for my skills" : null,
  ].filter(Boolean);
  const refineLabel = on.length > 0 ? `Sort and filter: ${on.join(", ")}` : "Sort and filter";

  const Shell = embedded || framed ? Fragment : AppShell;
  return (
    <Shell>
      {!embedded && <JobsNav />}
      {!embedded && (
        <div className="page-head">
          <div>
            <h1>Search jobs</h1>
            <p className="muted">Tailor your resume to a listing.</p>
          </div>
        </div>
      )}

      {state.kind === "unavailable" ? (
        <div className="notice">
          <div>
            <strong>Job search is not set up on this copy</strong>
            <p className="muted">
              It needs a key for the job listings service. You can still <Link href="/jobs#tailor">paste any job description under My jobs</Link>.
            </p>
          </div>
        </div>
      ) : (
        <>
          {folded && (
            <div className="card find-summary" role="group" aria-label="Your search">
              <p>
                {[form.keywords.trim() || "Any job", form.remote ? "Remote" : form.location.trim() || null, POSTED.find((p) => p.value === form.posted)?.label.replace("Past ", "")].filter(Boolean).join(" · ")}
              </p>
              <button
                type="button"
                className="btn btn-sm"
                aria-expanded={false}
                aria-label="Change the search"
                onClick={() => {
                  setChanging(true);
                  setTimeout(() => keywordsRef.current?.focus(), 0);
                }}
              >
                Change
              </button>
            </div>
          )}
          <form className="card find-form" onSubmit={submit} noValidate role="search" aria-label="Search jobs" data-folded={folded ? "true" : undefined}>
            <div className="field grow">
              <label htmlFor="find-keywords">Job title</label>
              <input
                ref={keywordsRef}
                id="find-keywords"
                className="input"
                maxLength={SEARCH_LIMITS.keywords}
                value={form.keywords}
                onChange={(e) => {
                  setForm((f) => ({ ...f, keywords: e.target.value }));
                  setProblems((p) => ({ ...p, keywords: undefined }));
                }}
                aria-invalid={problems.keywords ? true : undefined}
                aria-describedby={problems.keywords ? "find-keywords-error" : undefined}
              />
              {problems.keywords && (
                <span id="find-keywords-error" className="field-msg error">
                  <span className="tag">Error:</span> {problems.keywords}
                </span>
              )}
            </div>
            {skillsFolded && (
              <button type="button" className="link-btn find-skills-link" aria-expanded={false} aria-controls="find-skills" onClick={() => setShowSkills(true)}>
                Skills and keywords{form.skills.trim() ? ` (${form.skills.trim()})` : ""}
              </button>
            )}
            <div className="field grow" hidden={skillsFolded}>
              <label htmlFor="find-skills">
                Skills or keywords <span className="optional">(optional)</span>
              </label>
              <input
                ref={skillsRef}
                id="find-skills"
                className="input"
                maxLength={SEARCH_LIMITS.skills}
                placeholder="C#, SQL Server"
                value={form.skills}
                onChange={(e) => {
                  setForm((f) => ({ ...f, skills: e.target.value }));
                  setProblems((p) => ({ ...p, skills: undefined, keywords: undefined }));
                }}
                aria-invalid={problems.skills ? true : undefined}
                aria-describedby={problems.skills ? "find-skills-error" : fromProfile && form.skills === fromProfile ? "find-skills-note" : undefined}
              />
              {problems.skills && (
                <span id="find-skills-error" className="field-msg error">
                  <span className="tag">Error:</span> {problems.skills}
                </span>
              )}
            </div>
            <div className="field grow">
              <label htmlFor="find-location">
                Location <span className="optional">(optional)</span>
              </label>
              <input
                ref={locationRef}
                id="find-location"
                className="input"
                maxLength={SEARCH_LIMITS.location}
                placeholder="City, state"
                value={form.location}
                onChange={(e) => {
                  setForm((f) => ({ ...f, location: e.target.value }));
                  setProblems((p) => ({ ...p, location: undefined }));
                }}
                aria-invalid={problems.location ? true : undefined}
                aria-describedby={problems.location ? "find-location-error" : undefined}
              />
              {problems.location && (
                <span id="find-location-error" className="field-msg error">
                  <span className="tag">Error:</span> {problems.location}
                </span>
              )}
            </div>
            <div className="field">
              <label htmlFor="find-posted">Posted</label>
              <select id="find-posted" className="input" value={form.posted} onChange={(e) => setForm((f) => ({ ...f, posted: e.target.value as JobSearchForm["posted"] }))}>
                {POSTED.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <label className="choice find-remote">
              <input type="checkbox" checked={form.remote} onChange={(e) => setForm((f) => ({ ...f, remote: e.target.checked }))} />
              <span>Remote only</span>
            </label>
            {/* Filled until there are results: then the first job's button is the one filled, and Search is outlined. */}
            <button type="submit" className={`btn${results && results.items.length > 0 ? "" : " btn-ink"}`} disabled={busy} aria-busy={busy}>
              {busy ? "Searching…" : "Search"}
            </button>
          </form>

          {fromProfile && form.skills === fromProfile && !folded && !skillsFolded && (
            <p id="find-skills-note" className="hint find-note">
              The skills are the strongest ones in your profile. Change or clear them to search for anything else.
            </p>
          )}

          <p className="sr-only" role="status">
            {said}
          </p>

          {state.kind === "idle" && (
            <p className="muted find-note">Enter a job title or some skills to see the latest listings. Add a target role and your skills to your profile and this page opens with jobs that fit them.</p>
          )}
          {noSkills && state.kind === "results" && (
            <p className="hint find-note">
              Your profile has no skills yet. <Link href="/me/profile">Add your skills</Link> and the listings that name most of them come first.
            </p>
          )}
          {state.kind === "error" && (
            <div className="notice error" role="alert">
              <div>
                <strong>The search did not work.</strong>
                <p>{state.message}</p>
              </div>
            </div>
          )}
          {busy && (
            <div role="status" aria-busy="true" aria-label="Searching jobs">
              <div className="skeleton" />
              <div className="skeleton" />
            </div>
          )}

          {results && (
            <section aria-labelledby="find-results">
              <div className="find-results-head">
                <h2 id="find-results" ref={resultsRef} tabIndex={-1}>
                  {results.items.length === 0 ? "No jobs found" : `${results.items.length} ${results.items.length === 1 ? "job" : "jobs"}${results.page > 1 ? `, page ${results.page}` : ""}`}
                </h2>
                {!phone && sortEl}
                {!phone && countEl}
              </div>
              {results.note && (
                <p className="notice warning" role="note" data-testid="search-note">
                  {results.note.text}
                </p>
              )}
              {(() => {
                // An employer's job stays open for weeks, so a search for the past day shows few of them. Say how
                // many are open in all, and offer them in one press.
                const open = results.employerJobsOpen ?? 0;
                const seen = results.items.filter((j) => j.fromEmployer).length;
                if (results.page !== 1 || form.posted === "all" || open <= seen) return null;
                const period = POSTED.find((p) => p.value === form.posted)?.label.toLowerCase() ?? "this period";
                return (
                  <div className="notice find-more-open" role="note">
                    <div>
                      <strong>
                        {open.toLocaleString("en-US")} open {open === 1 ? "job" : "jobs"} like this on employers’ own sites
                      </strong>
                      <p>
                        {seen === 0 ? "None of them was" : `Only ${seen} ${seen === 1 ? "was" : "were"}`} posted in the {period}. Employers leave a job up for weeks while it is still open.
                      </p>
                    </div>
                    <div className="actions">
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busy}
                        onClick={() => {
                          const wider = { ...form, posted: "all" as const };
                          setForm(wider);
                          void run(wider, 1, true);
                        }}
                      >
                        {open > 100 ? "Show the newest 100" : `Show all ${open}`}
                      </button>
                    </div>
                  </div>
                );
              })()}
              {phone ? (
                <details className="find-refine" data-testid="find-refine">
                  <summary>{refineLabel}</summary>
                  {sortEl}
                  {kindsEl}
                  {tabsEl}
                  {countEl}
                </details>
              ) : (
                <>
                  {kindsEl}
                  {tabsEl}
                </>
              )}
              {results.items.length > 0 && shown.length === 0 && (
                <p className="muted" role="status">
                  None of these {results.items.length} listings {tab === "vendor" ? "are from a prime vendor or staffing firm the app recognizes" : tab === "government" ? "are from a state or other public body" : tab === "direct" ? "are full-time jobs posted by the employer itself" : `were found on ${JOB_TABS.find((t) => t.value === tab)?.label}`}. Try the next page or a longer period.
                </p>
              )}
              {results.items.length === 0 ? (
                <p className="muted">Try a longer period under “Posted”, fewer or different words, or a wider place.</p>
              ) : (
                <ul className="find-list" aria-label="Jobs found">
                  {shown.map((job, index) => {
                    const facts = [job.company, job.remote ? (job.location ? `${job.location} · Remote` : "Remote") : job.location, employmentLabel(job.employmentType), job.salary].filter(Boolean);
                    const when = postedAgo(job.postedAt);
                    // Jobs found by meaning follow the exact ones as a group of their own, under a heading.
                    const startsSimilar = job.foundByMeaning === true && !shown[index - 1]?.foundByMeaning;
                    return (
                      <Fragment key={job.id}>
                      {startsSimilar && (
                        <li className="find-group">
                          <h3>Similar roles</h3>
                          <p className="muted">Close in meaning to what you typed, though the title uses other words.</p>
                        </li>
                      )}
                      <li className="card find-job is-row">
                        <Avatar name={job.company ?? job.title} tone="sky" />
                        <div className="find-title">
                          <h3>
                            <Link className="row-main" href={`/jobs/search/${encodeURIComponent(job.id)}`} onClick={() => keepListing(job)}>
                              {job.title}
                            </Link>
                          </h3>
                          {job.fromEmployer && <p className="find-direct">Direct from the employer</p>}
                          {meaningNote(job) && <p className="find-direct">{meaningNote(job)}</p>}
                        </div>
                        {(job.contacts ?? 0) > 0 && (
                          <p className="find-contact">
                            {job.contacts === 1 ? "A recruiter is named on this job" : `${job.contacts} contacts are named on this job`}: keep it to see {job.contacts === 1 ? "who" : "them"} under its Recruiters tab.
                          </p>
                        )}
                        <div className="find-meta">
                        {facts.length > 0 && (
                          <p className="find-facts">
                            {facts.map((fact, i) => (
                              <span key={i} className={fact === job.salary ? "find-pay" : undefined}>
                                {i > 0 ? " · " : ""}
                                {fact === job.salary ? <span className="pay-pill">{fact}</span> : fact === job.company ? <span className="co-name">{fact}</span> : fact}
                              </span>
                            ))}
                          </p>
                        )}
                        <p className="hint">
                          {when ? `Posted ${when}` : "Posting date not given"}
                          {job.sources.length > 0 ? ` · on ${job.sources.slice(0, 5).join(", ")}${job.sources.length > 5 ? ` and ${job.sources.length - 5} more` : ""}` : job.source ? ` · via ${job.source}` : ""}
                        </p>
                        </div>
                        {results.skillsCompared > 0 &&
                          (job.matchedSkills.length > 0 ? (
                            <div className="find-skill-row">
                              <span className="find-skills-label" id={`find-skills-${index}`}>
                                Names {job.matchedSkills.length} of your skills
                                {job.matchedTopStrengths > 0 && `, ${job.matchedTopStrengths} top ${job.matchedTopStrengths === 1 ? "strength" : "strengths"}`}
                              </span>
                              <SkillChips skills={job.matchedSkills} shown={SKILLS_SHOWN} labelledBy={`find-skills-${index}`} />
                            </div>
                          ) : (
                            <p className="hint">Names none of the skills in your profile.</p>
                          ))}
                        <div className="reply-actions">
                          <button type="button" className="btn btn-sm btn-quiet find-toggle" aria-label={`Job description for ${job.title}`} aria-expanded={openJobs.includes(job.id)} aria-controls={`find-desc-${job.id}`} onClick={() => toggleJob(job.id)}>
                            Job description
                            <span aria-hidden="true">{openJobs.includes(job.id) ? "▴" : "▾"}</span>
                          </button>
                          {/* One filled button on the screen: the first listing's; the others are plain. */}
                          <button type="button" className={`btn btn-sm${index === 0 ? " btn-primary" : ""}`} onClick={() => void tailor(job)} disabled={preparing !== null} aria-busy={preparing === job.id} aria-label={`${preparing === job.id ? "Making the changes…" : "Tailor my resume"} for ${job.title}`}>
                            {preparing === job.id ? "Making the changes…" : "Tailor my resume"}
                          </button>
                          <button type="button" className="btn btn-sm" onClick={() => void prepareFor(job)} disabled={preparing !== null} aria-busy={preparing === job.id} aria-label={`${preparing === job.id ? "Keeping the job…" : savedJobFor(job, saved)?.hasPrep ? "See my interview preparation" : "Prepare for the interview"} for ${job.title}`}>
                            {preparing === job.id ? "Keeping the job…" : savedJobFor(job, saved)?.hasPrep ? "See my interview preparation" : "Prepare for the interview"}
                          </button>
                          {job.applyUrl && (
                            <a className="btn btn-sm" href={job.applyUrl} target="_blank" rel="noopener noreferrer nofollow" aria-label={`${job.fromEmployer ? "Apply on the employer’s site" : "Apply"} for ${job.title} (opens in a new tab)`} onClick={() => setApplied({ id: job.id, state: "asked" })}>
                              {job.fromEmployer ? "Apply on the employer’s site" : "Apply"}
                            </a>
                          )}
                        </div>
                        <div id={`find-desc-${job.id}`} className="find-description" hidden={!openJobs.includes(job.id)}>
                          <p className="description-text">{job.description}</p>
                        </div>
                        {applied?.id === job.id && (
                          <div className="notice find-applied" role="status">
                            {applied.state === "done" ? (
                              <div>
                                <strong>Kept as applied for</strong>
                                <p>
                                  It is under <Link href={`/jobs/${applied.job}`}>My jobs</Link>, where you can prepare for the interview and write to the recruiter.
                                </p>
                              </div>
                            ) : (
                              <>
                                <div>
                                  <strong>Did you apply for {job.title}?</strong>
                                  <p>
                                    {applied.state === "failed"
                                      ? `It could not be kept. ${applied.text}`
                                      : "The application is on the employer’s page, which opened in another tab. Say so here and the job is kept under My jobs as applied for."}
                                  </p>
                                </div>
                                <div className="actions">
                                  <button type="button" className="btn btn-sm btn-primary" disabled={applied.state === "saving"} aria-busy={applied.state === "saving"} onClick={() => void markApplied(job)}>
                                    {applied.state === "saving" ? "Keeping it…" : "Yes, I applied"}
                                  </button>
                                  <button type="button" className="btn btn-sm" disabled={applied.state === "saving"} onClick={() => setApplied(null)}>
                                    Not yet
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        )}
                        {prepProblem?.id === job.id && (
                          <div className="notice warning" role="alert">
                            <div>
                              <p>{prepProblem.text}</p>
                              {(prepProblem.href || prepProblem.needsProfile) && (
                                <p>
                                  {prepProblem.href && <Link href={prepProblem.href}>Open the job</Link>}
                                  {prepProblem.href && prepProblem.needsProfile && " · "}
                                  {prepProblem.needsProfile && <Link href="/me/profile">Go to your profile</Link>}
                                </p>
                              )}
                            </div>
                          </div>
                        )}
                      </li>
                      </Fragment>
                    );
                  })}
                </ul>
              )}
              {(results.page > 1 || results.hasMore) && (
                <div className="reply-actions find-pages">
                  {results.page > 1 && (
                    <button type="button" className="btn" onClick={() => void run(form, results.page - 1, true, true)}>
                      Previous page
                    </button>
                  )}
                  {results.hasMore && results.page < SEARCH_LIMITS.maxPage && (
                    <button type="button" className="btn" onClick={() => void run(form, results.page + 1, true, true)}>
                      Next page
                    </button>
                  )}
                </div>
              )}
              <p className="hint find-note">
                Listings come from a job listings service and the sites it gathers from. Career Studio does not check them: confirm the details on the
                listing itself before you apply.
              </p>
            </section>
          )}
        </>
      )}
    </Shell>
  );
}
