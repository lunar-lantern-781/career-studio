import { describe, expect, it } from "vitest";
import { evaluate as gateway, RATE_LIMIT } from "./apiGateway";
import { courseOf, findCourse, findLesson as findIn, lessonPath, lessonsIn, modulesIn, neighbours } from "./catalog";
import { LESSONS } from "./lessons";
import { COURSES, MODULES, STEP_LIMITS, describeScene, stepLessonProblems, type StepLesson } from "./course";

const findLesson = (slug: string) => findIn("system-design", slug, LESSONS);
import { evaluate as ha, INSTANCE_CAPACITY } from "./haArchitecture";
import { healthyCount, initialBalancer, reset, send, setAlgorithm, toggleHealth, type BalancerState } from "./loadBalancer";
import { ahead, doneCount, merge, ownerKey, reach, readProgress, writeProgress } from "./progress";
import { HEIGHT, MAX_ZOOM, NODE, WIDTH, fit, layout } from "./sceneLayout";
import { readLesson, type GeneratedLesson } from "./generated";
import { assemble, checkNames, compilerMessages, newMarker, readRun } from "./remoteRun";
import { judge, runnerDocument } from "./runCode";
import { learnLinkFor, normalizeSkill, skillLinkTargets } from "./skillLinks";
import { lessonProblems } from "./types";

const sendMany = (state: BalancerState, n: number) => Array.from({ length: n }).reduce<BalancerState>((s) => send(s), state);
const assigned = (state: BalancerState) => state.servers.map((s) => s.assigned);

describe("load balancing playground", () => {
  it("round robin gives each server a turn: six requests are two each", () => {
    const s = sendMany(initialBalancer(), 6);
    expect(assigned(s)).toEqual([2, 2, 2]);
    expect([s.total, healthyCount(s), s.last]).toEqual([6, 3, 3]);
  });

  it("an unhealthy server's turns pass to the next: the specification's failure picture", () => {
    // Six requests, Server 1 fails, two more: 2, 3, 3 with eight in total and two healthy.
    const s = sendMany(toggleHealth(sendMany(initialBalancer(), 6), 1), 2);
    expect(assigned(s)).toEqual([2, 3, 3]);
    expect([s.total, healthyCount(s)]).toEqual([8, 2]);
    // It rejoins the rotation when healthy again.
    expect(send(toggleHealth(s, 1)).last).toBe(1);
  });

  it("weighted is a 3:2:1 cycle, and skips a server that is down", () => {
    expect(assigned(sendMany(initialBalancer("weighted"), 6))).toEqual([3, 2, 1]);
    expect(assigned(sendMany(initialBalancer("weighted"), 12))).toEqual([6, 4, 2]);
    expect(assigned(sendMany(toggleHealth(initialBalancer("weighted"), 1), 6))).toEqual([0, 4, 2]);
  });

  it("least assigned sends to whichever healthy server has had fewest, the lowest number on a tie", () => {
    let s = sendMany(initialBalancer("least_assigned"), 3);
    expect(assigned(s)).toEqual([1, 1, 1]);
    // Server 3 is away for three requests, then catches up when it is back.
    s = toggleHealth(sendMany(toggleHealth(s, 3), 4), 3);
    expect(assigned(s)).toEqual([3, 3, 1]);
    expect(assigned(sendMany(s, 2))).toEqual([3, 3, 3]);
  });

  it("with nothing healthy a request is dropped, not assigned", () => {
    const down = [1, 2, 3].reduce((s, id) => toggleHealth(s, id), initialBalancer());
    const s = send(down);
    expect([s.total, s.dropped, s.last, assigned(s)]).toEqual([1, 1, null, [0, 0, 0]]);
  });

  it("is deterministic and resettable: the same clicks give the same picture, and reset restores the start", () => {
    const run = () => sendMany(toggleHealth(sendMany(setAlgorithm(initialBalancer(), "weighted"), 4), 2), 5);
    expect(run()).toEqual(run());
    expect(reset(run())).toEqual(initialBalancer("weighted"));
    // Changing the algorithm keeps the counts and starts the new cycle from its beginning.
    const changed = setAlgorithm(sendMany(initialBalancer(), 2), "weighted");
    expect([assigned(changed), changed.cursor]).toEqual([[1, 1, 0], 0]);
  });
});

describe("API gateway simulation", () => {
  it("forwards a request with a valid token within the limit to the service for its endpoint", () => {
    expect(gateway({ endpoint: "orders", validToken: true, rate: 50 })).toMatchObject({ status: 200, statusText: "OK", auth: "passed", limit: "ok", forwardedTo: "orders" });
    expect(gateway({ endpoint: "users", validToken: true, rate: RATE_LIMIT }).forwardedTo).toBe("users"); // the limit itself is allowed
  });

  it("answers 401 for a token that is not valid, before the limit is looked at", () => {
    expect(gateway({ endpoint: "orders", validToken: false, rate: 50 })).toMatchObject({ status: 401, statusText: "Unauthorized", auth: "failed", limit: "not_checked", forwardedTo: null });
    expect(gateway({ endpoint: "orders", validToken: false, rate: 150 }).status).toBe(401); // not 429
  });

  it("answers 429 for a known caller over the limit, and reaches no service", () => {
    expect(gateway({ endpoint: "orders", validToken: true, rate: 150 })).toMatchObject({ status: 429, statusText: "Too Many Requests", auth: "passed", limit: "exceeded", forwardedTo: null });
    expect(gateway({ endpoint: "products", validToken: true, rate: RATE_LIMIT + 10 }).status).toBe(429);
  });
});

describe("highly available web application simulation", () => {
  const loads = (r: ReturnType<typeof ha>) => Object.fromEntries(r.instances.map((i) => [i.id, [i.state, i.load]]));

  it("normal operation: two instances share the traffic and Auto Scaling stands by", () => {
    const r = ha({ traffic: 100, instanceFailed: false, autoScaling: true });
    expect(loads(r)).toEqual({ a: ["healthy", 50], b: ["healthy", 50], scaled: ["standby", 0] });
    expect([r.healthy, r.average, r.overloaded]).toEqual([2, 50, false]);
  });

  it("failure with Auto Scaling: the failed instance gets nothing and a replacement shares the load (the specification's picture)", () => {
    const r = ha({ traffic: 600, instanceFailed: true, autoScaling: true });
    expect(loads(r)).toEqual({ a: ["unhealthy", 0], b: ["healthy", 300], scaled: ["healthy", 300] });
    expect([r.healthy, r.average, r.overloaded]).toEqual([2, 300, false]);
  });

  it("failure without Auto Scaling: the survivor takes everything, and is overloaded past what one instance serves", () => {
    const heavy = ha({ traffic: 600, instanceFailed: true, autoScaling: false });
    expect(loads(heavy)).toEqual({ a: ["unhealthy", 0], b: ["overloaded", 600], scaled: ["standby", 0] });
    expect([heavy.healthy, heavy.overloaded]).toEqual([1, true]);
    const light = ha({ traffic: INSTANCE_CAPACITY, instanceFailed: true, autoScaling: false });
    expect([light.instances[1]!.state, light.overloaded]).toEqual(["healthy", false]);
  });

  it("gives the same answer for the same settings, with an explanation each time", () => {
    for (const traffic of [100, 350, 600])
      for (const instanceFailed of [false, true])
        for (const autoScaling of [false, true]) {
          const input = { traffic, instanceFailed, autoScaling };
          expect(ha(input)).toEqual(ha(input));
          expect(ha(input).explanation.length).toBeGreaterThan(40);
          // What the instances serve adds up to the traffic (within rounding).
          expect(Math.abs(ha(input).instances.reduce((sum, i) => sum + i.load, 0) - traffic)).toBeLessThanOrEqual(1);
        }
  });
});

describe("lessons", () => {
  it("every lesson passes the checks a lesson must pass before it is shown", () => {
    expect(LESSONS.length).toBeGreaterThanOrEqual(9);
    for (const lesson of LESSONS) expect({ slug: lesson.slug, problems: stepLessonProblems(lesson) }).toEqual({ slug: lesson.slug, problems: [] });
    expect(new Set(LESSONS.map((l) => l.slug)).size).toBe(LESSONS.length);
    // The longer material attached to a lesson is checked too.
    for (const lesson of LESSONS) if (lesson.deeper) expect({ slug: lesson.slug, problems: lessonProblems(lesson.deeper) }).toEqual({ slug: lesson.slug, problems: [] });
  });

  it("lessons are small: one idea, a handful of short steps", () => {
    for (const lesson of LESSONS) {
      expect(lesson.steps.length).toBeLessThanOrEqual(STEP_LIMITS.maxSteps);
      expect(lesson.minutes).toBeLessThanOrEqual(12);
      for (const step of lesson.steps) expect(step.body.join(" ").split(/\s+/).length).toBeLessThanOrEqual(110);
    }
  });

  it("an exercise on a real cloud account says how to clean up", () => {
    const aws = findLesson("surviving-a-failure-on-aws")!.deeper!;
    expect(aws.handsOn.cleanup!.length).toBeGreaterThanOrEqual(3);
    expect(aws.handsOn.steps[0]).toMatch(/billing alarm|budget/);
  });

  it("the checks catch a lesson that is not fit to show", () => {
    const good = LESSONS[0]!;
    const first = good.steps[0]!;
    const bad: StepLesson = {
      ...good,
      slug: "Bad Slug",
      minutes: 90,
      steps: [
        { ...first, body: ["x".repeat(400), "b", "c"], scene: { stats: [], nodes: [first.scene!.nodes[0]!, first.scene!.nodes[0]!], links: [{ from: "nowhere", to: "you" }] } },
        { ...first, kind: "try" },
      ],
      quiz: [{ question: "?", options: ["a", "a"], answer: 5, why: "" }],
    };
    const problems = stepLessonProblems(bad).join(" | ");
    for (const part of ["slug", "3 to 20 minutes", "5 to 12 steps", "last step is the recap", "one or two paragraphs", "at most 340", "its own id", "every line joins", "has a playground", "two to four quiz questions", "answer must be one of the options"])
      expect(problems).toContain(part);
  });

  it("the picture is also given in words", () => {
    const step = findLesson("load-balancing")!.steps[5]!;
    const words = describeScene(step.scene!);
    expect(words).toContain("Server C (down), out of the pool");
    expect(words).toContain("Load balancer checks the health of Server C (no answer)");
    expect(words).toContain("Errors 0%");
  });

  it("a course lists its modules in order, with lessons where there are some, and each lesson's neighbours", () => {
    const modules = modulesIn("system-design");
    expect(modules.map((m) => m.key)).toEqual(findCourse("system-design")!.modules);
    // Every module belongs to exactly one course.
    for (const m of MODULES) expect(COURSES.filter((c) => c.modules.includes(m.key))).toHaveLength(1);
    expect(modules.find((m) => m.key === "scalability")!.lessons.map((l) => l.slug)).toEqual(["one-server-is-not-enough", "load-balancing"]);
    expect(modules.every((m) => m.coming.length > 0)).toBe(true);
    expect(findLesson("nope")).toBeUndefined();
    const design = lessonsIn("system-design");
    expect([neighbours(design[0]!).previous, neighbours(design[0]!).next?.slug]).toEqual([undefined, design[1]!.slug]);
    // The last lesson of a course has no next one: it does not run on into another course.
    expect(neighbours(design.at(-1)!).next).toBeUndefined();
    expect(neighbours(lessonsIn("javascript")[0]!).previous).toBeUndefined();
  });

  it("the Learn page has courses: six with lessons to open, the others listed as coming with what they will cover", () => {
    expect(COURSES.map((c) => c.key)).toEqual(["system-design", "javascript", "typescript", "csharp", "dsa", "project-management", "angular"]);
    expect(lessonsIn("project-management").map((l) => l.slug)).toEqual(["pm-scope-time-cost", "pm-work-breakdown", "pm-critical-path", "pm-risk", "pm-stakeholders"]);
    expect(lessonsIn("dsa").map((l) => l.slug)).toEqual(["dsa-binary-search", "dsa-two-pointers", "dsa-bubble-sort", "dsa-stacks", "dsa-queues", "dsa-linked-lists", "dsa-reverse-linked-list", "dsa-recursion", "dsa-binary-search-tree"]);
    expect([lessonsIn("system-design").length, lessonsIn("javascript").map((l) => l.slug)]).toEqual([6, ["js-values-and-references", "js-closures", "js-event-loop"]]);
    expect(lessonsIn("typescript").map((l) => l.slug)).toEqual(["ts-types-catch-mistakes", "ts-unions-and-narrowing", "ts-generics"]);
    // Module by module: types and memory, then collections, then async.
    expect(lessonsIn("csharp").map((l) => l.slug)).toEqual([
      "cs-value-and-reference-types", "cs-nullable-reference-types", "cs-records", "cs-pattern-matching",
      "cs-linq", "cs-dictionaries", "cs-groupby", "cs-joins",
      "cs-async-await", "cs-async-exceptions", "cs-cancellation",
      "cs-di-lifetimes",
    ]);
    expect([...lessonsIn("system-design", LESSONS), ...lessonsIn("javascript", LESSONS), ...lessonsIn("typescript", LESSONS), ...lessonsIn("csharp", LESSONS), ...lessonsIn("dsa", LESSONS), ...lessonsIn("project-management", LESSONS)]).toEqual(LESSONS);
    for (const c of COURSES.filter((c) => !["system-design", "javascript", "typescript", "csharp", "dsa", "project-management"].includes(c.key))) expect([lessonsIn(c.key).length, c.topics.length >= 3]).toEqual([0, true]);
    // Every lesson belongs to exactly one course, and its address says which.
    for (const lesson of LESSONS) expect(COURSES.filter((c) => c.modules.includes(lesson.module))).toHaveLength(1);
    expect(lessonPath(findLesson("caching")!)).toBe("/prepare/learn/system-design/caching");
    expect(courseOf(findLesson("caching")!).title).toBe("System design");
    // A lesson is not found under a course it is not in, and an unknown course has nothing.
    expect(findIn("javascript", "caching")).toBeUndefined();
    expect(lessonPath(findIn("javascript", "js-closures")!)).toBe("/prepare/learn/javascript/js-closures");
    expect([findCourse("nope"), lessonsIn("nope"), modulesIn("nope")]).toEqual([undefined, [], []]);
  });
});

describe("the picture's view", () => {
  const viewOf = (slug: string, step: number) => fit([...layout(findLesson(slug)!.steps[step - 1]!.scene!.nodes).values()]);

  it("shows a few boxes close up, and draws back as steps add more", () => {
    const one = viewOf("what-happens-when-you-open-a-page", 1); // just the browser
    const two = viewOf("what-happens-when-you-open-a-page", 2); // and the DNS server
    const all = viewOf("surviving-a-failure-on-aws", 6); // users, load balancer, servers, databases: four columns
    expect(one[2]).toBeCloseTo(WIDTH / MAX_ZOOM); // as close as it goes
    expect(two[2]).toBeCloseTo(WIDTH / MAX_ZOOM);
    expect(all[2]).toBe(WIDTH); // the whole canvas, so everything is smaller
    expect(all[2]).toBeGreaterThan(two[2]);
  });

  it("always keeps the frame's proportions, stays on the canvas, and has every box fully in view", () => {
    for (const lesson of LESSONS)
      for (const step of lesson.steps) {
        if (!step.scene) continue;
        const at = [...layout(step.scene.nodes).values()];
        const [x, y, w, h] = fit(at);
        expect(w / h).toBeCloseTo(WIDTH / HEIGHT);
        expect(x >= 0 && y >= 0 && x + w <= WIDTH + 0.01 && y + h <= HEIGHT + 0.01).toBe(true);
        // Columns in use are spread about the middle, never bunched at one side.
        const xs = at.map((p) => p.x);
        expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(WIDTH / 2);
        for (const p of at) expect(p.x - NODE.w / 2 >= x && p.x + NODE.w / 2 <= x + w && p.y - NODE.h / 2 >= y && p.y + NODE.h / 2 <= y + h).toBe(true);
      }
    expect(fit([])).toEqual([0, 0, WIDTH, HEIGHT]);
  });
});

describe("coding lessons", () => {
  const coding = LESSONS.filter((l) => l.steps.some((s) => s.code));

  it("each has a program to step through, a prediction to make first, and an exercise to run", () => {
    expect(coding.length).toBeGreaterThanOrEqual(3);
    for (const lesson of coding) {
      expect(lesson.steps.filter((s) => s.predict).length).toBeGreaterThanOrEqual(1);
      // Every JavaScript and TypeScript lesson has exactly one exercise. A C# lesson has one or none: its code is run
      // by a service, and exercises are being added lesson by lesson.
      const csharp = lesson.steps.some((s) => s.code?.language === "C#");
      const exercises = lesson.steps.filter((s) => s.exercise);
      expect(exercises.length).toBeLessThanOrEqual(1);
      if (csharp) {
        for (const s of exercises) expect([s.exercise!.language, s.exercise!.harness !== undefined]).toEqual(["csharp", true]);
        continue;
      }
      expect(exercises.length).toBe(1);
      // The exercise's own solution is real code, and the starting code is not already the answer.
      const x = lesson.steps.find((s) => s.exercise)!.exercise!;
      expect(x.solution).not.toBe(x.starter);
    }
  });

  it("the checks refuse a coding step that is not fit to show", () => {
    const good = coding[0]!;
    const first = good.steps[0]!;
    const bad: StepLesson = {
      ...good,
      steps: [
        { ...first, code: { code: "x".repeat(80), line: 9 }, predict: { question: "?", options: ["a", "a"], answer: 3, why: "" } },
        { ...first, scene: { stats: [], nodes: [], links: [] } },
        { ...first, kind: "try", exercise: { task: [], starter: "", tests: [], solution: "" } },
        ...good.steps.slice(3),
      ],
    };
    const problems = stepLessonProblems(bad).join(" | ");
    for (const part of ["at most 16 lines of 62 characters", "running line must be a line of the program", "two to four different options", "names its answer", "one of the two", "task, starting code and a solution", "something to check"])
      expect(problems).toContain(part);
  });

  it("a run passes only when nothing threw, every check passed, and the output is as asked", () => {
    const tests = [{ name: "a", expr: "1", expected: 1 }];
    const ok = { output: ["1", "2"], error: null, tests: [{ name: "a", passed: true, got: "1" }] };
    expect(judge({ tests }, ok).passed).toBe(true);
    expect(judge({ tests, expectedOutput: ["1", "2"] }, ok).passed).toBe(true);
    expect(judge({ tests, expectedOutput: ["1", "3"] }, ok).passed).toBe(false);
    expect(judge({ tests, expectedOutput: ["1"] }, ok).passed).toBe(false);
    expect(judge({ tests }, { ...ok, error: "ReferenceError: x is not defined" }).passed).toBe(false);
    expect(judge({ tests }, { ...ok, tests: [{ name: "a", passed: false, got: "2" }] }).passed).toBe(false);
    expect(judge({ tests }, { ...ok, tests: [] }).passed).toBe(false); // a result that leaves checks out is not a pass
  });

  it("the page the code runs in cannot be broken out of by what it carries", () => {
    const html = runnerDocument();
    expect(html.match(/<script>/g)).toHaveLength(1);
    expect(html.match(/<\/script>/g)).toHaveLength(1);
    expect(html).toContain("new Worker(");
  });
});

describe("from a skill to where it is taught", () => {
  it("a skill with a lesson goes to the lesson; one that is a whole course goes to the course", () => {
    expect(learnLinkFor("Load Balancing")).toEqual({ href: "/prepare/learn/system-design/load-balancing", label: "Lesson: Load balancing" });
    expect(learnLinkFor("Redis")).toEqual({ href: "/prepare/learn/system-design/caching", label: "Lesson: Caching: remember the answer" });
    expect(learnLinkFor("  javascript ")).toEqual({ href: "/prepare/learn/javascript", label: "Course: JavaScript" });
    expect(learnLinkFor("Javascript")?.href).toBe("/prepare/learn/javascript");
    expect(learnLinkFor("System Design")?.href).toBe("/prepare/learn/system-design");
    expect(learnLinkFor("Closures")?.href).toBe("/prepare/learn/javascript/js-closures"); // the lesson, not the course
    expect(learnLinkFor("AWS")?.href).toBe("/prepare/learn/system-design/surviving-a-failure-on-aws");
  });

  it("a skill nothing is written for yet has no link, including courses that are only planned", () => {
    for (const skill of ["Angular", "Microsoft SQL Server", "Asp.net core", "Critical Thinking", "", "Java"]) expect(learnLinkFor(skill)).toBeNull();
    expect(learnLinkFor("C#")?.href).toBe("/prepare/learn/csharp");
    expect(learnLinkFor("Microsoft .NET Framework")?.href).toBe("/prepare/learn/csharp");
    expect(learnLinkFor("LINQ")?.href).toBe("/prepare/learn/csharp/cs-linq");
    expect(learnLinkFor("TypeScript")?.href).toBe("/prepare/learn/typescript");
    expect(learnLinkFor("Generics")?.href).toBe("/prepare/learn/typescript/ts-generics");
    // "Java" is not "JavaScript": names are matched whole, never by a part.
    expect(learnLinkFor("JavaScript frameworks")).toBeNull();
  });

  it("names are compared without regard to capitals, spacing or a version on the end", () => {
    expect(normalizeSkill("  Node.js   20 ")).toBe("node.js");
    expect(normalizeSkill("Angular 17")).toBe("angular");
    expect(normalizeSkill("ES6")).toBe("es6");
    expect(learnLinkFor("Node.js 20")?.href).toBe("/prepare/learn/javascript");
  });

  it("every lesson and course a skill can lead to exists", () => {
    const { lessons, courses } = skillLinkTargets();
    for (const slug of lessons) expect(LESSONS.some((l) => l.slug === slug)).toBe(true);
    for (const key of courses) expect(lessonsIn(key).length).toBeGreaterThan(0);
  });
});

describe("lessons written by AI", () => {
  const closures = findIn("javascript", "js-closures", LESSONS)!;
  const stored = (over: Partial<GeneratedLesson> = {}, lesson: unknown = { ...closures, slug: "javascript-written" }): GeneratedLesson => ({
    id: "1", slug: "javascript-written", course: "javascript", module: "js-functions", title: "Written", status: "draft", model: "m", createdAt: "2026-12-03T00:00:00Z", lesson, ...over,
  });
  const none = new Set<string>();

  it("a stored lesson that passes the checks is shown, in its course, after the built-in ones", () => {
    const read = readLesson(stored(), none);
    expect(read.problems).toEqual([]);
    const all = [...LESSONS, read.lesson!];
    expect(lessonsIn("javascript", all).map((l) => l.slug)).toEqual(["js-values-and-references", "js-closures", "javascript-written", "js-event-loop"]);
    expect(findIn("javascript", "javascript-written", all)?.title).toBe(closures.title);
    expect(neighbours(read.lesson!, all).previous?.slug).toBe("js-closures");
    expect(modulesIn("javascript", all).find((m) => m.key === "js-functions")!.lessons).toHaveLength(2);
    // Without it in the list, it is not found: the built-in list is the default.
    expect(findIn("javascript", "javascript-written")).toBeUndefined();
  });

  it("anything else that was stored is refused, with the reason", () => {
    const why = (item: GeneratedLesson, taken = none) => readLesson(item, taken).problems.join(" | ");
    expect(why(stored({}, null))).toContain("not a lesson");
    expect(why(stored({}, { title: "x" }))).toContain("not a lesson");
    expect(why(stored({}, { ...closures, slug: "javascript-written", steps: closures.steps.slice(0, 2) }))).toContain("5 to 12 steps");
    expect(why(stored({}, { ...closures, slug: "something-else" }))).toContain("does not match where it was stored");
    expect(why(stored({ module: "no-such-module" }, { ...closures, slug: "javascript-written", module: "no-such-module" }))).toContain("module does not exist");
    expect(why(stored(), new Set(["javascript-written"]))).toContain("already has this address");
    const playground = { ...closures, slug: "javascript-written", steps: closures.steps.map((s) => (s.kind === "try" ? { ...s, exercise: undefined, simulation: "load_balancer" } : s)) };
    expect(why(stored({}, playground))).toContain("cannot use a playground");
    // Steps that are not objects at all must not break the page.
    expect(readLesson(stored({}, { ...closures, slug: "javascript-written", steps: [1, 2, 3, 4, 5] }), none).lesson).toBeNull();
  });
});

describe("exercises run by the code-running service", () => {
  const harness = 'Check("Twice 2 is 4", () => Twice(2), 4);\nCheck("Twice 0 is 0", () => Twice(0), 0);';
  const names = checkNames(harness);

  it("the checks come first, then the helper, then the learner's code, and the count of lines before it is known", () => {
    const { program, linesBefore } = assemble({ harness }, "int Twice(int n) => n * 2;", "##check-abc");
    const lines = program.split("\n");
    expect(lines.slice(0, 3)).toEqual(["#nullable enable", "using System;", "using System.Collections.Generic;"]);
    expect(lines.indexOf('Check("Twice 2 is 4", () => Twice(2), 4);')).toBe(5);
    expect(lines[linesBefore]).toBe("int Twice(int n) => n * 2;"); // the learner's first line
    expect(lines[linesBefore - 1]).toBe("// ---- your code ----");
    expect(program).toContain('Console.WriteLine($"##check-abc|{name}|');
    expect(names).toEqual(["Twice 2 is 4", "Twice 0 is 0"]);
  });

  it("each run has a marker of its own", () => {
    const [a, b] = [newMarker(), newMarker()];
    expect(a).toMatch(/^##check-[a-z0-9]+$/);
    expect(a).not.toBe(b);
  });

  it("marked lines are the checks' verdicts; everything else is what the learner printed", () => {
    const stdout = "hello\n##check-abc|Twice 2 is 4|True|4\n##check-abc|Twice 0 is 0|False|1\n";
    const r = readRun({ tests: [] }, { outcome: "ok", stdout, stderr: "", compileOutput: "" }, "##check-abc", names);
    expect(r.output).toEqual(["hello"]);
    expect(r.tests).toEqual([{ name: "Twice 2 is 4", passed: true, got: "4" }, { name: "Twice 0 is 0", passed: false, got: "1" }]);
    expect(r.passed).toBe(false);
    // All true: passed. A line with another run's marker, or one the learner printed to look like a pass, is not counted.
    const all = readRun({ tests: [] }, { outcome: "ok", stdout: "##check-abc|Twice 2 is 4|True|4\n##check-abc|Twice 0 is 0|True|0", stderr: "", compileOutput: "" }, "##check-abc", names);
    expect(all.passed).toBe(true);
    const forged = readRun({ tests: [] }, { outcome: "ok", stdout: "##check-zzz|Twice 2 is 4|True|4\n##check-zzz|Twice 0 is 0|True|0", stderr: "", compileOutput: "" }, "##check-abc", names);
    expect([forged.passed, forged.tests.map((t) => t.got)]).toEqual([false, ["did not run", "did not run"]]);
  });

  it("a crash or a timeout is said, and never counts as a pass", () => {
    const crashed = readRun({ tests: [] }, { outcome: "runtime_error", stdout: "##check-abc|Twice 2 is 4|True|4", stderr: "Unhandled exception. System.DivideByZeroException: Attempted to divide by zero.\n   at Program", compileOutput: "" }, "##check-abc", names);
    expect([crashed.passed, crashed.error]).toEqual([false, "System.DivideByZeroException: Attempted to divide by zero."]);
    const slow = readRun({ tests: [] }, { outcome: "timed_out", stdout: "", stderr: "", compileOutput: "" }, "##check-abc", names);
    expect(slow.error).toContain("ran for too long");
  });

  it("the compiler's errors are counted in the learner's own lines, once each, and warnings are left out", () => {
    const text = [
      "/box/Main.cs(22,5): warning CS0168: The variable 'x' is declared but never used [/box/Main.csproj]",
      "/box/Main.cs(23,31): error CS1002: ; expected [/box/Main.csproj]",
      "/box/Main.cs(23,31): error CS1002: ; expected [/box/Main.csproj]",
      "/box/Main.cs(1,18): error CS0103: The name 'Twice' does not exist in the current context [/box/Main.csproj]",
    ].join("\n");
    expect(compilerMessages(text, 21)).toEqual([
      { line: 2, message: "; expected" },
      { line: null, message: "The name 'Twice' does not exist in the current context" },
    ]);
    expect(compilerMessages("something unexpected", 21)).toEqual([]);
  });
});

describe("progress", () => {
  const memory = () => {
    const map = new Map<string, string>();
    return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) };
  };

  it("moves forward only, and a lesson is done at its last step", () => {
    let p = reach({}, "caching", 3, 8);
    expect(p).toEqual({ caching: { step: 3, done: false } });
    p = reach(p, "caching", 1, 8); // going back to re-read
    expect(p.caching).toEqual({ step: 3, done: false });
    p = reach(p, "caching", 8, 8);
    expect(p.caching).toEqual({ step: 8, done: true });
    expect(reach(p, "caching", 2, 8)).toBe(p); // nothing to record
    expect(doneCount(p, ["caching", "load-balancing"])).toBe(1);
  });

  it("the account's copy and the browser's are merged by taking the furthest of each", () => {
    const browser = { caching: { step: 5, done: false }, "api-gateway": { step: 8, done: true } };
    const account = { caching: { step: 2, done: false }, "load-balancing": { step: 3, done: false }, "api-gateway": { step: 8, done: false } };
    expect(merge(browser, account)).toEqual({ caching: { step: 5, done: false }, "api-gateway": { step: 8, done: true }, "load-balancing": { step: 3, done: false } });
    // Only what the browser has beyond the account needs sending.
    expect(ahead(browser, account).map(([slug]) => slug)).toEqual(["caching", "api-gateway"]);
    expect(ahead(account, merge(browser, account))).toEqual([]);
  });

  it("is kept per person, without their address in the key, and survives bad or missing storage", () => {
    const storage = memory();
    const [mine, theirs] = [ownerKey("Avery@Example.test "), ownerKey("blake@example.test")];
    expect(mine).toBe(ownerKey("avery@example.test"));
    expect(mine).not.toBe(theirs);
    expect(mine).not.toContain("avery");
    writeProgress(storage, mine, reach({}, "caching", 2, 8));
    expect(readProgress(storage, mine)).toEqual({ caching: { step: 2, done: false } });
    expect(readProgress(storage, theirs)).toEqual({});
    storage.setItem(mine, '{"caching":{"step":"x"},"ok":{"step":2}}');
    expect(readProgress(storage, mine)).toEqual({ ok: { step: 2, done: false } });
    storage.setItem(mine, "{not json");
    expect(readProgress(storage, mine)).toEqual({});
    expect(readProgress(undefined, mine)).toEqual({});
    expect(() => writeProgress(undefined, mine, {})).not.toThrow();
  });
});
