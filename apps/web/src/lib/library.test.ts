import { describe, expect, it } from "vitest";
import { arrangeLibrary, dayAndTime, resumeRole, type ResumeLinks } from "./library";
import type { ResumeSummary } from "./types";

const resume = (id: string) => ({ id, name: `Resume ${id}`, targetRole: null, status: "draft", revisionNo: 1, updatedAt: "2026-11-30T10:00:00Z", etag: "e", latestExport: null }) as ResumeSummary;
const link = (resumeId: string, positionId: string, at: string, kind: "tailored" | "source" = "tailored") => ({ resumeId, positionId, title: `Job ${positionId}`, clientName: positionId === "j1" ? "Contoso" : null, kind, at });

describe("arranging the resume library", () => {
  const resumes = ["own", "t1", "base", "t2", "up", "t3"].map(resume);
  const links: ResumeLinks = {
    baseResumeId: "base",
    links: [
      link("t1", "j1", "2026-11-28T09:00:00Z"),
      link("t2", "j1", "2026-11-29T09:00:00Z"),
      link("up", "j1", "2026-11-27T09:00:00Z", "source"),
      link("t3", "j2", "2026-11-30T09:00:00Z"),
      link("gone", "j2", "2026-11-30T12:00:00Z"),
    ],
  };

  it("pins the base resume, groups the rest by job newest first, and numbers several for one job", () => {
    const a = arrangeLibrary(resumes, links);
    expect(a.base?.id).toBe("base");
    expect(a.jobs.map((g) => g.positionId)).toEqual(["j2", "j1"]);
    expect(a.jobs[1]!.resumes.map((r) => [r.resume.id, r.kind, r.version])).toEqual([["t2", "tailored", 2], ["t1", "tailored", 1], ["up", "source", null]]);
    expect(a.jobs[0]!.resumes.map((r) => [r.resume.id, r.version])).toEqual([["t3", null]]);
    expect(a.others.map((r) => r.id)).toEqual(["own"]);
  });

  it("leaves everything in Other when nothing is linked, and ignores a base resume that is not listed", () => {
    const a = arrangeLibrary(resumes, { baseResumeId: "elsewhere", links: [] });
    expect(a.base).toBeNull();
    expect(a.jobs).toEqual([]);
    expect(a.others).toHaveLength(6);
  });

  it("labels a resume by what it is", () => {
    expect(resumeRole("base", links)).toBe("Base resume");
    expect(resumeRole("t1", links)).toBe("Tailored for Job j1 · Contoso");
    expect(resumeRole("up", links)).toBe("Uploaded for Job j1 · Contoso");
    expect(resumeRole("t3", links)).toBe("Tailored for Job j2");
    expect(resumeRole("own", links)).toBeNull();
  });

  it("shows the day and the time", () => {
    expect(dayAndTime("2026-11-30T15:42:00", new Date("2026-12-01T00:00:00"))).toBe("Nov 30, 3:42 PM");
    expect(dayAndTime("2025-11-30T15:42:00", new Date("2026-12-01T00:00:00"))).toBe("Nov 30, 2025, 3:42 PM");
    expect(dayAndTime("nonsense")).toBe("");
  });
});
