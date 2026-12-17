import { describe, expect, it } from "vitest";
import {
  blankExperience,
  buildApply,
  currentMonth,
  defaultChecked,
  joinMonth,
  mapServerErrors,
  mergeRecordChange,
  newestFirst,
  rangeLabel,
  removedSkills,
  reviewRows,
  skillYears,
  skillsOnlyNamedBy,
  splitMonth,
  validateCertification,
  validateExperience,
  validateLinks,
  validateProject,
  blankProject,
  blankCertification,
  webAddressError,
  formatMonths,
  fieldKey,
  tickedFields,
  safeHref,
} from "./profileRecords";
import type { ImportedRecords, ProfileDraft, ProfileSkillDto, SkillDraft } from "./profile";

const TODAY = "2026-12";
const skill = (id: string, name: string, patch: Partial<ProfileSkillDto> = {}): ProfileSkillDto => ({
  id, name, kind: "technology", group: null, level: "intermediate", years: null, topStrength: false, source: "manual", ...patch,
});

describe("months", () => {
  it("formats and splits", () => {
    expect(rangeLabel("2022-03", null, true)).toBe("Mar 2022 – Present");
    expect(rangeLabel("2019-01", "2021-06", false)).toBe("Jan 2019 – Jun 2021");
    expect(splitMonth("2022-03")).toEqual({ month: "03", year: "2022" });
    expect(joinMonth({ month: "", year: "" }, "Start").value).toBeNull();
    expect(joinMonth({ month: "", year: "2020" }, "Start").error).toMatch(/choose a month/);
    expect(joinMonth({ month: "05", year: "20" }, "Start").error).toMatch(/four-digit/);
    expect(currentMonth(new Date(2026, 11, 15))).toBe("2026-12");
  });
  it("orders newest first, ongoing leading, undated last", () => {
    const a = { id: "a", start: "2015-01", end: "2018-01", current: false };
    const b = { id: "b", start: "2019-01", end: null, current: true };
    const c = { id: "c", start: null, end: null, current: false };
    const d = { id: "d", start: "2018-02", end: "2020-01", current: false };
    expect(newestFirst([a, c, d, b]).map((x) => x.id)).toEqual(["b", "d", "a", "c"]);
  });
});

describe("validation", () => {
  it("requires employer and title, and orders the dates", () => {
    const errors = validateExperience(blankExperience(), TODAY);
    expect(Object.keys(errors).sort()).toEqual(["employer", "title"]);
    const f = { ...blankExperience(), employer: "A", title: "B", start: { month: "06", year: "2020" }, end: { month: "01", year: "2020" } };
    expect(validateExperience(f, TODAY).end).toMatch(/before the start/);
    expect(validateExperience({ ...f, end: { month: "", year: "" }, start: { month: "01", year: "2099" } }, TODAY).start).toMatch(/future/);
    expect(validateExperience({ ...f, current: true, end: { month: "01", year: "2001" } }, TODAY).end).toBeUndefined();
  });
  it("needs a project type and checks both links", () => {
    const f = { ...blankProject(), kind: "" as const, title: "Site", repositoryUrl: "ftp://x.com/a", liveUrl: "javascript:alert(1)" };
    const e = validateProject(f, TODAY);
    expect(e.kind).toBeDefined();
    expect(e.repositoryUrl).toBeDefined();
    expect(e.liveUrl).toBeDefined();
    expect(validateProject({ ...f, kind: "freelance", repositoryUrl: "github.com/a/b", liveUrl: "" }, TODAY)).toEqual({});
  });
  it("checks the expiry against the earned date", () => {
    const f = { ...blankCertification(), name: "AZ-900", earned: { month: "05", year: "2024" }, expires: { month: "01", year: "2023" } };
    expect(validateCertification(f).expires).toMatch(/before the date earned/);
  });
  it("accepts LinkedIn and GitHub only on their own sites", () => {
    expect(webAddressError("linkedin.com/in/avery", "LinkedIn link", "linkedin.com")).toBeNull();
    expect(webAddressError("https://www.linkedin.com/in/avery", "LinkedIn link", "linkedin.com")).toBeNull();
    expect(webAddressError("https://example.com/avery", "GitHub link", "github.com")).toMatch(/on github.com/);
    expect(webAddressError("mailto:a@b.com", "Website link")).toBeDefined();
    expect(webAddressError("", "Website link")).toBeNull();
    expect(validateLinks({ linkedin: "", github: "nope", portfolio: "", website: "" }).github).toBeDefined();
  });
  it("maps server paths onto fields", () => {
    expect(mapServerErrors({ "bullets[2]": ["Too long."], end: ["Bad."] }).fields).toEqual({ bullets: "Too long.", end: "Bad." });
  });
});

describe("skills and where they were used", () => {
  const kafka = skill("k", "Kafka", { source: "experience", usedIn: [{ kind: "experience", id: "job1", label: "Lead Engineer at Northwind" }] });
  const sql = skill("s", "SQL", { source: "manual", usedIn: [{ kind: "experience", id: "job1", label: "x" }] });
  const shared = skill("c", "C#", { source: "experience", usedIn: [{ kind: "experience", id: "job1", label: "x" }, { kind: "project", id: "p1", label: "y" }] });
  it("predicts which skills a delete takes with it", () => {
    expect(skillsOnlyNamedBy([kafka, sql, shared], "job1").map((s) => s.name)).toEqual(["Kafka"]);
    expect(skillsOnlyNamedBy([kafka], "other")).toEqual([]);
  });
  it("lists what a delete removed by comparing before and after", () => {
    expect(removedSkills([kafka, sql], [sql]).map((s) => s.name)).toEqual(["Kafka"]);
  });
  it("shows dated years first with the typed figure beside", () => {
    const uses = [{ kind: "experience" as const, id: "j", label: "J" }];
    expect(skillYears({ usedMonths: 72, years: 8, usedIn: uses }).text).toBe("6 yrs from your jobs (you said 8)");
    expect(skillYears({ usedMonths: 72, years: 6, usedIn: uses }).text).toBe("6 yrs from your jobs");
    expect(skillYears({ usedMonths: 8, years: null, usedIn: uses }).text).toBe("8 months from your jobs");
    expect(skillYears({ usedMonths: null, years: 5, usedIn: [] })).toEqual({ text: "5 yrs as you entered", dated: false, tied: false });
    expect(skillYears({ usedMonths: null, years: null, usedIn: [] }).text).toBe("Years not set");
  });
  it("keeps the form's edits and follows the server on which skills exist", () => {
    const sk = (id: string | null, name: string): SkillDraft => ({ key: id ?? name, id, name, kind: "technology", group: null, level: "intermediate", years: "", topStrength: false, source: "manual" });
    const base = { links: { linkedin: "", github: "", portfolio: "", website: "" }, fullName: "typed", currentTitle: "", currentClient: "", targetRole: "", roleCode: null, roleTitle: null, seniority: "" };
    const draft: ProfileDraft = { ...base, skills: [sk("1", "Go"), sk("2", "Gone"), sk(null, "Rust"), sk(null, "Kafka")] };
    const server: ProfileDraft = { ...base, fullName: "", skills: [sk("1", "Go"), sk("9", "Kafka")] };
    const merged = mergeRecordChange(draft, server);
    expect(merged.fullName).toBe("typed");
    expect(merged.skills.map((s) => s.name)).toEqual(["Go", "Rust", "Kafka"]);
  });
});

describe("fill from my resume", () => {
  const records: ImportedRecords = {
    links: { linkedin: "https://linkedin.com/in/a", github: null, portfolio: null, website: null },
    experience: [
      { status: "new", existingId: null, key: "e1", item: { employer: "Acme", title: "Dev", current: false, start: "2020-01", end: "2021-01", skills: ["Go"] } },
      { status: "same", existingId: "x", key: "e2", item: { employer: "Old", title: "Dev", current: false } },
      { status: "changed", existingId: "y", key: "e3", item: { employer: "Chg", title: "Dev", current: true } },
    ],
    projects: [{ status: "new", existingId: null, key: "p1", experienceKey: "e1", item: { kind: "personal", title: "Tool", current: false } }],
    education: [],
    certifications: [],
  };
  it("ticks only new items to begin with: changed ones need a tick, same ones are left out", () => {
    const rows = reviewRows(records, undefined);
    const checked = defaultChecked(rows);
    expect([...checked].sort()).toEqual(["experience:e1", "links:linkedin", "projects:p1"]); // changed items wait for a tick
  });
  it("applies only ticked items and never deletes: a changed item replaces its own record", () => {
    const theirs = { id: "y", employer: "Old name", client: null, title: "Dev", location: null, start: null, end: null, current: false, bullets: [], skills: [], source: "manual" as const };
    const body = buildApply(records, new Set(["experience:e1", fieldKey("experience:e3", "employer"), "experience:e2"]), "base-resume", { experience: [theirs] });
    expect(body.experience!.map((x) => [x.key, x.replaceId, x.fields])).toEqual([["e1", null, undefined], ["e3", "y", expect.arrayContaining(["employer"])]]);
    expect(body.projects).toEqual([]);
    expect(body.links).toBeNull();
    expect(body.source).toBe("base-resume");
  });
  it("marks a link that differs from the profile's as changed", () => {
    const rows = reviewRows(records, { links: { linkedin: "https://linkedin.com/in/other", github: null, portfolio: null, website: null } });
    expect(rows.find((r) => r.section === "links")?.status).toBe("changed");
  });
});

describe("changed items: the diff and the fields sent", () => {
  const existing = { id: "x1", employer: "Acme", client: null, title: "Dev", location: null, start: "2020-01", end: null, current: true, bullets: ["Edited by me."], skills: [{ id: "s", name: "Go" }], source: "manual" as const };
  const records: ImportedRecords = {
    links: null,
    experience: [{ status: "changed", existingId: "x1", key: "e1", item: { employer: "Acme", title: "Dev", current: true, start: "2020-01", client: "Contoso", bullets: ["From the resume."], skills: ["Go"] } }],
    projects: [], education: [], certifications: [],
  };
  it("lists only the fields that differ, old and new", () => {
    const row = reviewRows(records, { experience: [existing] })[0]!;
    expect(row.diffs.map((d) => [d.field, d.from, d.to])).toEqual([["client", "Not set", "Contoso"], ["bullets", "Edited by me.", "From the resume."]]);
  });
  it("sends only the ticked fields; nothing ticked sends nothing", () => {
    const base = { experience: [existing] };
    const id = "experience:e1";
    expect(buildApply(records, new Set(), "base-resume", base).experience).toEqual([]);
    const body = buildApply(records, new Set([fieldKey(id, "bullets")]), "base-resume", base);
    expect(body.experience).toEqual([{ replaceId: "x1", key: "e1", item: records.experience[0]!.item, experienceKey: null, fields: ["bullets"] }]);
    expect(tickedFields(reviewRows(records, base)[0]!, new Set([fieldKey(id, "client"), fieldKey(id, "bullets")]))).toEqual(["client", "bullets"]);
  });
  it("defaults a new project to Personal, so Save works with no change to Type", () => {
    expect(blankProject().kind).toBe("personal");
    expect(validateProject({ ...blankProject(), title: "Tool" }, TODAY)).toEqual({});
  });
  it("leaves out fields where the resume says nothing, ticks the ones that fill a blank, and says nothing changes when none are left", () => {
    const profileJob = { ...existing, client: null, location: "Chicago", bullets: ["Edited by me."] };
    const resume: ImportedRecords = {
      ...records,
      experience: [{ status: "changed", existingId: "x1", key: "e1", item: { employer: "Acme", title: "Dev", current: true, start: "2020-01", client: "Contoso", location: null, bullets: ["From the resume."], skills: ["Go"] } }],
    };
    const row = reviewRows(resume, { experience: [profileJob] })[0]!;
    expect(row.diffs.map((d) => d.field)).toEqual(["client", "bullets"]); // location is Not set in the resume: left out
    const ticked = defaultChecked([row]);
    expect([...ticked]).toEqual([fieldKey(row.id, "client")]); // the blank is filled; replacing the edited bullets waits for a tick
    const same: ImportedRecords = { ...records, experience: [{ status: "changed", existingId: "x1", key: "e1", item: { employer: "Acme", title: "Dev", current: true, start: "2020-01", location: null } }] };
    const none = reviewRows(same, { experience: [profileJob] })[0]!;
    expect(none.diffs).toEqual([]);
    expect(buildApply(same, new Set([none.id]), "base-resume", { experience: [profileJob] }).experience).toEqual([]);
  });
  it("shows 23 months as 1.9 yrs, not 1", () => {
    expect(formatMonths(23)).toBe("1.9 yrs");
    expect(formatMonths(12)).toBe("1 yr");
    expect(formatMonths(75)).toBe("6 yrs");
  });
});

describe("a record change while the form has unsaved edits", () => {
  const base = { links: { linkedin: "", github: "", portfolio: "", website: "" }, fullName: "", currentTitle: "", currentClient: "", targetRole: "", roleCode: null, roleTitle: null, seniority: "", skills: [] };
  it("takes links the server added unless the person edited that link here", () => {
    const before: ProfileDraft = { ...base };
    const draft: ProfileDraft = { ...base, currentTitle: "Typed title", links: { ...base.links, website: "typed.example.com" } };
    const server: ProfileDraft = { ...base, links: { linkedin: "https://linkedin.com/in/a", github: "https://github.com/a", portfolio: "", website: "https://other.example.com/" } };
    const merged = mergeRecordChange(draft, server, before);
    expect(merged.currentTitle).toBe("Typed title");
    expect(merged.links).toEqual({ linkedin: "https://linkedin.com/in/a", github: "https://github.com/a", portfolio: "", website: "typed.example.com" });
  });
});

describe("safeHref", () => {
  it("allows only saved http and https addresses", () => {
    expect(safeHref("https://linkedin.com/in/a")).toBe("https://linkedin.com/in/a");
    expect(safeHref("javascript:alert(1)")).toBeNull();
    expect(safeHref("data:text/html,x")).toBeNull();
    expect(safeHref("linkedin.com/in/a")).toBeNull();
    expect(safeHref(null)).toBeNull();
  });
});
