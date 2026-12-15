import { describe, expect, it } from "vitest";
import {
  LIMITS,
  addSkill,
  applyImport,
  applyServerErrors,
  checkResumeFile,
  defaultChoice,
  planImport,
  type ResumeImport,
  becauseLabel,
  groupForView,
  highlightParts,
  isEmptyProfile,
  skillMeta,
  seniorityLabel,
  canMarkTop,
  fromDto,
  hasSkill,
  parseYears,
  removeSkill,
  removeSkillByName,
  snapshot,
  toSaveBody,
  topStrengthCount,
  updateSkill,
  validate,
  type ProfileDraft,
  type ProfileDto,
  type SkillDraft,
} from "./profile";

let n = 0;
const key = () => `k${++n}`;
const skill = (name: string, patch: Partial<SkillDraft> = {}): SkillDraft => ({
  key: key(),
  id: null,
  name,
  kind: "technology",
  group: null,
  level: "intermediate",
  years: "",
  topStrength: false,
  source: "manual",
  ...patch,
});
const draft = (skills: SkillDraft[] = [], patch: Partial<ProfileDraft> = {}): ProfileDraft => ({
  links: { linkedin: "", github: "", portfolio: "", website: "" },
  fullName: "",
  currentTitle: "",
  currentClient: "",
  targetRole: "",
  roleCode: null,
  roleTitle: null,
  seniority: "",
  skills,
  ...patch,
});

const dto: ProfileDto = {
  baseResume: null,
  fullName: "Avery Example",
  currentTitle: "Software Engineer",
  currentClient: "Contoso",
  targetRole: "Software Engineer",
  roleCode: "15-1252.00",
  roleTitle: "Software Developers",
  seniority: "senior",
  updatedAt: "2026-11-30T00:00:00Z",
  skills: [
    { id: "a", name: "C#", kind: "technology", group: "Dev", level: "expert", years: 12, topStrength: true, source: "role" },
    { id: "b", name: "Mentoring", kind: "professional", group: null, level: "advanced", years: null, topStrength: false, source: "manual" },
  ],
};

describe("fromDto / toSaveBody", () => {
  it("round-trips a server profile without changes", () => {
    const body = toSaveBody(fromDto(dto));
    expect(body).toEqual({
      fullName: "Avery Example",
      currentTitle: "Software Engineer",
      currentClient: "Contoso",
      targetRole: "Software Engineer",
      roleCode: "15-1252.00",
      seniority: "senior",
      // Links are always sent; an empty one is null (not set).
      links: { linkedin: null, github: null, portfolio: null, website: null },
      skills: dto.skills,
    });
  });
  it("sends blanks as null and tidies names", () => {
    const body = toSaveBody(draft([skill("  React   Native ", { years: " 3 " })], { targetRole: "   " }));
    expect(body.targetRole).toBeNull();
    expect(body.seniority).toBeNull();
    expect(body.skills[0]).toMatchObject({ id: null, name: "React Native", years: 3 });
  });
});

describe("fromDto ordering", () => {
  it("puts top strengths first and keeps the saved order otherwise", () => {
    const mk = (name: string, topStrength: boolean) => ({ ...dto.skills[0]!, id: name, name, topStrength });
    const d = fromDto({ ...dto, skills: [mk("A", false), mk("B", true), mk("C", false), mk("D", true)] });
    expect(d.skills.map((s) => s.name)).toEqual(["B", "D", "A", "C"]);
  });
});

describe("snapshot", () => {
  it("is equal for equivalent drafts and differs after an edit", () => {
    const a = fromDto(dto);
    expect(snapshot(a)).toBe(snapshot(fromDto(dto)));
    expect(snapshot({ ...a, skills: updateSkill(a.skills, "a", { level: "advanced" }) })).not.toBe(snapshot(a));
    expect(snapshot({ ...a, seniority: "lead" })).not.toBe(snapshot(a));
  });
  it("notices an invalid years entry even though it would be sent as null", () => {
    const a = draft([skill("Go")]);
    expect(snapshot({ ...a, skills: updateSkill(a.skills, a.skills[0]!.key, { years: "abc" }) })).not.toBe(snapshot(a));
  });
});

describe("parseYears", () => {
  it("accepts blank and whole numbers in range", () => {
    expect(parseYears("")).toBeNull();
    expect(parseYears(" 0 ")).toBe(0);
    expect(parseYears("60")).toBe(60);
  });
  it("rejects everything else", () => {
    for (const bad of ["61", "-1", "2.5", "two", "1e1", "1000"]) expect(parseYears(bad)).toBe("invalid");
  });
});

describe("addSkill", () => {
  it("appends a tidy manual skill with defaults", () => {
    const r = addSkill([], { name: "  Type   Script " }, key);
    expect(r.ok && r.skills[0]).toMatchObject({ name: "Type Script", level: "intermediate", source: "manual", kind: "technology", id: null });
  });
  it("keeps the kind, group and source of a suggestion", () => {
    const r = addSkill([], { name: "Python", kind: "technology", group: "Languages", source: "role" }, key);
    expect(r.ok && r.skills[0]).toMatchObject({ group: "Languages", source: "role" });
  });
  it("rejects blanks, duplicates (ignoring case and spacing), long names and overflow", () => {
    const existing = [skill("TypeScript")];
    expect(addSkill(existing, { name: "   " }, key)).toMatchObject({ ok: false });
    expect(addSkill(existing, { name: " typescript " }, key)).toMatchObject({ ok: false, reason: expect.stringContaining("already") });
    expect(addSkill([], { name: "x".repeat(LIMITS.maxSkillName + 1) }, key)).toMatchObject({ ok: false });
    expect(addSkill([], { name: "x".repeat(LIMITS.maxSkillName) }, key)).toMatchObject({ ok: true });
    const full = Array.from({ length: LIMITS.maxSkills }, (_, i) => skill(`S${i}`));
    expect(addSkill(full, { name: "One more" }, key)).toMatchObject({ ok: false, reason: expect.stringContaining("at most") });
  });
});

describe("remove / update / has", () => {
  it("removes by key and by name without touching others", () => {
    const skills = [skill("A"), skill("B"), skill("C")];
    expect(removeSkill(skills, skills[1]!.key).map((s) => s.name)).toEqual(["A", "C"]);
    expect(removeSkillByName(skills, " c ").map((s) => s.name)).toEqual(["A", "B"]);
    expect(hasSkill(skills, "b")).toBe(true);
    expect(hasSkill(skills, "D")).toBe(false);
  });
  it("updates only the targeted skill and returns new objects", () => {
    const skills = [skill("A"), skill("B")];
    const next = updateSkill(skills, skills[0]!.key, { level: "expert" });
    expect(next[0]!.level).toBe("expert");
    expect(next[1]).toBe(skills[1]);
    expect(skills[0]!.level).toBe("intermediate");
  });
});

describe("top strengths", () => {
  it("allows marking until the limit, and always allows unmarking", () => {
    const skills = Array.from({ length: LIMITS.maxTopStrengths }, (_, i) => skill(`S${i}`, { topStrength: true }));
    const extra = skill("Extra");
    const all = [...skills, extra];
    expect(topStrengthCount(all)).toBe(LIMITS.maxTopStrengths);
    expect(canMarkTop(all, extra.key)).toBe(false);
    expect(canMarkTop(all, skills[0]!.key)).toBe(true);
    expect(canMarkTop([extra], extra.key)).toBe(true);
  });
});

describe("validate", () => {
  it("passes a normal draft", () => {
    expect(validate(draft([skill("C#", { years: "12" }), skill("Go")])).count).toBe(0);
  });
  it("reports empty names, duplicates, long names and bad years against the right rows", () => {
    const a = skill("C#");
    const b = skill(" c# ");
    const c = skill("  ");
    const d = skill("Go", { years: "abc" });
    const e = skill("x".repeat(81));
    const errors = validate(draft([a, b, c, d, e], { targetRole: "r".repeat(201) }));
    expect(errors.skills[a.key]).toBeUndefined();
    expect(errors.skills[b.key]?.name).toContain("more than once");
    expect(errors.skills[c.key]?.name).toContain("Enter a skill name");
    expect(errors.skills[d.key]?.years).toContain("0 to 60");
    expect(errors.skills[e.key]?.name).toContain("80");
    expect(errors.targetRole).toBeTruthy();
    expect(errors.count).toBe(5);
  });
});

describe("applyServerErrors", () => {
  it("maps indexed paths to rows and keeps the rest as general messages", () => {
    const d = draft([skill("A"), skill("B")]);
    const { errors, other } = applyServerErrors(d, {
      "skills[1].name": ["Duplicate."],
      "skills[0].years": ["Too many."],
      "skills[9].name": ["Out of range row."],
      targetRole: ["Too long."],
      roleCode: ["Unknown role."],
      skills: ["Too many skills."],
    });
    expect(errors.skills[d.skills[1]!.key]?.name).toBe("Duplicate.");
    expect(errors.skills[d.skills[0]!.key]?.years).toBe("Too many.");
    expect(errors.targetRole).toBe("Too long.");
    expect(other).toEqual(["Out of range row.", "Unknown role.", "Too many skills."]);
    expect(errors.count).toBe(3);
  });
});

describe("read-only view helpers", () => {
  it("knows an empty profile from one with a title or skills", () => {
    expect(isEmptyProfile(draft())).toBe(true);
    expect(isEmptyProfile(draft([], { targetRole: "  " }))).toBe(true);
    expect(isEmptyProfile(draft([], { targetRole: "Engineer" }))).toBe(false);
    expect(isEmptyProfile(draft([skill("Go")]))).toBe(false);
  });
  it("describes level and years", () => {
    expect(skillMeta({ level: "expert", years: "10" })).toBe("Expert · 10 yrs");
    expect(skillMeta({ level: "advanced", years: "1" })).toBe("Advanced · 1 yr");
    expect(skillMeta({ level: "beginner", years: "0" })).toBe("Beginner · 0 yrs");
    expect(skillMeta({ level: "intermediate", years: "" })).toBe("Intermediate");
    expect(skillMeta({ level: "intermediate", years: "abc" })).toBe("Intermediate");
  });
  it("labels seniority and tolerates unknown values", () => {
    expect(seniorityLabel("senior")).toBe("Senior");
    expect(seniorityLabel("")).toBe("");
    expect(seniorityLabel("wizard")).toBe("");
  });
  it("explains a related suggestion briefly", () => {
    expect(becauseLabel(["ASP.NET"])).toBe("with ASP.NET");
    expect(becauseLabel(["React", "Node.js", "Angular"])).toBe("with React +2");
    expect(becauseLabel([])).toBe("");
  });
  it("groups top strengths first, then by kind, keeping order and dropping empty groups", () => {
    const groups = groupForView([
      skill("Go"),
      skill("Mentoring", { kind: "professional", topStrength: true }),
      skill("C#", { topStrength: true }),
      skill("Finance", { kind: "knowledge" }),
      skill("Rust"),
    ]);
    expect(groups.map((g) => [g.title, g.skills.map((s) => s.name)])).toEqual([
      ["Top strengths", ["Mentoring", "C#"]],
      ["Tools and technologies", ["Go", "Rust"]],
      ["Knowledge areas", ["Finance"]],
    ]);
    expect(groupForView([])).toEqual([]);
  });
});

describe("highlightParts", () => {
  const hits = (text: string, query: string) => highlightParts(text, query).filter((p) => p.hit).map((p) => p.text);
  it("marks each query word wherever it appears, ignoring case", () => {
    expect(highlightParts("Senior Software Engineer", "software eng")).toEqual([
      { text: "Senior ", hit: false },
      { text: "Software", hit: true },
      { text: " ", hit: false },
      { text: "Eng", hit: true },
      { text: "ineer", hit: false },
    ]);
    expect(hits("Software Developers", "SOFTWARE")).toEqual(["Software"]);
  });
  it("keeps the whole text when joined back together", () => {
    const text = "Senior Web Software Engineer";
    expect(highlightParts(text, "sr. software web").map((p) => p.text).join("")).toBe(text);
  });
  it("treats special characters in the query as plain text", () => {
    expect(hits("C++ Developer (Games)", "c++ (games")).toEqual(["C++", "(Games"]);
    expect(hits("Developer", ".*")).toEqual([]);
  });
  it("marks nothing for an empty or one-letter query, and handles empty text", () => {
    expect(highlightParts("Nurse", "")).toEqual([{ text: "Nurse", hit: false }]);
    expect(highlightParts("Nurse", "n")).toEqual([{ text: "Nurse", hit: false }]);
    expect(highlightParts("", "nurse")).toEqual([]);
  });
});

describe("person details", () => {
  it("are tidied on save and blank ones sent as null", () => {
    const body = toSaveBody(draft([], { fullName: "  Avery   Example ", currentTitle: " ", currentClient: "Contoso" }));
    expect(body).toMatchObject({ fullName: "Avery Example", currentTitle: null, currentClient: "Contoso" });
  });
  it("count as profile content and as changes", () => {
    expect(isEmptyProfile(draft([], { fullName: "Avery" }))).toBe(false);
    expect(snapshot(draft([], { currentClient: "A" }))).not.toBe(snapshot(draft()));
  });
  it("are limited to 200 characters, and server errors map onto them", () => {
    const errors = validate(draft([], { fullName: "n".repeat(201), currentTitle: "t".repeat(200) }));
    expect(errors.fullName).toContain("200");
    expect(errors.currentTitle).toBeUndefined();
    expect(errors.count).toBe(1);
    const mapped = applyServerErrors(draft(), { currentClient: ["Too long."], fullName: ["Bad."] });
    expect(mapped.errors).toMatchObject({ currentClient: "Too long.", fullName: "Bad.", count: 2 });
    expect(mapped.other).toEqual([]);
  });
});

describe("resume import", () => {
  const found: ResumeImport = {
    fullName: "Avery Example",
    currentTitle: "Senior Software Engineer",
    currentClient: null,
    skills: [
      { name: "C#", kind: "technology" },
      { name: "Mentoring", kind: "professional" },
      { name: "c#", kind: "technology" },
      { name: "Docker", kind: "technology" },
    ],
    method: "basic",
    warnings: [],
    resume: null,
  };

  it("plans details as new, replacing, same or missing", () => {
    const plan = planImport(draft([], { fullName: "avery example", currentTitle: "Developer" }), found);
    expect(plan.fields.map((f) => [f.field, f.state])).toEqual([
      ["fullName", "same"],
      ["currentTitle", "replaces"],
      ["currentClient", "missing"],
    ]);
    expect(planImport(draft(), found).fields[0]!.state).toBe("new");
  });

  it("separates new skills from ones already in the profile, without repeats", () => {
    const plan = planImport(draft([skill("docker")]), found);
    expect(plan.newSkills.map((s) => s.name)).toEqual(["C#", "Mentoring"]);
    expect(plan.knownSkills).toEqual(["Docker"]);
  });

  it("chooses everything usable by default, but not unchanged details or more skills than fit", () => {
    const plan = planImport(draft([], { fullName: "Avery Example" }), found);
    expect(defaultChoice(plan)).toEqual({ fields: ["currentTitle"], skills: ["C#", "Mentoring", "Docker"] });

    const nearlyFull = draft(Array.from({ length: 199 }, (_, i) => skill(`S${i}`)));
    const tight = planImport(nearlyFull, found);
    expect(tight.room).toBe(1);
    expect(defaultChoice(tight).skills).toEqual(["C#"]);
  });

  it("applies only what was chosen, marks skills as from the resume and leaves the original untouched", () => {
    const before = draft([skill("Docker")], { fullName: "Old Name", currentClient: "Kept Client" });
    const plan = planImport(before, found);
    const result = applyImport(before, plan, { fields: ["fullName"], skills: ["Mentoring"] }, key);

    expect(result.fieldsSet).toBe(1);
    expect(result.skillsAdded).toBe(1);
    expect(result.draft.fullName).toBe("Avery Example");
    expect(result.draft.currentTitle).toBe("");
    expect(result.draft.currentClient).toBe("Kept Client");
    expect(result.draft.skills.map((s) => [s.name, s.kind, s.source, s.id])).toEqual([
      ["Docker", "technology", "manual", null],
      ["Mentoring", "professional", "resume", null],
    ]);
    expect(before.fullName).toBe("Old Name");
    expect(before.skills).toHaveLength(1);
  });

  it("applying nothing changes nothing", () => {
    const before = draft([skill("Go")]);
    const result = applyImport(before, planImport(before, found), { fields: [], skills: [] }, key);
    expect(result).toMatchObject({ fieldsSet: 0, skillsAdded: 0 });
    expect(snapshot(result.draft)).toBe(snapshot(before));
  });

  it("checks the chosen file before upload", () => {
    const options = { maxBytes: 5 * 1024 * 1024, accepted: [".docx", ".pdf"] };
    expect(checkResumeFile({ name: "CV.DOCX", size: 1000 }, options)).toBeNull();
    expect(checkResumeFile({ name: "cv.pdf", size: 1000 }, options)).toBeNull();
    expect(checkResumeFile({ name: "cv.doc", size: 1000 }, options)).toContain(".docx");
    expect(checkResumeFile({ name: "cv.pdf", size: 0 }, options)).toContain("empty");
    expect(checkResumeFile({ name: "cv.pdf", size: 5 * 1024 * 1024 + 1 }, options)).toContain("5 MB");
  });
});
