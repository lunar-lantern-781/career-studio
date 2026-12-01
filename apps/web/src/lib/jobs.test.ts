import { describe, expect, it } from "vitest";
import {
  importanceLabel,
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
const req = (skill: string, importance: Requirement["importance"], status: Requirement["status"]): Requirement => ({
  skill,
  importance,
  status,
  profileSkill: status === "have" ? skill : null,
  evidence: "",
});

describe("validatePosition", () => {
  it("accepts a title and a real description, with or without a client", () => {
    expect(validatePosition({ title: "Engineer", clientName: "", description })).toEqual({});
    expect(validatePosition({ title: "Engineer", clientName: "Contoso", description })).toEqual({});
  });
  it("requires a title and enough description, counting trimmed text", () => {
    const errors = validatePosition({ title: "   ", clientName: "", description: "   short   " });
    expect(errors.title).toBe("Enter the job title.");
    expect(errors.description).toContain("Paste the job description");
  });
  it("enforces the length limits at the boundary", () => {
    const ok = { title: "t".repeat(200), clientName: "c".repeat(200), description: "d".repeat(20_000) };
    expect(validatePosition(ok)).toEqual({});
    const errors = validatePosition({ title: "t".repeat(201), clientName: "c".repeat(201), description: "d".repeat(20_001) });
    expect(Object.keys(errors).sort()).toEqual(["clientName", "description", "title"]);
    expect(errors.description).toContain("20,000");
  });
});

describe("toCreateBody / mapPositionErrors", () => {
  it("trims values and sends a blank client as null", () => {
    expect(toCreateBody({ title: " Engineer ", clientName: "  ", description: ` ${description} ` })).toEqual({
      title: "Engineer",
      clientName: null,
      description,
    });
  });
  it("maps server errors to fields and keeps the rest", () => {
    expect(mapPositionErrors({ title: ["Bad title."], description: ["Too long."], something: ["Else."] })).toEqual({
      errors: { title: "Bad title.", description: "Too long." },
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
