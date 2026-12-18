import { describe, expect, it } from "vitest";
import { searchLearning } from "./search";

const titles = (query: string) => {
  const found = searchLearning(query);
  return { courses: found.courses.map((c) => c.title), lessons: found.lessons.map((l) => l.title) };
};

describe("finding something to learn from a few words", () => {
  it("a line of work finds its course and where to start in it", () => {
    const pm = searchLearning("Project Manager");
    expect(pm.courses.map((c) => c.title)).toEqual(["Project management"]);
    expect(pm.courses[0]!.href).toBe("/prepare/learn/project-management");
    expect(pm.lessons.length).toBeGreaterThanOrEqual(3);
    expect(pm.lessons.every((l) => l.href.startsWith("/prepare/learn/project-management/"))).toBe(true);
    expect(titles("scrum master").courses).toEqual(["Project management"]);
    // A developer's title finds the developer courses, and never the project one.
    const dev = titles("C# developer");
    expect(dev.courses[0]).toBe("C# and .NET");
    expect(dev.courses).not.toContain("Project management");
  });

  it("a skill or a topic finds the lesson that teaches it, the closest first", () => {
    expect(titles("binary search").lessons[0]).toBe("Binary search: halve it every time");
    expect(searchLearning("risk management").lessons[0]!.href).toBe("/prepare/learn/project-management/pm-risk");
    expect(titles("closures").lessons[0]).toBe("Closures: functions that remember");
    expect(titles("linked list").lessons.slice(0, 2)).toEqual(expect.arrayContaining(["Linked lists: boxes joined by arrows", "Reversing a linked list"]));
    expect(titles("javascript").courses).toEqual(["JavaScript"]);
    // The start of a word is enough, once it is long enough to mean something.
    expect(titles("recurs").lessons[0]).toBe("Recursion and the call stack");
  });

  it("says nothing when there is nothing, and is not moved by filler words", () => {
    expect(searchLearning("")).toEqual({ courses: [], lessons: [] });
    expect(searchLearning("  a  ")).toEqual({ courses: [], lessons: [] });
    expect(searchLearning("the and for")).toEqual({ courses: [], lessons: [] });
    expect(searchLearning("underwater basket weaving")).toEqual({ courses: [], lessons: [] });
    expect(searchLearning("learn the binary search").lessons[0]!.title).toBe("Binary search: halve it every time");
    expect(searchLearning("system design").lessons.length).toBeLessThanOrEqual(6);
  });

  it("every result is somewhere that can be opened, with something to say about it", () => {
    for (const query of ["project manager", "c#", "sorting", "queue", "typescript generics"]) {
      const { courses, lessons } = searchLearning(query);
      for (const hit of [...courses, ...lessons]) {
        expect(hit.href).toMatch(/^\/prepare\/learn\/[a-z-]+(\/[a-z0-9-]+)?$/);
        expect(hit.about.length).toBeGreaterThan(20);
      }
    }
  });
});
