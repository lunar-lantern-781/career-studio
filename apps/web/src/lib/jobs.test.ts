import { describe, expect, it } from "vitest";
import {
  changeTypeLabel,
  arrangeChanges,
  followNewPoints,
  versionsLabel,
  tailorSteps,
  stepState,
  needsConfirmation,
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
  initialAnswered,
  unanswered,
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
  claimsUnstatedSkill,
  listOf,
  type TailoringChange,
  nextStep,
  stageCounts,
  stageOf,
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

describe("points that claim a skill their position does not state", () => {
  const change = (id: string, type: TailoringChange["type"], more: Partial<TailoringChange> = {}): TailoringChange => ({
    id, type, where: "Lead Engineer · Northwind", before: "", after: "x", reason: "", decision: null, ...more,
  });
  const tailoring = (changes: TailoringChange[]) => ({ changes }) as Tailoring;

  it("no new point starts ticked: each waits for a yes or a no", () => {
    const t = tailoring([change("a", "add_bullet"), change("b", "add_bullet", { unstated: ["Docker"] }), change("c", "rewrite_bullet"), change("d", "suggest_skill")]);
    expect(initialSelection(t)).toEqual(["c"]);
    expect(initialAnswered(t)).toEqual([]);
    expect(unanswered(t, []).map((c) => c.id)).toEqual(["a", "b"]);
    // Answering one, either way, leaves the other waiting; a skill outside the profile is opt-in and never waits.
    expect(unanswered(t, ["a"]).map((c) => c.id)).toEqual(["b"]);
    expect(unanswered(t, ["a", "b"])).toEqual([]);
    // Said beforehand on the form that the job's skills were used in that position: that point is answered yes. The other still waits.
    expect(initialSelection(t, true)).toEqual(["b", "c"]);
    expect(initialAnswered(t, true)).toEqual(["b"]);
    expect(unanswered(t, initialAnswered(t, true)).map((c) => c.id)).toEqual(["a"]);
    expect(claimsUnstatedSkill(t.changes[1]!)).toBe(true);
    expect(claimsUnstatedSkill(t.changes[0]!)).toBe(false);
    expect(claimsUnstatedSkill(change("e", "rewrite_bullet", { unstated: ["Docker"] }))).toBe(false);
  });

  it("only as many room-making removals start ticked as the ticked new points need", () => {
    const t = tailoring([
      change("a", "add_bullet"),
      change("b", "add_bullet", { unstated: ["Docker"] }),
      change("r1", "remove_bullet", { forNewPoints: true }),
      change("r2", "remove_bullet", { forNewPoints: true }),
      change("r0", "remove_bullet"),
    ]);
    // No new point is ticked to begin with, so neither of the removals that only make room for them is.
    expect(initialSelection(t)).toEqual(["r0"]);
    // Say yes to one of the two, and one of the two room-making removals follows it.
    expect(followNewPoints(t, [...initialSelection(t), "a"], new Set())).toEqual(["a", "r1", "r0"]);
  });

  it("names skills in a sentence", () => {
    expect(listOf(["Docker"])).toBe("Docker");
    expect(listOf(["Docker", "Azure"])).toBe("Docker and Azure");
    expect(listOf(["Docker", "Azure", "Kafka"])).toBe("Docker, Azure and Kafka");
  });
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
      other: ["Something: Else."],
    });
  });
  it("names an unmapped field and never shows an internal one", () => {
    expect(mapPositionErrors({ clientKey: ["A key of 8 to 64 letters is needed."], resumeFile: ["Choose a Word or PDF file."] }).other).toEqual([
      "Resume file: Choose a Word or PDF file.",
    ]);
  });
  it("says how many characters the description has and needs", () => {
    expect(validatePosition({ title: "A", clientName: "", description: "Too short.", keywords: "", notes: "" }).description).toBe(
      "Paste the job description: at least 50 characters, about three sentences. It has 10 now.",
    );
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
    expect(methodLabel({ method: "ai", model: "some-model" })).toBe("Analyzed by the AI agent (some-model)");
    expect(methodLabel({ method: "ai", model: null })).toBe("Analyzed by the AI agent");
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

describe("reviewing proposed changes", () => {
  const change = (id: string, type: string, where = "Job A", forNewPoints = false) => ({ id, type, where, before: "b", after: "a", reason: "r", decision: null, forNewPoints });
  const tailoring = {
    changes: [
      change("w1", "rewrite_bullet", "Job A"), change("w2", "rewrite_bullet", "Job B"), change("w3", "rewrite_summary", "Summary"), change("w4", "rewrite_bullet", "Job A"),
      change("p1", "add_bullet", "Job A"), change("p2", "add_bullet", "Job B"), change("p3", "add_bullet", "Job A"), change("p4", "add_bullet", "Job A"),
      change("k1", "add_skill", "Skills"), change("s1", "suggest_skill", "Skills"),
      change("r1", "remove_bullet", "Job B"), change("r2", "remove_bullet", "Job B", true), change("r3", "remove_bullet", "Job A", true),
    ],
  } as unknown as Tailoring;

  it("starts with what only rewords or trims ticked; nothing that says something new about the person is", () => {
    // New points wait for an answer, a skill outside the profile is opt-in, and the removals that only make room for new points wait with them.
    expect(initialSelection(tailoring)).toEqual(["w1", "w2", "w3", "w4", "k1", "r1"]);
    expect(unanswered(tailoring, []).map((c) => c.id)).toEqual(["p1", "p2", "p3", "p4"]);
    expect(needsConfirmation({ type: "add_bullet" })).toBe(true);
    expect(needsConfirmation({ type: "add_skill" })).toBe(false);
  });

  it("arranges them by what they are and where they apply", () => {
    const a = arrangeChanges(tailoring);
    expect(a.suggestedSkills.map((c) => c.id)).toEqual(["s1"]);
    expect(a.newPoints.map((g) => [g.where, g.changes.map((c) => c.id)])).toEqual([["Job A", ["p1", "p3", "p4"]], ["Job B", ["p2"]]]);
    expect(a.wording.map((g) => [g.where, g.changes.length])).toEqual([["Job A", 2], ["Job B", 1], ["Summary", 1]]);
    expect(a.profileSkills.map((c) => c.id)).toEqual(["k1"]);
    expect(a.removals.map((g) => g.where)).toEqual(["Job B", "Job A"]);
  });

  it("keeps the room-making removals in step with the new points", () => {
    // With yes said to every new point.
    const none = new Set<string>();
    const all = followNewPoints(tailoring, [...initialSelection(tailoring), "p1", "p2", "p3", "p4"], none);
    expect(all).toEqual(expect.arrayContaining(["r2", "r3"]));
    expect(followNewPoints(tailoring, all, none)).toEqual(all);
    const without = (...ids: string[]) => all.filter((id) => !ids.includes(id));
    // No new points: neither room-making removal is needed. The ordinary removal stays.
    const bare = followNewPoints(tailoring, without("p1", "p2", "p3", "p4"), none);
    expect(bare).toEqual(["w1", "w2", "w3", "w4", "k1", "r1"]);
    // One of four new points: a quarter of two removals, rounded up, is one.
    expect(followNewPoints(tailoring, [...bare, "p1"], none)).toContain("r2");
    expect(followNewPoints(tailoring, [...bare, "p1"], none)).not.toContain("r3");
    // One the person set by hand stays as they set it.
    expect(followNewPoints(tailoring, without("p1", "p2", "p3", "p4"), new Set(["r3"]))).toContain("r3");
  });
});

describe("jobResumeStatus", () => {
  it("says which resume a job is tailored from", () => {
    expect(jobResumeStatus(null)).toContain("No resume yet");
    expect(jobResumeStatus({ id: "r", name: "Base resume", forThisJob: false })).toBe("Tailoring for this job starts from your base resume.");
    expect(jobResumeStatus({ id: "r", name: "x", forThisJob: true })).toContain("the resume you uploaded for it");
  });
});

describe("the steps of the new-job form", () => {
  const ids = (run: Parameters<typeof tailorSteps>[0]) => tailorSteps(run).map((s) => s.id);
  it("lists only the steps that will really run", () => {
    expect(ids({ mode: "quick", upload: false, experiences: 0, research: false })).toEqual(["save", "analyze", "propose", "create"]);
    expect(ids({ mode: "review", upload: true, experiences: 2, research: true })).toEqual(["save", "resume", "experience", "research", "analyze", "propose"]);
    expect(ids({ mode: "save", upload: true, experiences: 1, research: true })).toEqual(["save", "resume", "experience"]);
  });
  it("marks steps before the current one done and the ones after it still to come", () => {
    const steps = tailorSteps({ mode: "quick", upload: false, experiences: 0, research: false });
    expect(steps.map((s) => stepState(steps, "propose", s.id))).toEqual(["done", "done", "current", "todo"]);
    expect(steps.map((s) => stepState(steps, null, s.id))).toEqual(["todo", "todo", "todo", "todo"]);
  });
});

describe("versionsLabel", () => {
  const when = (iso: string) => `at ${iso}`;
  it("counts the resumes tailored for a job and says when the last one was made", () => {
    expect(versionsLabel({}, when)).toBe("Not tailored yet");
    expect(versionsLabel({ tailoredCount: 0, lastTailoredAt: null }, when)).toBe("Not tailored yet");
    expect(versionsLabel({ tailoredCount: 1, lastTailoredAt: "T1" }, when)).toBe("1 version, last at T1");
    expect(versionsLabel({ tailoredCount: 3, lastTailoredAt: "T2" }, when)).toBe("3 versions, last at T2");
    expect(versionsLabel({ tailoredCount: 2, lastTailoredAt: null }, when)).toBe("2 versions");
  });
});

describe("where an application stands", () => {
  it("reads an unknown or missing stage as saved, and counts jobs at each stage", () => {
    expect(stageOf({})).toBe("saved");
    expect(stageOf({ stage: "hired" })).toBe("saved");
    expect(stageOf({ stage: "offer" })).toBe("offer");
    expect(stageCounts([{ stage: "applied" }, { stage: "applied" }, {}, { stage: "closed" }, { stage: "nonsense" }])).toEqual({ saved: 2, applied: 2, interviewing: 0, offer: 0, closed: 1 });
  });

  it("names the one next thing to do for a job, and where it is done", () => {
    const a = (over: object) => nextStep({ id: "j1", analysis: null, ...over });
    expect(a({ stage: "saved", tailoredCount: 0 })).toEqual({ text: "Tailor your resume for it", href: "/jobs/j1#tailor" });
    expect(a({ tailoredCount: 0 })?.href).toBe("/jobs/j1#tailor"); // no stage yet is saved
    expect(a({ stage: "saved", tailoredCount: 2 })).toEqual({ text: "Send your resume, then mark it applied", href: "/jobs/j1#reply" });
    // Applied with a resume of their own, never tailored here: there is no point sending them back to tailor.
    expect(a({ stage: "applied", tailoredCount: 0 })?.href).toBe("/jobs/j1#prepare");
    expect(a({ stage: "applied", tailoredCount: 1 })?.text).toBe("Prepare for the interview");
    expect(a({ stage: "applied", tailoredCount: 1, hasPrep: true })?.text).toBe("Go over your interview notes while you wait");
    expect(a({ stage: "interviewing", tailoredCount: 0 })?.text).toBe("Prepare for the interview");
    expect(a({ stage: "interviewing", hasPrep: true })).toEqual({ text: "Go over your interview notes", href: "/jobs/j1#prepare" });
    expect(a({ stage: "offer" })?.text).toMatch(/^You have an offer/);
    expect(a({ stage: "closed", tailoredCount: 0 })).toBeNull();
  });
});
