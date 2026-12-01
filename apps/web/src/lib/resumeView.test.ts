import { describe, expect, it } from "vitest";
import { dateRange, entryHeading, resumeStats, shownSections, statsLabel } from "./resumeView";
import type { Entry, ResumeContent, Section } from "./types";

const entry = (fields: Record<string, string>, bullets: string[] = []): Entry => ({
  id: `e${Math.random()}`,
  fields,
  bullets: bullets.map((text, i) => ({ id: `b${i}`, text })),
});
const section = (type: Section["type"], entries: Entry[], visible = true): Section => ({ id: `s-${type}`, type, title: type, visible, entries });
const content = (sections: Section[]): ResumeContent => ({
  schemaVersion: 1,
  contact: { fullName: "Avery Example", email: "", phone: "", location: "", linkedin: "", portfolio: "" },
  sections,
});

describe("resumeStats", () => {
  it("counts positions and the bullets under them only", () => {
    const stats = resumeStats(
      content([
        section("skills", [entry({ name: "Languages" }, ["C#", "Go"])]),
        section("experience", [entry({ title: "Lead" }, ["a", "b"]), entry({ title: "Dev" }, ["c"])]),
      ]),
    );
    expect(stats).toEqual({ positions: 2, bullets: 3 });
    expect(statsLabel(stats)).toBe("2 positions, 3 bullet points");
    expect(statsLabel({ positions: 1, bullets: 1 })).toBe("1 position, 1 bullet point");
    expect(resumeStats(content([]))).toEqual({ positions: 0, bullets: 0 });
  });
});

describe("dateRange", () => {
  it("formats what is known and never invents the rest", () => {
    expect(dateRange({ start: "2022-03", current: "true" })).toBe("Mar 2022 – Present");
    expect(dateRange({ start: "2016-06", end: "2022-02" })).toBe("Jun 2016 – Feb 2022");
    expect(dateRange({ start: "2016-06" })).toBe("From Jun 2016");
    expect(dateRange({ end: "2022-02" })).toBe("Until Feb 2022");
    expect(dateRange({ current: "true" })).toBe("Present");
    expect(dateRange({})).toBe("");
    expect(dateRange({ start: "nonsense", end: "2022-02" })).toBe("Until Feb 2022");
  });
});

describe("entryHeading", () => {
  it("describes a job with client, place and dates", () => {
    const e = entry({ title: "Lead Backend Engineer", employer: "Northwind", client: "Contoso Bank", location: "Chicago", start: "2022-03", current: "true" });
    expect(entryHeading({ type: "experience" }, e)).toEqual({
      title: "Lead Backend Engineer · Northwind",
      detail: "Client: Contoso Bank · Chicago · Mar 2022 – Present",
    });
    expect(entryHeading({ type: "experience" }, entry({ employer: "Northwind" }))).toEqual({ title: "Northwind", detail: "" });
  });
  it("describes education, certifications and skill groups", () => {
    expect(entryHeading({ type: "education" }, entry({ degree: "BSc", field: "Computer Science", institution: "State University", graduation: "2016-05", honors: "Cum laude" }))).toEqual({
      title: "BSc, Computer Science · State University",
      detail: "May 2016 · Cum laude",
    });
    expect(entryHeading({ type: "certifications" }, entry({ name: "Cloud Architect", issuer: "Example Cloud", earned: "2023-03" }))).toEqual({
      title: "Cloud Architect",
      detail: "Example Cloud · Mar 2023",
    });
    expect(entryHeading({ type: "skills" }, entry({ name: "Languages" }))).toEqual({ title: "Languages", detail: "" });
    expect(entryHeading({ type: "summary" }, entry({ text: "Hello" }))).toEqual({ title: "", detail: "" });
  });
});

describe("shownSections", () => {
  it("leaves out hidden and empty sections", () => {
    const shown = shownSections(
      content([
        section("summary", [entry({ text: "  " })]),
        section("experience", [entry({ title: "Lead" })]),
        section("education", [entry({ institution: "State" })], false),
        section("skills", [entry({}, ["C#"])]),
        section("certifications", []),
      ]),
    );
    expect(shown.map((s) => s.type)).toEqual(["experience", "skills"]);
  });
});
