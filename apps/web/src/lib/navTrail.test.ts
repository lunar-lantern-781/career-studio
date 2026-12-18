import { beforeEach, describe, expect, it } from "vitest";
import { clearTrail, forgetPath, previousPath, setTrailTitle, visitPath } from "./navTrail";

describe("navTrail", () => {
  beforeEach(() => clearTrail());

  it("has no origin on a first visit", () => {
    visitPath("/jobs/1");
    expect(previousPath("/jobs/1", "any")).toBeNull();
  });

  it("returns to the page before, named by its title", () => {
    visitPath("/today");
    setTrailTitle("/jobs/1", "Senior Backend Engineer");
    visitPath("/jobs/1");
    visitPath("/me/resumes/9/edit");
    expect(previousPath("/me/resumes/9/edit", "any")).toEqual({ href: "/jobs/1", label: "Senior Backend Engineer" });
    expect(previousPath("/jobs/1", "any")).toEqual({ href: "/today", label: "Today" });
  });

  it("reads the page before even if the current page is not recorded yet", () => {
    visitPath("/today");
    expect(previousPath("/jobs/1", "any")).toEqual({ href: "/today", label: "Today" });
  });

  it("A to B to A leaves A's own origin", () => {
    visitPath("/today");
    visitPath("/jobs/1");
    visitPath("/today");
    expect(previousPath("/today", "any")).toBeNull();
    visitPath("/jobs/1");
    expect(previousPath("/jobs/1", "any")).toEqual({ href: "/today", label: "Today" });
  });

  it("the main pages only go back to a job, listing or resume", () => {
    visitPath("/jobs/search");
    visitPath("/me/people");
    expect(previousPath("/me/people", "detail")).toBeNull();
    clearTrail();
    visitPath("/jobs/search");
    visitPath("/jobs/1");
    visitPath("/me/people");
    expect(previousPath("/me/people", "detail")?.href).toBe("/jobs/1");
  });

  it("never returns for origin none, to an unknown page, or to a forgotten one", () => {
    visitPath("/signin");
    visitPath("/jobs/1");
    expect(previousPath("/jobs/1", "any")).toBeNull();
    visitPath("/today");
    visitPath("/jobs/2");
    expect(previousPath("/jobs/2", "none")).toBeNull();
    clearTrail();
    visitPath("/me/resumes/new");
    visitPath("/jobs/3");
    expect(previousPath("/jobs/3", "any")).toBeNull();
    clearTrail();
    visitPath("/today");
    visitPath("/jobs/3");
    visitPath("/jobs/4");
    forgetPath("/jobs/3");
    expect(previousPath("/jobs/4", "any")).toEqual({ href: "/today", label: "Today" });
  });
});
