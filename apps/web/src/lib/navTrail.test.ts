import { beforeEach, describe, expect, it } from "vitest";
import { clearTrail, forgetPath, previousPath, setTrailTitle, visitPath } from "./navTrail";

describe("navTrail", () => {
  beforeEach(() => clearTrail());

  it("has no origin on a first visit", () => {
    visitPath("/jobs/1");
    expect(previousPath("/jobs/1", "any")).toBeNull();
  });

  it("returns to the page before, named by its title", () => {
    visitPath("/home");
    setTrailTitle("/jobs/1", "Senior Backend Engineer");
    visitPath("/jobs/1");
    visitPath("/resumes/9/edit");
    expect(previousPath("/resumes/9/edit", "any")).toEqual({ href: "/jobs/1", label: "Senior Backend Engineer" });
    expect(previousPath("/jobs/1", "any")).toEqual({ href: "/home", label: "Home" });
  });

  it("reads the page before even if the current page is not recorded yet", () => {
    visitPath("/home");
    expect(previousPath("/jobs/1", "any")).toEqual({ href: "/home", label: "Home" });
  });

  it("A to B to A leaves A's own origin", () => {
    visitPath("/home");
    visitPath("/jobs/1");
    visitPath("/home");
    expect(previousPath("/home", "any")).toBeNull();
    visitPath("/jobs/1");
    expect(previousPath("/jobs/1", "any")).toEqual({ href: "/home", label: "Home" });
  });

  it("the main pages only go back to a job, listing or resume", () => {
    visitPath("/find-jobs");
    visitPath("/network");
    expect(previousPath("/network", "detail")).toBeNull();
    clearTrail();
    visitPath("/find-jobs");
    visitPath("/jobs/1");
    visitPath("/network");
    expect(previousPath("/network", "detail")?.href).toBe("/jobs/1");
  });

  it("never returns for origin none, to an unknown page, or to a forgotten one", () => {
    visitPath("/signin");
    visitPath("/jobs/1");
    expect(previousPath("/jobs/1", "any")).toBeNull();
    visitPath("/home");
    visitPath("/jobs/2");
    expect(previousPath("/jobs/2", "none")).toBeNull();
    clearTrail();
    visitPath("/resumes/new");
    visitPath("/jobs/3");
    expect(previousPath("/jobs/3", "any")).toBeNull();
    clearTrail();
    visitPath("/home");
    visitPath("/jobs/3");
    visitPath("/jobs/4");
    forgetPath("/jobs/3");
    expect(previousPath("/jobs/4", "any")).toEqual({ href: "/home", label: "Home" });
  });
});
