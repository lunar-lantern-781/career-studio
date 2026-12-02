import { describe, expect, it } from "vitest";
import {
  changeTypeLabel,
  checkExperience,
  experienceLabel,
  pageTargetNote,
  samePagesLabel,
  suggestedSkillIds,
  jobResumeStatus,
  isAddition,
  newPointCount,
  keywordSummary,
  parseKeywords,
  type KeywordMatch,
  droppedLabel,
  importanceLabel,
  initialSelection,
  toggleSelection,
  type Tailoring,
  isWebLink,
  mapPositionErrors,
  matchLabel,
  methodLabel,
  splitRequirements,
  toCreateBody,
  validatePosition,
  type Requirement,
} from "./jobs";

const description = "We need an engineer with C# and SQL Server experience for a banking client.";
const blank = { title: "", clientName: "", description: "", keywords: "", notes: "" };

const req = (skill: string, importance: Requirement["importance"], status: Requirement["status"]): Requirement => ({
  skill,
  importance,
  status,
  profileSkill: status === "have" ? skill : null,
  evidence: "",
});

describe("validatePosition", () => {
  it("accepts a title and a real description, with or without a client", () => {
    expect(validatePosition({ ...blank, title: "Engineer", description })).toEqual({});
    expect(validatePosition({ ...blank, title: "Engineer", clientName: "Contoso", description })).toEqual({});
  });
  it("requires a title and enough description, counting trimmed text", () => {
    const errors = validatePosition({ ...blank, title: "   ", description: "   short   " });
    expect(errors.title).toBe("Enter the job title.");
    expect(errors.description).toContain("Paste the job description");
  });
  it("enforces the length limits at the boundary", () => {
    const ok = { ...blank, title: "t".repeat(200), clientName: "c".repeat(200), description: "d".repeat(20_000) };
    expect(validatePosition(ok)).toEqual({});
    const errors = validatePosition({ ...blank, title: "t".repeat(201), clientName: "c".repeat(201), description: "d".repeat(20_001) });
    expect(Object.keys(errors).sort()).toEqual(["clientName", "description", "title"]);
    expect(errors.description).toContain("20,000");
  });
  it("limits the number and length of keywords and the length of notes", () => {
    const base = { ...blank, title: "Engineer", description };
    const many = Array.from({ length: 25 }, (_, i) => `k${i}`).join(", ");
    expect(validatePosition({ ...base, keywords: many, notes: "n".repeat(1_000) })).toEqual({});
    expect(validatePosition({ ...base, keywords: `${many}, one more` }).keywords).toBe("Give at most 25 keywords.");
    expect(validatePosition({ ...base, keywords: "k".repeat(61) }).keywords).toContain("60 characters");
    expect(validatePosition({ ...base, notes: "n".repeat(1_001) }).notes).toContain("1,000");
  });
});

describe("parseKeywords", () => {
  it("splits on commas, semicolons and new lines, tidies spacing and drops blanks and repeats", () => {
    expect(parseKeywords(" payments , PCI   DSS;\nKafka\n\n payments, PAYMENTS ,")).toEqual(["payments", "PCI DSS", "Kafka"]);
    expect(parseKeywords("   ")).toEqual([]);
  });
});

describe("toCreateBody / mapPositionErrors", () => {
  it("trims values and sends a blank client as null", () => {
    expect(toCreateBody({ ...blank, title: " Engineer ", clientName: "  ", description: ` ${description} ` })).toEqual({
      title: "Engineer",
      clientName: null,
      description,
      keywords: [],
      notes: null,
    });
    expect(toCreateBody({ ...blank, title: "E", description, keywords: "a, b", notes: " Lead with x. " })).toMatchObject({
      keywords: ["a", "b"],
      notes: "Lead with x.",
    });
  });
  it("maps server errors to fields and keeps the rest", () => {
    expect(mapPositionErrors({ title: ["Bad title."], description: ["Too long."], keywords: ["Too many."], something: ["Else."] })).toEqual({
      errors: { title: "Bad title.", description: "Too long.", keywords: "Too many." },
      other: ["Else."],
    });
  });
});

describe("splitRequirements", () => {
  it("separates covered from missing and lists required ones first, keeping their order otherwise", () => {
    const split = splitRequirements([
      req("A", "nice", "have"),
      req("B", "must", "missing"),
      req("C", "must", "have"),
      req("D", "nice", "missing"),
      req("E", "must", "missing"),
    ]);
    expect(split.have.map((r) => r.skill)).toEqual(["C", "A"]);
    expect(split.missing.map((r) => r.skill)).toEqual(["B", "E", "D"]);
  });
  it("handles an empty list", () => {
    expect(splitRequirements([])).toEqual({ have: [], missing: [] });
  });
});

describe("labels", () => {
  it("describes the score in words", () => {
    expect(matchLabel(100, 5)).toBe("Strong match");
    expect(matchLabel(80, 5)).toBe("Strong match");
    expect(matchLabel(79, 5)).toBe("Partial match");
    expect(matchLabel(55, 5)).toBe("Partial match");
    expect(matchLabel(54, 5)).toBe("Weak match");
    expect(matchLabel(0, 0)).toBe("Nothing to compare");
  });
  it("names importance and the method used", () => {
    expect(importanceLabel("must")).toBe("Required");
    expect(importanceLabel("nice")).toBe("Nice to have");
    expect(methodLabel({ method: "ai", model: "some-model" })).toBe("Analysed by the AI agent (some-model)");
    expect(methodLabel({ method: "ai", model: null })).toBe("Analysed by the AI agent");
    expect(methodLabel({ method: "basic", model: null })).toBe("Basic analysis (named skills only)");
  });
});

describe("isWebLink", () => {
  it("accepts http and https only", () => {
    expect(isWebLink("https://contoso.example/about")).toBe(true);
    expect(isWebLink("HTTP://contoso.example")).toBe(true);
    for (const bad of ["javascript:alert(1)", "data:text/html,x", "/relative", "ftp://x.example", " https://x.example", ""]) expect(isWebLink(bad)).toBe(false);
  });
});

describe("tailoring helpers", () => {
  const tailoring: Tailoring = {
    id: "t1",
    status: "proposed",
    method: "ai",
    model: null,
    createdAt: "2026-12-01T00:00:00Z",
    droppedCount: 0,
    tailoredResume: null,
    warnings: [],
    changes: ["a", "b", "c"].map((id) => ({ id, type: "rewrite_bullet", where: "Job", before: "x", after: "y", reason: "r", decision: null })),
  };
  it("names each kind of change", () => {
    expect(changeTypeLabel("rewrite_bullet")).toBe("Reworded bullet point");
    expect(changeTypeLabel("rewrite_summary")).toBe("Reworded summary");
    expect(changeTypeLabel("reorder_skills")).toBe("Reordered skills");
    expect(changeTypeLabel("add_skill")).toBe("Added skill from your profile");
    expect(changeTypeLabel("add_bullet")).toBe("New bullet point");
    expect(isAddition("add_bullet")).toBe(true);
    expect(isAddition("rewrite_bullet")).toBe(false);
    expect(newPointCount({ changes: [{ type: "add_bullet" }, { type: "add_skill" }, { type: "add_bullet" }] } as unknown as Tailoring)).toBe(2);
  });
  it("sums up the keyword match and separates what can be added from what cannot", () => {
    const match: KeywordMatch = {
      before: 40,
      after: 60,
      terms: [
        { term: "C#", status: "covered", inProfile: true },
        { term: "SQL Server", status: "covered", inProfile: true },
        { term: "Terraform", status: "added", inProfile: true },
        { term: "Azure", status: "missing", inProfile: true },
        { term: "Kafka", status: "missing", inProfile: false },
      ],
    };
    const proposed = keywordSummary(match, false);
    expect(proposed.headline).toBe("Keyword match: 40% now, 60% with all of these changes (3 of 5).");
    expect(proposed).toMatchObject({ covered: ["C#", "SQL Server"], added: ["Terraform"], declined: ["Azure"], notYours: ["Kafka"], complete: false });
    expect(keywordSummary(match, true).headline).toContain("60% in the tailored resume");

    const full = keywordSummary({ before: 100, after: 100, terms: match.terms.slice(0, 1) }, false);
    expect(full.headline).toBe("Keyword match: 100% (1 of 1).");
    expect(full.complete).toBe(true);
    expect(keywordSummary({ before: 0, after: 0, terms: [] }, false)).toMatchObject({ headline: "No keywords were found to check.", complete: false });
  });
  it("explains refused proposals, in the singular and plural, and says nothing when there are none", () => {
    expect(droppedLabel(0)).toBe("");
    expect(droppedLabel(1)).toContain("1 proposal was left out because it added");
    expect(droppedLabel(3)).toContain("3 proposals were left out because they added");
  });
  it("starts with everything selected and toggles one at a time without duplicates", () => {
    const all = initialSelection(tailoring);
    expect(all).toEqual(["a", "b", "c"]);
    expect(toggleSelection(all, "b", false)).toEqual(["a", "c"]);
    expect(toggleSelection(["a"], "a", true)).toEqual(["a"]);
    expect(toggleSelection(["a"], "c", true)).toEqual(["a", "c"]);
    expect(toggleSelection([], "zzz", false)).toEqual([]);
  });
});

describe("suggested skills", () => {
  const tailoring = {
    changes: [
      { id: "a", type: "rewrite_bullet" },
      { id: "b", type: "add_skill" },
      { id: "c", type: "suggest_skill" },
    ],
  } as unknown as Tailoring;

  it("start unticked, unlike every other change", () => {
    expect(initialSelection(tailoring)).toEqual(["a", "b"]);
    expect(suggestedSkillIds(tailoring)).toEqual(["c"]);
    expect(isAddition("suggest_skill")).toBe(true);
    expect(changeTypeLabel("suggest_skill")).toBe("Skill the job asks for (not in your profile)");
  });
});

describe("page choice", () => {
  const resume = { id: "r", name: "Base resume", forThisJob: false, pages: 2 };

  it("defaults to the length of the resume being tailored", () => {
    expect(samePagesLabel(resume)).toBe("Same as the resume (2 pages)");
    expect(samePagesLabel(null)).toBe("Same as the resume");
    expect(pageTargetNote(null, resume)).toContain("kept to 2 pages");
    expect(pageTargetNote(1, resume)).toContain("kept to 1 page:");
    expect(changeTypeLabel("remove_bullet")).toBe("Bullet point taken out to fit the pages");
  });
});

describe("an experience added for a job", () => {
  const ok = { title: "Consultant", employer: "Tailspin", client: null, location: null, start: "2022-01", end: "2022-06", current: false, notes: null };

  it("needs a title, an employer and real months", () => {
    expect(checkExperience(ok)).toBeNull();
    expect(checkExperience({ ...ok, title: " " })).toBe("Enter the job title.");
    expect(checkExperience({ ...ok, employer: "" })).toBe("Enter the employer.");
    expect(checkExperience({ ...ok, start: "2022" })).toContain("month you started");
    expect(checkExperience({ ...ok, end: null })).toContain("month you left");
    expect(checkExperience({ ...ok, end: null, current: true })).toBeNull();
    expect(checkExperience({ ...ok, end: "2021-12" })).toBe("The end cannot be before the start.");
    expect(experienceLabel({ ...ok, current: true })).toBe("Consultant, Tailspin (2022-01 to now), 4 points");
    expect(experienceLabel({ ...ok, points: 6 })).toBe("Consultant, Tailspin (2022-01 to 2022-06), 6 points");
  });
});

describe("jobResumeStatus", () => {
  it("says which resume a job is tailored from", () => {
    expect(jobResumeStatus(null)).toContain("No resume yet");
    expect(jobResumeStatus({ id: "r", name: "Base resume", forThisJob: false })).toBe("Tailoring for this job starts from your base resume.");
    expect(jobResumeStatus({ id: "r", name: "x", forThisJob: true })).toContain("the resume you uploaded for it");
  });
});
