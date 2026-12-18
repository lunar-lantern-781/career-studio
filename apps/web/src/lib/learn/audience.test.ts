import { describe, expect, it } from "vitest";
import { audienceOf, coursesFor } from "./audience";
import { lessonsIn } from "./catalog";
import { AUDIENCES, COURSES } from "./course";
import { learnLinkFor } from "./skillLinks";

describe("who a person is, from their profile", () => {
  it("the role aimed for says most, then the job held now", () => {
    expect(audienceOf({ currentTitle: "Project Manager" })).toBe("project");
    expect(audienceOf({ currentTitle: "Senior Software Engineer" })).toBe("developer");
    // Someone moving into project management is shown what they are moving towards.
    expect(audienceOf({ currentTitle: "Software Developer", targetRole: "Delivery Manager" })).toBe("project");
    expect(audienceOf({ currentTitle: "Programme Manager", targetRole: "  " })).toBe("project");
  });

  it.each(["Technical Project Manager", "IT Program Manager", "Scrum Master", "Product Owner", "PMO Analyst", "Senior Project Coordinator", "Release Manager"])("%s is project and delivery", (title) =>
    expect(audienceOf({ currentTitle: title })).toBe("project"));

  it.each(["Full Stack Developer", ".NET Developer", "Solutions Architect", "DevOps Engineer", "QA Engineer", "Front-end Developer", "Backend engineer"])("%s is software development", (title) =>
    expect(audienceOf({ currentTitle: title })).toBe("developer"));

  it("with no telling title, two or more skills of one kind decide; fewer do not", () => {
    expect(audienceOf({ currentTitle: "Consultant", skills: [{ name: "C#" }, { name: "TypeScript" }, { name: "Excel" }] })).toBe("developer");
    expect(audienceOf({ skills: [{ name: "Risk management" }, { name: "Stakeholder management" }, { name: "JavaScript" }] })).toBe("project");
    expect(audienceOf({ currentTitle: "Consultant", skills: [{ name: "C#" }, { name: "Excel" }] })).toBeNull();
  });

  it("nothing is assumed when the profile does not say", () => {
    for (const profile of [null, undefined, {}, { currentTitle: "", targetRole: null, skills: [] }, { currentTitle: "Nurse" }, { currentTitle: "Managing Director" }]) expect(audienceOf(profile)).toBeNull();
  });
});

describe("courses, chosen for a person", () => {
  const open = COURSES.filter((c) => lessonsIn(c.key).length > 0);

  it("a project manager gets the project course first and the developer courses after; a developer the other way round", () => {
    const pm = coursesFor(open, "project");
    expect(pm.forYou.map((c) => c.key)).toEqual(["project-management"]);
    expect(pm.others.map((c) => c.key)).toEqual(["system-design", "javascript", "typescript", "csharp", "dsa"]);
    const dev = coursesFor(open, "developer");
    expect([dev.forYou.length, dev.others.map((c) => c.key)]).toEqual([5, ["project-management"]]);
  });

  it("with nobody assumed, every course is offered alike; and nothing is ever left out", () => {
    expect(coursesFor(open, null)).toEqual({ forYou: open, others: [] });
    for (const audience of AUDIENCES) {
      const { forYou, others } = coursesFor(open, audience);
      expect([...forYou, ...others].map((c) => c.key).sort()).toEqual(open.map((c) => c.key).sort());
    }
    // A line of work with no course yet: everything is still shown, under "others".
    expect(coursesFor(open.filter((c) => c.audience.includes("developer")), "project")).toEqual({ forYou: [], others: open.filter((c) => c.audience.includes("developer")) });
  });

  it("every course says who it is for, and a project manager's skills lead to lessons", () => {
    for (const course of COURSES) expect([course.key, course.audience.length > 0]).toEqual([course.key, true]);
    expect(learnLinkFor("Risk Management")?.href).toBe("/prepare/learn/project-management/pm-risk");
    expect(learnLinkFor("Stakeholder management")?.href).toBe("/prepare/learn/project-management/pm-stakeholders");
    expect(learnLinkFor("Critical Path Method")?.href).toBe("/prepare/learn/project-management/pm-critical-path");
    expect(learnLinkFor("Project Management")).toEqual({ href: "/prepare/learn/project-management", label: "Course: Project management" });
    expect(learnLinkFor("PMP")?.href).toBe("/prepare/learn/project-management");
  });
});
