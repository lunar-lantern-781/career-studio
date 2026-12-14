"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { ApiError, api, describeError } from "@/lib/api";
import {
  DESIGN_LABELS,
  EMPTY_EDUCATION,
  EMPTY_EXPERIENCE,
  EMPTY_PROJECT,
  PORTFOLIO_LIMITS as L,
  describeErrors,
  fromList,
  publicView,
  slugProblem,
  toList,
  type Portfolio,
  type PortfolioContent,
  type PortfolioDesign,
} from "@/lib/portfolio";
import { AppShell } from "../AppShell";
import { ConfirmDialog } from "../Dialog";
import { useSession } from "../Session";
import { PortfolioPage } from "./PortfolioPage";

type Load = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready" };
type Draft = { slug: string; design: PortfolioDesign; searchable: boolean; content: PortfolioContent };

/** The parts of the form, one shown at a time, so the page does not run on and nothing is missed below it. */
const SECTIONS = [
  { id: "about", label: "About you" },
  { id: "contact", label: "Contact" },
  { id: "skills", label: "Skills" },
  { id: "projects", label: "Projects" },
  { id: "experience", label: "Experience" },
  { id: "education", label: "Education" },
  { id: "page", label: "Design" },
] as const;
type Section = (typeof SECTIONS)[number]["id"];

/** The part of the form a problem is in, from the place it names ("Name: …", "Link 2: …"). */
export function sectionOf(problem: string): Section | null {
  const place = problem.split(":")[0] ?? "";
  if (/^(Name|What you do|Location|Introduction)\b/.test(place)) return "about";
  if (/^(Email address|Link \d+)/.test(place)) return "contact";
  if (/^Skills/.test(place)) return "skills";
  if (/^Project \d+/.test(place)) return "projects";
  if (/^(Experience|Position) \d+/.test(place)) return "experience";
  if (/^Education \d+/.test(place)) return "education";
  if (/^(Page address|Design)/.test(place)) return "page";
  return null;
}

const same = (a: Draft, b: Draft) => JSON.stringify(a) === JSON.stringify(b);
const draftOf = (p: Portfolio): Draft => ({ slug: p.slug, design: p.design, searchable: p.searchable, content: p.content });

/**
 * The person's portfolio: a page about their work that starts from their resume, that they shape here, and
 * that is public only once they publish it. Nothing is saved until "Save", and nothing is public until
 * "Publish"; taking it down or deleting it is one step.
 */
export function PortfolioEditor() {
  const session = useSession();
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saved, setSaved] = useState<Draft | null>(null);
  const [pane, setPane] = useState<"edit" | "preview">("edit");
  const [section, setSection] = useState<Section>("about");
  const sectionRefs = useRef<Partial<Record<Section, HTMLButtonElement | null>>>({});
  const [busy, setBusy] = useState<"" | "save" | "publish" | "refill" | "delete">("");
  const [problems, setProblems] = useState<string[]>([]);
  const [said, setSaid] = useState("");
  const [confirm, setConfirm] = useState<"" | "refill" | "delete" | "publish">("");
  const [reload, setReload] = useState(0);
  // The boxes that hold several things (skills, highlights) keep what is typed as typed, commas and all. They
  // are filled afresh only when the content comes from somewhere else: loading, saving, or the resume.
  const [version, setVersion] = useState(0);
  const problemsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoad({ kind: "loading" });
    api
      .getPortfolio(controller.signal)
      .then((r) => {
        setPortfolio(r.data);
        setDraft(draftOf(r.data));
        setSaved(r.data.exists ? draftOf(r.data) : null);
        setVersion((n) => n + 1);
        setLoad({ kind: "ready" });
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setLoad({ kind: "error", message: describeError(e) });
      });
    return () => controller.abort();
  }, [reload]);

  const dirty = draft !== null && (saved === null || !same(draft, saved));
  useEffect(() => {
    if (!dirty || !portfolio?.exists) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, portfolio?.exists]);

  useEffect(() => {
    if (problems.length === 0) return;
    // The first problem's part of the form is opened, so what needs putting right can be seen at once.
    const where = problems.map(sectionOf).find((s) => s !== null);
    if (where) {
      setSection(where);
      setPane("edit");
    }
    problemsRef.current?.focus();
  }, [problems]);

  if (load.kind !== "ready" || !draft || !portfolio)
    return (
      <AppShell>
        <div className="page-head">
          <h1>Portfolio</h1>
        </div>
        {load.kind === "error" ? (
          <div className="notice error" role="alert">
            <div>
              <strong>Your portfolio could not be loaded.</strong>
              <p>{load.message}</p>
              <div className="actions">
                <button type="button" className="btn btn-sm" onClick={() => setReload((n) => n + 1)}>
                  Try again
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div role="status" aria-busy="true" aria-label="Loading your portfolio">
            <div className="skeleton" />
            <div className="skeleton" />
          </div>
        )}
      </AppShell>
    );

  const content = draft.content;
  const set = (patch: Partial<PortfolioContent>) => {
    setDraft({ ...draft, content: { ...content, ...patch } });
    setSaid("");
  };
  const setTop = (patch: Partial<Draft>) => {
    setDraft({ ...draft, ...patch });
    setSaid("");
  };
  function setItem<K extends "projects" | "experience" | "education" | "links">(key: K, index: number, patch: Partial<PortfolioContent[K][number]>) {
    set({ [key]: content[key].map((item, i) => (i === index ? { ...item, ...patch } : item)) } as Partial<PortfolioContent>);
  }
  const remove = (key: "projects" | "experience" | "education" | "links", index: number) =>
    set({ [key]: content[key].filter((_, i) => i !== index) } as Partial<PortfolioContent>);

  const fail = (e: unknown, what: string) => {
    if (e instanceof ApiError && e.status === 422 && Object.keys(e.errors).length > 0) setProblems(describeErrors(e.errors));
    else setProblems([`${what} ${describeError(e)}`]);
  };

  const save = async (e?: FormEvent): Promise<Portfolio | null> => {
    e?.preventDefault();
    if (busy) return null;
    const local = [content.name.trim() ? null : "Name: Enter the name to show on the page.", slugProblem(draft.slug) ? `Page address: ${slugProblem(draft.slug)}` : null].filter((p): p is string => p !== null);
    if (local.length > 0) {
      setProblems(local);
      return null;
    }
    setBusy("save");
    setProblems([]);
    try {
      const r = await api.savePortfolio({ slug: draft.slug.trim(), design: draft.design, searchable: draft.searchable, content });
      setPortfolio(r.data);
      setDraft(draftOf(r.data));
      setSaved(draftOf(r.data));
      setVersion((n) => n + 1);
      setSaid(r.data.published ? "Saved. The public page shows the changes now." : "Saved. It is not public until you publish it.");
      return r.data;
    } catch (err) {
      fail(err, "Not saved.");
      return null;
    } finally {
      setBusy("");
    }
  };

  const publish = async (on: boolean) => {
    setConfirm("");
    // What is published is what is saved: unsaved changes are saved first, so the page is what the person sees here.
    if (on && dirty && !(await save())) return;
    setBusy("publish");
    setProblems([]);
    try {
      const r = await api.publishPortfolio(on);
      setPortfolio(r.data);
      setSaid(on ? "Published. Anyone with the address can open it." : "Taken down. The address no longer opens anything.");
    } catch (err) {
      fail(err, on ? "Not published." : "Not taken down.");
    } finally {
      setBusy("");
    }
  };

  const refill = async () => {
    setConfirm("");
    setBusy("refill");
    setProblems([]);
    try {
      const r = await api.portfolioFromResume();
      setDraft({ ...draft, content: r.data });
      setVersion((n) => n + 1);
      setSaid("Filled in again from your resume. Nothing is saved until you save.");
    } catch (err) {
      fail(err, "Your resume could not be read.");
    } finally {
      setBusy("");
    }
  };

  const destroy = async () => {
    setConfirm("");
    setBusy("delete");
    setProblems([]);
    try {
      await api.deletePortfolio();
      setSaid("Your portfolio was deleted.");
      setReload((n) => n + 1);
    } catch (err) {
      fail(err, "Not deleted.");
    } finally {
      setBusy("");
    }
  };

  const chooseSection = (next: Section, focus = false) => {
    setSection(next);
    if (focus) sectionRefs.current[next]?.focus();
  };
  const onSectionKey = (e: KeyboardEvent) => {
    if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const ids = SECTIONS.map((t) => t.id);
    const at = ids.indexOf(section);
    const to = e.key === "Home" ? 0 : e.key === "End" ? ids.length - 1 : (at + (e.key === "ArrowRight" ? 1 : ids.length - 1)) % ids.length;
    chooseSection(ids[to] ?? "about", true);
  };
  const panel = (id: Section) => ({ role: "tabpanel" as const, id: `pf-panel-${id}`, "aria-labelledby": `pf-tab-${id}`, hidden: section !== id });

  const address = typeof window === "undefined" ? "" : `${window.location.origin}/p/${portfolio.slug}`;
  const unconfirmed = session?.confirmEmail === true;
  const field = (id: string, label: string, value: string, onChange: (v: string) => void, max: number, extra?: { optional?: boolean; placeholder?: string; type?: string }) => (
    <div className="field">
      <label htmlFor={id}>
        {label} {extra?.optional && <span className="optional">(optional)</span>}
      </label>
      <input id={id} className="input" type={extra?.type ?? "text"} maxLength={max} placeholder={extra?.placeholder} autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
  const shown = (id: string, checked: boolean, onChange: (v: boolean) => void, what: string) => (
    <label className="choice" htmlFor={id}>
      <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        Show on the page<span className="sr-only">: {what}</span>
      </span>
    </label>
  );

  return (
    <AppShell>
      <div className="page-head">
        <div>
          <h1>Portfolio</h1>
          <p className="muted">A page about your work, at an address you can send to anyone. It starts from your resume; you decide what it shows and whether it is public.</p>
        </div>
      </div>

      <section className="card pf-status" aria-labelledby="pf-status-heading">
        <h2 id="pf-status-heading">{portfolio.published ? "Your portfolio is public" : portfolio.exists ? "Your portfolio is saved, and not public" : "Your portfolio is not saved yet"}</h2>
        {portfolio.published ? (
          <p>
            Anyone with this address can open it: <a href={`/p/${portfolio.slug}`}>{address}</a>
          </p>
        ) : portfolio.exists ? (
          <p className="muted">Only you can see it. Publishing makes it readable by anyone who has its address.</p>
        ) : (
          <p className="muted">
            {portfolio.fromResume && content.name ? "It has been filled in from your resume and profile. " : ""}Nothing is kept until you save, and nothing is public until you publish.
          </p>
        )}
        {unconfirmed && !portfolio.published && <p className="hint">Confirm your email address before publishing: open the link we emailed you.</p>}
        <div className="pf-actions">
          {portfolio.published ? (
            <>
              <button type="button" className="btn" disabled={busy !== ""} onClick={() => void navigator.clipboard?.writeText(address).then(() => setSaid("The address was copied."))}>
                Copy the address
              </button>
              <button type="button" className="btn" disabled={busy !== ""} aria-busy={busy === "publish"} onClick={() => void publish(false)}>
                Take it down
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-primary" disabled={busy !== "" || unconfirmed} aria-busy={busy === "publish"} onClick={() => setConfirm("publish")}>
              Publish…
            </button>
          )}
          <span className="save-status" role="status">
            {said}
          </span>
        </div>
      </section>

      {problems.length > 0 && (
        <div className="notice error" role="alert" ref={problemsRef} tabIndex={-1}>
          <div>
            <strong>{problems.length === 1 ? "One thing needs putting right." : `${problems.length} things need putting right.`}</strong>
            <ul className="plain-list">
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <div className="pf-layout" data-pane={pane}>
      <div className="tabs pf-panes" role="group" aria-label="Show">
        <button type="button" aria-pressed={pane === "edit"} onClick={() => setPane("edit")}>
          Edit
        </button>
        <button type="button" aria-pressed={pane === "preview"} onClick={() => setPane("preview")}>
          Preview
        </button>
      </div>

        <form className="profile pf-form" onSubmit={(e) => void save(e)} noValidate>
          <div className="job-tabs pf-tabs" role="tablist" aria-label="Parts of the portfolio" onKeyDown={onSectionKey}>
            {SECTIONS.map((t) => (
              <button
                key={t.id}
                ref={(el) => {
                  sectionRefs.current[t.id] = el;
                }}
                type="button"
                role="tab"
                id={`pf-tab-${t.id}`}
                aria-selected={section === t.id}
                aria-controls={`pf-panel-${t.id}`}
                tabIndex={section === t.id ? 0 : -1}
                onClick={() => chooseSection(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div {...panel("about")}>
          <section className="card" aria-labelledby="pf-e-about">
            <h2 id="pf-e-about">About you</h2>
            <div className="edit-grid">
              {field("pf-name", "Name", content.name, (v) => set({ name: v }), L.name)}
              {field("pf-headline", "What you do, in a line", content.headline, (v) => set({ headline: v }), L.headline, { optional: true, placeholder: "Senior backend engineer" })}
              {field("pf-location", "Location", content.location, (v) => set({ location: v }), L.location, { optional: true })}
            </div>
            <div className="field">
              <label htmlFor="pf-about-text">
                Introduction <span className="optional">(optional)</span>
              </label>
              <textarea id="pf-about-text" className="textarea" rows={5} maxLength={L.about} value={content.about} onChange={(e) => set({ about: e.target.value })} aria-describedby="pf-about-hint" />
              <span id="pf-about-hint" className="hint">
                A paragraph or two in your own words. Leave a blank line between paragraphs.
              </span>
            </div>
          </section>
          </div>

          <div {...panel("contact")}>
          <section className="card" aria-labelledby="pf-e-contact">
            <h2 id="pf-e-contact">Contact and links</h2>
            <p className="hint">Your phone number is never put on the page. Your email address is on it only if you tick the box.</p>
            <div className="edit-grid">
              {field("pf-email", "Email address", content.email, (v) => set({ email: v }), L.email, { optional: true, type: "email" })}
              <label className="choice" htmlFor="pf-show-email">
                <input id="pf-show-email" type="checkbox" checked={content.showEmail} onChange={(e) => set({ showEmail: e.target.checked })} />
                <span>Show my email address on the page</span>
              </label>
            </div>
            {content.links.map((link, i) => (
              <fieldset key={i} className="edit-entry">
                <legend>Link {i + 1}</legend>
                <div className="edit-grid">
                  {field(`pf-link-label-${i}`, "What it is", link.label, (v) => setItem("links", i, { label: v }), L.label, { placeholder: "GitHub" })}
                  {field(`pf-link-url-${i}`, "Web address", link.url, (v) => setItem("links", i, { url: v }), L.url, { placeholder: "https://github.com/your-name" })}
                </div>
                <div className="edit-entry-actions">
                  <button type="button" className="btn btn-sm btn-danger" onClick={() => remove("links", i)}>
                    Remove<span className="sr-only"> link {i + 1}</span>
                  </button>
                </div>
              </fieldset>
            ))}
            {content.links.length < L.links && (
              <div>
                <button type="button" className="btn btn-sm" onClick={() => set({ links: [...content.links, { label: "", url: "" }] })}>
                  Add a link
                </button>
              </div>
            )}
          </section>
          </div>

          <div {...panel("skills")}>
          <section className="card" aria-labelledby="pf-e-skills">
            <h2 id="pf-e-skills">Skills</h2>
            <div className="field">
              <label htmlFor="pf-skills-text">Skills to show, with commas between</label>
              <textarea
                id="pf-skills-text"
                className="textarea"
                rows={3}
                defaultValue={fromList(content.skills)}
                key={`skills-${version}`}
                onChange={(e) => set({ skills: toList(e.target.value).slice(0, L.skills) })}
                aria-describedby="pf-skills-hint"
              />
              <span id="pf-skills-hint" className="hint">
                Up to {L.skills}. Put the ones you most want to be found for first.
              </span>
            </div>
          </section>
          </div>

          <div {...panel("projects")}>
          <section className="card" aria-labelledby="pf-e-projects">
            <h2 id="pf-e-projects">Projects</h2>
            <p className="hint">The heart of a portfolio: what you built, what it was for, and a link to it when there is one.</p>
            {content.projects.map((project, i) => (
              <fieldset key={i} className="edit-entry">
                <legend>{project.name || `Project ${i + 1}`}</legend>
                <div className="edit-grid">
                  {field(`pf-project-name-${i}`, "Name", project.name, (v) => setItem("projects", i, { name: v }), L.title)}
                  {field(`pf-project-url-${i}`, "Link", project.url, (v) => setItem("projects", i, { url: v }), L.url, { optional: true, placeholder: "https://…" })}
                </div>
                <div className="field">
                  <label htmlFor={`pf-project-text-${i}`}>What it is and what you did</label>
                  <textarea id={`pf-project-text-${i}`} className="textarea" rows={3} maxLength={L.summary} value={project.description} onChange={(e) => setItem("projects", i, { description: e.target.value })} />
                </div>
                {field(`pf-project-tech-${i}`, "Built with, with commas between", fromList(project.technologies), (v) => setItem("projects", i, { technologies: toList(v).slice(0, L.technologies) }), 400, { optional: true })}
                <div className="edit-entry-actions">
                  {shown(`pf-project-shown-${i}`, project.shown, (v) => setItem("projects", i, { shown: v }), project.name || `project ${i + 1}`)}
                  <button type="button" className="btn btn-sm btn-danger" onClick={() => remove("projects", i)}>
                    Remove<span className="sr-only"> {project.name || `project ${i + 1}`}</span>
                  </button>
                </div>
              </fieldset>
            ))}
            {content.projects.length < L.projects && (
              <div>
                <button type="button" className="btn btn-sm" onClick={() => set({ projects: [...content.projects, { ...EMPTY_PROJECT }] })}>
                  Add a project
                </button>
              </div>
            )}
          </section>
          </div>

          <div {...panel("experience")}>
          <section className="card" aria-labelledby="pf-e-experience">
            <h2 id="pf-e-experience">Experience</h2>
            {content.experience.map((role, i) => {
              const what = [role.title, role.organisation].filter(Boolean).join(" · ") || `Position ${i + 1}`;
              return (
                <fieldset key={i} className="edit-entry">
                  <legend>{what}</legend>
                  <div className="edit-grid">
                    {field(`pf-role-title-${i}`, "Job title", role.title, (v) => setItem("experience", i, { title: v }), L.title)}
                    {field(`pf-role-org-${i}`, "Where", role.organisation, (v) => setItem("experience", i, { organisation: v }), L.title)}
                    {field(`pf-role-period-${i}`, "When", role.period, (v) => setItem("experience", i, { period: v }), L.period, { optional: true, placeholder: "2022 – Present" })}
                  </div>
                  <div className="field">
                    <label htmlFor={`pf-role-points-${i}`}>
                      Highlights, one a line <span className="optional">(optional)</span>
                    </label>
                    <textarea
                      id={`pf-role-points-${i}`}
                      className="textarea"
                      rows={3}
                      defaultValue={fromList(role.points, "\n")}
                      key={`points-${i}-${version}-${content.experience.length}`}
                      onChange={(e) => setItem("experience", i, { points: toList(e.target.value, true).slice(0, L.points) })}
                    />
                  </div>
                  <div className="edit-entry-actions">
                    {shown(`pf-role-shown-${i}`, role.shown, (v) => setItem("experience", i, { shown: v }), what)}
                    <button type="button" className="btn btn-sm btn-danger" onClick={() => remove("experience", i)}>
                      Remove<span className="sr-only"> {what}</span>
                    </button>
                  </div>
                </fieldset>
              );
            })}
            {content.experience.length < L.experience && (
              <div>
                <button type="button" className="btn btn-sm" onClick={() => set({ experience: [...content.experience, { ...EMPTY_EXPERIENCE }] })}>
                  Add a position
                </button>
              </div>
            )}
          </section>
          </div>

          <div {...panel("education")}>
          <section className="card" aria-labelledby="pf-e-education">
            <h2 id="pf-e-education">Education</h2>
            {content.education.map((item, i) => {
              const what = [item.qualification, item.institution].filter(Boolean).join(" · ") || `Qualification ${i + 1}`;
              return (
                <fieldset key={i} className="edit-entry">
                  <legend>{what}</legend>
                  <div className="edit-grid">
                    {field(`pf-edu-what-${i}`, "Qualification", item.qualification, (v) => setItem("education", i, { qualification: v }), L.title)}
                    {field(`pf-edu-where-${i}`, "Where", item.institution, (v) => setItem("education", i, { institution: v }), L.title)}
                    {field(`pf-edu-when-${i}`, "When", item.period, (v) => setItem("education", i, { period: v }), L.period, { optional: true })}
                  </div>
                  <div className="edit-entry-actions">
                    {shown(`pf-edu-shown-${i}`, item.shown, (v) => setItem("education", i, { shown: v }), what)}
                    <button type="button" className="btn btn-sm btn-danger" onClick={() => remove("education", i)}>
                      Remove<span className="sr-only"> {what}</span>
                    </button>
                  </div>
                </fieldset>
              );
            })}
            {content.education.length < L.education && (
              <div>
                <button type="button" className="btn btn-sm" onClick={() => set({ education: [...content.education, { ...EMPTY_EDUCATION }] })}>
                  Add a qualification
                </button>
              </div>
            )}
          </section>
          </div>

          <div {...panel("page")}>
          <section className="card" aria-labelledby="pf-e-page">
            <h2 id="pf-e-page">Address and design</h2>
            <div className="field">
              <label htmlFor="pf-slug">Page address</label>
              <div className="pf-slug">
                <span aria-hidden="true">/p/</span>
                <input
                  id="pf-slug"
                  className="input"
                  maxLength={L.slugMax}
                  autoComplete="off"
                  spellCheck={false}
                  value={draft.slug}
                  onChange={(e) => setTop({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") })}
                  aria-describedby="pf-slug-hint"
                />
              </div>
              <span id="pf-slug-hint" className="hint">
                Small letters, digits and hyphens. {portfolio.published ? "Changing it changes the public address: the old one stops working." : "Usually your name."}
              </span>
            </div>
            <fieldset className="pf-designs">
              <legend>Design</legend>
              {portfolio.designs.map((d) => (
                <label key={d} className="choice" htmlFor={`pf-design-${d}`}>
                  <input id={`pf-design-${d}`} type="radio" name="pf-design" checked={draft.design === d} onChange={() => setTop({ design: d })} />
                  <span>
                    <strong>{DESIGN_LABELS[d]?.name ?? d}</strong>
                    <span className="hint"> {DESIGN_LABELS[d]?.note}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <label className="choice" htmlFor="pf-searchable">
              <input id="pf-searchable" type="checkbox" checked={draft.searchable} onChange={(e) => setTop({ searchable: e.target.checked })} />
              <span>
                Let search engines list the page
                <span className="hint"> Off, the page is still open to anyone with its address, but search engines are asked not to list it.</span>
              </span>
            </label>
          </section>
          </div>

          <div className="edit-bar">
            <span className="save-status" role="status">
              {dirty ? (portfolio.exists ? "You have unsaved changes." : "Not saved yet.") : ""}
            </span>
            <span className="apply-buttons">
              <button type="button" className="btn" disabled={busy !== ""} aria-busy={busy === "refill"} onClick={() => setConfirm("refill")}>
                Fill in again from my resume…
              </button>
              {portfolio.exists && (
                <button type="button" className="btn btn-danger" disabled={busy !== ""} onClick={() => setConfirm("delete")}>
                  Delete portfolio…
                </button>
              )}
              <button type="submit" className="btn btn-primary" disabled={busy !== "" || !dirty} aria-busy={busy === "save"}>
                {busy === "save" ? "Saving…" : "Save"}
              </button>
            </span>
          </div>
        </form>

        <section aria-label="Preview of the page" className="pf-preview pf-side">
          <p className="hint">The page as a visitor would see it, with what is in the form now.</p>
          <div className="pf-shell pf-shell-preview">
            <PortfolioPage content={publicView(content)} design={draft.design} preview />
          </div>
        </section>
      </div>

      <p className="hint">
        The resume and profile it starts from are on your <Link href="/profile">Profile</Link>.
      </p>

      <ConfirmDialog
        open={confirm === "publish"}
        title="Publish your portfolio?"
        confirmLabel="Publish"
        message={
          <>
            <p>
              Anyone who has the address <strong>/p/{draft.slug}</strong> will be able to read the page: your name, what you chose to show of your work
              {content.showEmail ? ", and your email address" : ""}. {draft.searchable ? "Search engines may list it." : "Search engines are asked not to list it."}
            </p>
            <p>You can take it down again at any time.{dirty ? " Your unsaved changes are saved first." : ""}</p>
          </>
        }
        onConfirm={() => void publish(true)}
        onClose={() => setConfirm("")}
      />
      <ConfirmDialog
        open={confirm === "refill"}
        title="Fill in again from your resume?"
        confirmLabel="Fill in again"
        message={<p>Everything in this form is replaced by what your resume and profile say now, including anything you typed here. Nothing is saved until you save.</p>}
        onConfirm={() => void refill()}
        onClose={() => setConfirm("")}
      />
      <ConfirmDialog
        open={confirm === "delete"}
        title="Delete your portfolio?"
        danger
        confirmLabel="Delete portfolio"
        message={<p>The page stops existing{portfolio.published ? " for everyone" : ""} and its address is free for someone else to use. Your resume and profile are not touched.</p>}
        onConfirm={() => void destroy()}
        onClose={() => setConfirm("")}
      />
    </AppShell>
  );
}
