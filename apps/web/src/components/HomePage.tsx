"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, describeError } from "@/lib/api";
import { relativeDay } from "@/lib/format";
import { stageCounts, stageOf, type PositionSummary } from "@/lib/jobs";
import type { Reminder } from "@/lib/network";
import { endOfDay, needsFrom, reportNeedsCount } from "@/lib/needs";
import type { Today } from "@/lib/jobs";
import type { JobLead } from "@/lib/mail";
import { audienceOf, coursesFor } from "@/lib/learn/audience";
import { lessonPath, lessonsIn } from "@/lib/learn/catalog";
import { AUDIENCE_WORDS, COURSES, type Audience } from "@/lib/learn/course";
import { PageLoading } from "./PageLoading";
import { Avatar } from "./Avatar";
import { HomeJobEmails } from "./HomeJobEmails";
import { HomeTools } from "./HomeTools";
import { HomeNewJobs, useLatestJobs } from "./HomeNewJobs";
import type { JobType } from "@/lib/jobSearch";
import { Icon } from "./icons";
import { Tabs } from "./Tabs";
import { useProgress } from "./learn/useProgress";
import type { BaseResume } from "@/lib/profile";

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; base: BaseResume | null; name: string | null; role: string | null; jobType: JobType; jobs: PositionSummary[]; audience: Audience | null; described: boolean };

const NEEDS_SHOWN = 6;

/** Whether a media query matches now, and as it changes. False until the browser has answered. */
function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    const list = window.matchMedia(query);
    const update = () => setMatches(list.matches);
    update();
    list.addEventListener("change", update);
    return () => list.removeEventListener("change", update);
  }, [query]);
  return matches;
}

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
};

/**
 * The start page. Two states, chosen from what the person has already done:
 * setting up (a role or skills, a base resume, a first job: one card whose only filled button is the next step) and
 * today (what needs them, what is new, and where their applications stand: one filled button on the page).
 */
export function HomePage() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [reloadToken, setReloadToken] = useState(0);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  // "unknown" until the answer arrives, "failed" when it could not be had: the page then never claims that nothing waits.
  const [remindersState, setRemindersState] = useState<"unknown" | "ok" | "failed">("unknown");
  const phone = useMediaQuery("(max-width: 760px)");
  const [latest, setLatest] = useLatestJobs();
  const [column, setColumn] = useState<"needs" | "new">("needs");
  // The server's own counts (the bar shows the same number), and the emails: new ones are listed under New for you, added ones tell which jobs came from an email.
  const [today, setToday] = useState<Today | null>(null);
  const [leads, setLeads] = useState<JobLead[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    setState({ kind: "loading" });
    Promise.all([api.getProfile(controller.signal), api.listPositions(controller.signal)])
      .then(([profile, positions]) =>
        setState({
          kind: "ready",
          base: profile.data.baseResume,
          name: profile.data.fullName,
          role: profile.data.targetRole?.trim() || profile.data.currentTitle?.trim() || null,
          jobType: profile.data.jobType ?? "all",
          jobs: positions.data.items,
          audience: audienceOf(profile.data),
          // "Said what they do": a role, or enough skills to go on.
          described: Boolean(profile.data.currentTitle?.trim() || profile.data.targetRole?.trim()) || (profile.data.skills?.length ?? 0) >= 3,
        }),
      )
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setState({ kind: "error", message: describeError(e) });
      });
    api
      .today(endOfDay(), controller.signal)
      .then((t) => setToday(t.data))
      .catch(() => {
        // The page counts what it lists when the server's count is not to be had.
      });
    api
      .listJobLeads(controller.signal)
      .then((r) => setLeads(r.data.items))
      .catch(() => {
        // Without the emails the page is the same, minus the email rows.
      });
    setRemindersState("unknown");
    api
      .reminders(false, controller.signal)
      .then((r) => {
        setReminders(r.data.items);
        setRemindersState("ok");
      })
      .catch(() => {
        // The rest of the page works without them, but it must not say that nothing waits.
        if (!controller.signal.aborted) setRemindersState("failed");
      });
    return () => controller.abort();
  }, [reloadToken]);

  // After a mail check in place: the new emails are listed under New for you.
  const refreshLeads = () => {
    api
      .listJobLeads()
      .then((r) => setLeads(r.data.items))
      .catch(() => {
        // The check itself said what it found; the list refreshes on the next visit.
      });
  };

  // A name typed in capitals on a resume is greeted in ordinary case.
  const given = state.kind === "ready" ? state.name?.trim().split(/\s+/)[0] : null;
  const first = given && given.length > 1 && given === given.toUpperCase() ? given[0] + given.slice(1).toLowerCase() : given;

  // What to learn next: the first course for the person's line of work that is not finished, and the lesson to open in it.
  const { progress } = useProgress();
  const audience = state.kind === "ready" ? state.audience : null;
  const withLessons = COURSES.filter((c) => lessonsIn(c.key).length > 0);
  const mine = coursesFor(withLessons, audience);
  const candidates = mine.forYou.length > 0 ? mine.forYou : withLessons;
  const begunIn = candidates.find((c) => lessonsIn(c.key).some((l) => progress[l.slug] && !progress[l.slug]!.done));
  const course = begunIn ?? candidates.find((c) => lessonsIn(c.key).some((l) => !progress[l.slug]?.done));
  const lessons = course ? lessonsIn(course.key) : [];
  const nextLesson = lessons.find((l) => progress[l.slug] && !progress[l.slug]!.done) ?? lessons.find((l) => !progress[l.slug]?.done);
  const finished = lessons.filter((l) => progress[l.slug]?.done).length;

  const ready = state.kind === "ready" ? state : null;
  const jobs = ready?.jobs ?? [];
  const steps = [
    { title: "Say what you do", what: "Your role and skills, so that jobs, courses and interview preparation fit you.", done: ready?.described ?? false, href: "/me/profile", action: "Open your profile", edit: "Edit" },
    { title: "Add your resume", what: "Upload the resume every tailored copy will be made from. The one you upload is never changed.", done: ready ? ready.base !== null : false, href: "/me/profile", action: "Upload your resume", edit: "Replace" },
    { title: "Add your first job", what: "Paste a job description, or tailor to a job below.", done: jobs.length > 0, href: "/jobs#tailor", action: "Add your first job", edit: "Add another" },
  ];
  const nowAt = steps.findIndex((s) => !s.done);
  const settingUp = ready !== null && nowAt >= 0;
  const emailJobs = new Set(leads.filter((l) => l.status === "added" && l.positionId).map((l) => l.positionId!));
  const needs = ready && !settingUp ? needsFrom(jobs, reminders, emailJobs) : [];
  // The bar's count on Today is the server's number for what needs the person (this page lists the same things), as soon as it is known.
  const needsKnown = ready !== null && remindersState === "ok";
  const needsTotal = !settingUp && ready !== null ? (today ? today.needsYou.total : needsKnown ? needs.length : null) : null;
  const needsCount = needsTotal ?? needs.length;
  useEffect(() => {
    if (needsTotal !== null) reportNeedsCount(needsTotal);
  }, [needsTotal]);
  const counts = stageCounts(jobs);
  // Saved and Tailored are two steps on the track: a saved job with its resume made is tailored.
  const tailored = jobs.filter((j) => stageOf(j) === "saved" && (j.tailoredCount ?? 0) > 0).length;
  const saved = counts.saved - tailored;
  const prepReady = jobs.filter((j) => stageOf(j) === "interviewing" && j.hasPrep).length;
  // Only a settled "nothing" is said as "nothing waits": not while reminders are still on their way, and not when they failed.
  const nothingKnown = remindersState === "ok";
  const newShown = Boolean(latest && latest.configured && latest.canSearch);
  const leftOver = needs.slice(NEEDS_SHOWN);
  const remindersLeft = leftOver.filter((n) => n.key.startsWith("r-")).length;
  const jobsLeft = leftOver.length - remindersLeft;
  const newEmails = leads.filter((l) => l.status === "new");
  const newListings = latest && latest.configured && latest.canSearch && latest.fetchedAt !== null ? latest.items.length : 0;
  const newTotal = newListings + newEmails.length;
  // New for you is shown when there are listings to show or emails waiting.
  const newTabShown = newShown || newEmails.length > 0;

  const learnLine = course && nextLesson && (
    <section className="hm-later is-row" aria-label="Learn next">
      <span>
        Later, if you like: <strong>{course.title}</strong>
        {audience && course.audience.includes(audience) ? <span className="hm-tag is-plain">For {AUDIENCE_WORDS[audience]}</span> : null}
        {" · "}
        {finished > 0 ? `Next: ${nextLesson.title}` : `First: ${nextLesson.title}`} ({nextLesson.minutes} minutes).
      </span>
      <progress value={finished} max={lessons.length} aria-label={`Lessons finished in ${course.title}`} />
      <span className="hint">
        {finished} of {lessons.length} in this course
      </span>
      <Link href={lessonPath(nextLesson)} className="link-go row-main">
        {progress[nextLesson.slug] ? "Continue the lesson" : "Start the lesson"}
      </Link>
    </section>
  );

  const date = new Date().toLocaleDateString("en-US", { weekday: "long", day: "numeric", month: "long" });
  const heading = (
    <h1>
      {greeting()}
      {first ? (
        <>
          , <span className="hm-name">{first}<svg className="hm-scribble" viewBox="0 0 300 18" preserveAspectRatio="none" aria-hidden="true"><path d="M4 12c60-7 130-9 200-6 30 1 62 3 92 6" /></svg></span>
        </>
      ) : null}
    </h1>
  );

  return (
    <div className="hm">
        {/* The page always has its heading, so it reads the same while it loads and when loading fails. */}
        {!ready && (
          <header className="hm-greet">
            <div>{heading}</div>
          </header>
        )}
        {state.kind === "loading" && (
          <PageLoading label="Loading your resume and jobs" shape="columns" />
        )}
        {state.kind === "error" && (
          <div className="notice error" role="alert">
            <div>
              <strong>Your resume and jobs could not be loaded.</strong>
              <p>{state.message}</p>
            </div>
            <div className="actions">
              <button type="button" className="btn btn-sm" onClick={() => setReloadToken((n) => n + 1)}>
                Try again
              </button>
            </div>
          </div>
        )}

        {ready && settingUp && (
          <>
            <header className="hm-greet">
              <div>
                <p className="hm-date">{date}</p>
                {heading}
                <p className="hm-line">
                  <strong>{steps.length - nowAt === 1 ? "One step left" : `${steps.length - nowAt} steps left`}</strong>: {steps[nowAt]!.title.toLowerCase()}.
                </p>
              </div>
            </header>
            <HomeJobEmails />
            <section className="hm-setup" aria-labelledby="home-next-heading">
              <div className="hm-next is-row">
                <p className="hm-stepof">Step {nowAt + 1} of {steps.length}</p>
                <h2 id="home-next-heading">{steps[nowAt]!.title}</h2>
                <p>{steps[nowAt]!.what}</p>
                <div className="hm-actions">
                  <Link className="btn btn-primary btn-lg row-main" href={steps[nowAt]!.href}>
                    {nowAt === 1 && <Icon name="upload" />}
                    {steps[nowAt]!.action}
                  </Link>
                </div>
              </div>
              <div className="hm-steps" role="region" aria-labelledby="home-steps-heading">
                <div className="hm-steps-head">
                  <h2 id="home-steps-heading">Getting set up</h2>
                  <span>
                    {steps.filter((s) => s.done).length} of {steps.length} done
                  </span>
                </div>
                <div className="hm-progress" aria-hidden="true">
                  {steps.map((s, i) => (
                    <i key={s.title} className={s.done ? "is-done" : i === nowAt ? "is-now" : undefined} />
                  ))}
                </div>
                <ol className="hm-list">
                  {steps.map((s, i) => (
                    <li key={s.title} className={`is-row${s.done ? " is-done" : i === nowAt ? " is-now" : ""}`} aria-current={i === nowAt ? "step" : undefined}>
                      <span className="hm-dot" aria-hidden="true">
                        {s.done ? <Icon name="check" size={16} /> : i + 1}
                      </span>
                      {/* One link for each step, over the whole row: "Edit" on a finished one, the step itself on the others. */}
                      <strong>
                        {s.done ? (
                          <>
                            {s.title}
                            <span className="sr-only"> (done)</span>
                          </>
                        ) : (
                          <Link className="row-main" href={s.href}>
                            {s.title}
                            <span className="sr-only">{i === nowAt ? " (next)" : " (to do)"}</span>
                          </Link>
                        )}
                      </strong>
                      <span className="hm-what">{s.done ? s.what.split(".")[0] + "." : i === nowAt ? "You are here" : s.what}</span>
                      {s.done && (
                        <Link className="hm-side row-main" href={s.href}>
                          {s.edit}
                          <span className="sr-only"> {s.title.toLowerCase()}</span>
                        </Link>
                      )}
                    </li>
                  ))}
                </ol>
                {learnLine}
              </div>
            </section>
            <HomeNewJobs latest={latest} onLatest={setLatest} variant="row" role={ready.role} jobType={ready.jobType} />
          </>
        )}

        {ready && !settingUp && (
          <>
            <header className="hm-greet">
              <div>
                <p className="hm-date">{date}</p>
                {heading}
                <p className="hm-line">
                  {needsCount > 0 ? <strong>{needsCount === 1 ? "One thing needs you" : `${needsCount} things need you`}</strong> : nothingKnown ? <strong>Nothing waits for you today</strong> : <strong>{remindersState === "failed" ? "Follow-ups could not be checked" : "Checking what needs you"}</strong>}
                  {newTotal > 0 ? `, and ${newTotal} new ${newTotal === 1 ? "job" : "jobs"} came in.` : "."}
                </p>
                {/* Nothing needs the person and nothing is new: Search jobs is the page's one filled button. */}
                <HomeTools searchFilled={needs.length === 0 && nothingKnown && newTotal === 0} onChecked={refreshLeads} />
              </div>
              <div className="hm-stages-wrap">
                <nav className="hm-stages" aria-label="Your applications">
                  <Link href="/jobs">
                    <b>{saved}</b>
                    <span>Saved</span>
                  </Link>
                  <Link href="/jobs">
                    <b>{tailored}</b>
                    <span>Tailored</span>
                  </Link>
                  <Link href="/jobs">
                    <b>{counts.applied}</b>
                    <span>Applied</span>
                  </Link>
                  <Link href="/jobs" className={counts.interviewing > 0 ? "is-live" : undefined}>
                    <b>{counts.interviewing}</b>
                    <span>Interviewing</span>
                    {prepReady > 0 && <small>{prepReady} with prep ready</small>}
                  </Link>
                  <Link href="/jobs" className={counts.offer === 0 ? "is-none" : undefined}>
                    <b>{counts.offer}</b>
                    <span>Offer</span>
                    {counts.offer === 0 && <small>None yet</small>}
                  </Link>
                </nav>
              </div>
            </header>

            {/* Two tabs on a phone, one only if only one section has anything to show; none are offered for a section that is not there. */}
            {newTabShown && (
              <div className="hm-col-tabs">
                <Tabs
                  label="Today"
                  tabs={[
                    { id: "needs", label: "Needs you", note: needsCount },
                    { id: "new", label: "New for you", note: newTotal > 0 ? newTotal : undefined },
                  ]}
                  value={column}
                  onChange={(id) => setColumn(id as "needs" | "new")}
                  tabPrefix="home-tab"
                  panelPrefix="home-col"
                />
              </div>
            )}
            <div className="hm-today" data-show={newTabShown ? column : "needs"}>
              <section
                className="hm-col hm-col-needs"
                id="home-col-needs"
                {...(phone && newTabShown ? { role: "tabpanel", "aria-labelledby": "home-tab-needs" } : { "aria-labelledby": "home-needs-heading" })}
              >
                <div className="hm-col-head">
                  <h2 id="home-needs-heading">Needs you</h2>
                  {needsCount > 0 && <span className="hm-count">{needsCount}</span>}
                  <p>Soonest first</p>
                </div>
                {remindersState === "failed" && (
                  <div className="notice warning" role="status">
                    <div>Follow-ups could not be checked, so this list may be missing some.</div>
                    <div className="actions">
                      <button type="button" className="btn btn-sm" onClick={() => setReloadToken((n) => n + 1)}>
                        Try again
                      </button>
                    </div>
                  </div>
                )}
                {needs.length === 0 ? (
                  nothingKnown ? (
                    <div className="hm-empty">
                      <p className="muted">Nothing waits for you today. A good moment to look for a new job.</p>
                    </div>
                  ) : null
                ) : (
                  <ul className="hm-items" aria-label="Things that need you">
                    {needs.slice(0, NEEDS_SHOWN).map((n, i) => (
                      <li key={n.key} className={`hm-item is-row${i === 0 ? " is-top" : ""}`}>
                        <Avatar name={n.badge} tone={n.tone} round={n.key.startsWith("r-")} />
                        <p className="hm-t">
                          <Link href={n.href} className="row-main">
                            {n.title}
                          </Link>
                        </p>
                        <p className="hm-d">
                          {n.tag && <span className={`hm-tag is-${n.tag.tone}`}>{n.tag.text}</span>}
                          <span>{n.detail}</span>
                        </p>
                        {/* What the row does, drawn as a button. It is not a second link: the title is the row's one link. */}
                        <span className={`btn hm-act${i === 0 ? " btn-primary" : " btn-sm"}`} aria-hidden="true">
                          {n.action}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {needs.length > NEEDS_SHOWN && (
                  <div className="hm-col-foot">
                    {jobsLeft > 0 && (
                      <Link href="/jobs" className="link-go">
                        {jobsLeft} more in My jobs
                      </Link>
                    )}
                    {remindersLeft > 0 && (
                      <Link href="/me/people#reminders" className="link-go">
                        {remindersLeft} more in Network
                      </Link>
                    )}
                  </div>
                )}
              </section>
              <HomeNewJobs latest={latest} onLatest={setLatest} leads={newEmails} onLeads={setLeads} variant="column" primary={needs.length === 0 && nothingKnown} role={ready.role} jobType={ready.jobType} panel={phone ? { labelledBy: "home-tab-new" } : undefined} />
            </div>
            {learnLine}
          </>
        )}
    </div>
  );
}
