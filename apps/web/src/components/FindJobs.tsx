"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError, api, describeError } from "@/lib/api";
import { POSTED, SEARCH_LIMITS, employmentLabel, leaveHandoff, postedAgo, searchProblems, searchQuery, sortListings, tabCounts, inTab, JOB_TABS, type JobTab, type JobListing, type ListingOrder, type SearchProblems, type JobSearch, type JobSearchForm } from "@/lib/jobSearch";
import { AppShell } from "./AppShell";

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
const EMPTY: JobSearchForm = { keywords: "", skills: "", location: "", remote: false, posted: "today" };

/**
 * Finding jobs: the latest listings for the role and place in the person's profile, a search of their own, and
 * for each listing a way straight into tailoring a resume for it. Listings come from a service outside the
 * app and are shown as plain text.
 */
export function FindJobs() {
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
  const [said, setSaid] = useState("");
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

  const run = async (wanted: JobSearchForm, page: number, focus: boolean) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setState({ kind: "searching" });
    setTab("all");
    setSaid("Searching…");
    try {
      const r = await api.searchJobs(searchQuery(wanted, page), controller.signal);
      if (controller.signal.aborted) return;
      if (!r.data.configured) return setState({ kind: "unavailable" });
      setLeft(r.data.searchesLeftToday);
      setState({ kind: "results", found: r.data });
      setSaid(r.data.items.length === 0 ? "No jobs found." : `${r.data.items.length} ${r.data.items.length === 1 ? "job" : "jobs"} found.`);
      focusResults.current = focus;
    } catch (e) {
      if (controller.signal.aborted) return;
      const message = e instanceof ApiError && e.status === 422 ? (Object.values(e.errors).flat()[0] ?? e.message) : describeError(e);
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
        const first = { ...EMPTY, keywords: r.data.keywords ?? "", skills: r.data.skillWords ?? "", location: r.data.location ?? "" };
        setForm(first);
        if (first.keywords.trim().length >= 2 || first.skills.trim().length >= 2) void run(first, 1, false);
        else setState({ kind: "idle" });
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

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const found = searchProblems(form);
    setProblems(found);
    if (found.keywords) return keywordsRef.current?.focus();
    if (found.skills) return skillsRef.current?.focus();
    if (found.location) return locationRef.current?.focus();
    void run(form, 1, true);
  };

  const tailor = (job: JobListing) => {
    try {
      leaveHandoff(job);
    } catch {
      // The browser will not keep it: the Jobs page opens empty and the description can be pasted there.
    }
    router.push("/jobs#tailor");
  };

  const results = state.kind === "results" ? state.found : null;
  const counts = results ? tabCounts(results.items) : null;
  const shown = results ? sortListings(results.items.filter((job) => inTab(job, tab)), order) : [];
  const busy = state.kind === "searching" || state.kind === "starting";

  return (
    <AppShell>
      <div className="page-head">
        <div>
          <h1>Find jobs</h1>
          <p className="muted">The latest listings from the public job sites, compared with the skills in your profile. Pick one and tailor your resume to it.</p>
        </div>
      </div>

      {state.kind === "unavailable" ? (
        <div className="notice">
          <div>
            <strong>Job search is not set up on this copy</strong>
            <p className="muted">It needs a key for the job listings service. You can still paste any job description under My jobs.</p>
          </div>
        </div>
      ) : (
        <>
          <form className="card find-form" onSubmit={submit} noValidate role="search" aria-label="Search jobs">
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
            <div className="field grow">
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
            <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy}>
              {busy ? "Searching…" : "Search"}
            </button>
          </form>

          {fromProfile && form.skills === fromProfile && (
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
              Your profile has no skills yet. <Link href="/profile">Add your skills</Link> and the listings that name most of them come first.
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
                {results.skillsCompared > 0 && results.items.length > 1 && (
                  <div className="find-sort">
                    <label htmlFor="find-sort">Sort by</label>
                    <select id="find-sort" className="input" value={order} onChange={(e) => setOrder(e.target.value as ListingOrder)}>
                      <option value="recent">Most recent</option>
                      <option value="skills">Best match for my skills</option>
                    </select>
                  </div>
                )}
                <p className="hint find-count">
                  {results.fromKept && results.fetchedAt ? `Fetched ${postedAgo(results.fetchedAt)}. ` : ""}
                  {left !== null && `${left} new ${left === 1 ? "search" : "searches"} left today.`}
                </p>
              </div>
              {results.items.length > 0 && counts && (
                <div className="find-tabs">
                  <div className="tabs" role="group" aria-label="Show jobs from">
                    {JOB_TABS.map((t) => (
                      <button key={t.value} type="button" aria-pressed={tab === t.value} onClick={() => setTab(t.value)}>
                        {t.label} <span className="find-tab-count">{counts[t.value]}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {results.items.length > 0 && shown.length === 0 && (
                <p className="muted" role="status">
                  None of these {results.items.length} listings {tab === "vendor" ? "are from a prime vendor or staffing firm the app recognises" : tab === "government" ? "are from a state or other public body" : tab === "direct" ? "are full-time jobs posted by the employer itself" : `were found on ${JOB_TABS.find((t) => t.value === tab)?.label}`}. Try the next page or a longer period.
                </p>
              )}
              {results.items.length === 0 ? (
                <p className="muted">Try a longer period under “Posted”, fewer or different words, or a wider place.</p>
              ) : (
                <ul className="find-list" aria-label="Jobs found">
                  {shown.map((job, index) => {
                    const facts = [job.company, job.remote ? (job.location ? `${job.location} · Remote` : "Remote") : job.location, employmentLabel(job.employmentType), job.salary].filter(Boolean);
                    const when = postedAgo(job.postedAt);
                    return (
                      <li key={job.id} className="card find-job">
                        <h3>{job.title}</h3>
                        {facts.length > 0 && <p className="find-facts">{facts.join(" · ")}</p>}
                        <p className="hint">
                          {when ? `Posted ${when}` : "Posting date not given"}
                          {job.sources.length > 0 ? ` · on ${job.sources.slice(0, 5).join(", ")}${job.sources.length > 5 ? ` and ${job.sources.length - 5} more` : ""}` : job.source ? ` · via ${job.source}` : ""}
                        </p>
                        {results.skillsCompared > 0 &&
                          (job.matchedSkills.length > 0 ? (
                            <div>
                              <span className="find-skills-label" id={`find-skills-${index}`}>
                                Names {job.matchedSkills.length} of your skills
                                {job.matchedTopStrengths > 0 && `, ${job.matchedTopStrengths} of them ${job.matchedTopStrengths === 1 ? "a top strength" : "top strengths"}`}
                              </span>
                              <ul className="find-skills" aria-labelledby={`find-skills-${index}`}>
                                {job.matchedSkills.slice(0, SKILLS_SHOWN).map((skill) => (
                                  <li key={skill} className="find-skill">
                                    {skill}
                                  </li>
                                ))}
                                {job.matchedSkills.length > SKILLS_SHOWN && <li className="hint">and {job.matchedSkills.length - SKILLS_SHOWN} more</li>}
                              </ul>
                            </div>
                          ) : (
                            <p className="hint">Names none of the skills in your profile.</p>
                          ))}
                        <details className="find-description">
                          <summary>
                            Job description<span className="sr-only"> for {job.title}</span>
                          </summary>
                          <p className="description-text">{job.description}</p>
                        </details>
                        <div className="reply-actions">
                          <button type="button" className="btn btn-primary" onClick={() => tailor(job)}>
                            Tailor my resume<span className="sr-only"> for {job.title}</span>
                          </button>
                          {job.applyUrl && (
                            <a className="btn" href={job.applyUrl} target="_blank" rel="noopener noreferrer nofollow">
                              Open listing<span className="sr-only"> for {job.title} (opens in a new tab)</span>
                            </a>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
              {(results.page > 1 || results.hasMore) && (
                <div className="reply-actions find-pages">
                  {results.page > 1 && (
                    <button type="button" className="btn" onClick={() => void run(form, results.page - 1, true)}>
                      Previous page
                    </button>
                  )}
                  {results.hasMore && results.page < SEARCH_LIMITS.maxPage && (
                    <button type="button" className="btn" onClick={() => void run(form, results.page + 1, true)}>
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
    </AppShell>
  );
}
