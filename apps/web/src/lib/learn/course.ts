import type { AlgoFrame } from "./algo";
import type { Lesson as DeepDive, SimulationType } from "./types";

/**
 * A lesson told in small steps, each with a picture that changes: one idea a step, a problem then what solves
 * it. This is the shape lessons are written in. Like everything in the Learning Studio it is data, drawn by
 * components written and tested once; a lesson cannot put anything on the page that is not in this shape.
 *
 * Sized for someone new to the subject: a lesson is one small concept (five to twelve steps, about ten
 * minutes), and a step is a title, at most two short paragraphs and at most one callout. The limits are checked.
 */
export type StepKind = "problem" | "solution" | "technique" | "try" | "recap";
export const STEP_KIND_LABELS: Record<StepKind, string> = { problem: "Problem", solution: "Solution", technique: "Technique", try: "Try it", recap: "Recap" };

export type NodeKind =
  | "people" | "browser" | "dns" | "cdn" | "balancer" | "gateway" | "server" | "service" | "database" | "cache" | "queue" | "zone"
  // For lessons about projects and people, not machines:
  | "goal" | "task" | "milestone" | "risk" | "doc";
export type NodeState = "ok" | "busy" | "down" | "idle" | "new" | "late" | "done" | "key";
export const NODE_STATE_WORDS: Record<NodeState, string> = {
  ok: "working normally", busy: "overloaded", down: "down", idle: "idle", new: "just added",
  late: "running late", done: "finished", key: "one that matters most here",
};

export interface SceneNode {
  id: string;
  label: string;
  kind: NodeKind;
  /** Column in the picture, 0 (left) to 4 (right). Nodes in one column are stacked in the order given. */
  col: 0 | 1 | 2 | 3 | 4;
  state?: NodeState;
  /** A short fact shown under the label: "CPU 97%", "v2", "3 waiting". */
  note?: string;
}

export type Flow = "request" | "heavy" | "probe" | "blocked" | "copy" | "then" | "feeds";
export const FLOW_WORDS: Record<Flow, string> = {
  request: "sends requests to", heavy: "sends heavy requests to", probe: "checks the health of", blocked: "cannot reach", copy: "copies data to",
  // For plans and people: one thing has to finish before the next, or one thing leads to another.
  then: "must finish before", feeds: "leads to",
};

export interface SceneLink {
  from: string;
  to: string;
  /** What is moving along the line. Without one the line only shows that the two are connected. */
  flow?: Flow;
  label?: string;
}

export interface Scene {
  /** The numbers along the top: what a dashboard would show at this moment. */
  stats: { label: string; value: string; tone?: "good" | "bad" }[];
  nodes: SceneNode[];
  links: SceneLink[];
}

/**
 * The picture for a step of a coding lesson: the program, the line that is running, and what the machine holds
 * at that moment, as a debugger would show it. Written by hand for each step, so nothing is executed to show it.
 */
export interface CodeScene {
  /** The whole program, the same on every step it appears in, so the eye can stay on it. */
  code: string;
  /** The line or lines being run now, counting from 1. None when the step is about the program as a whole. */
  line?: number | number[];
  /** Variables in view, in the order they were made. `changed` marks the ones this step touched. */
  variables?: { name: string; value: string; changed?: boolean; scope?: string }[];
  /** Objects and functions that variables point at, each with a short name such as "#1". */
  objects?: { id: string; value: string; changed?: boolean }[];
  /** The call stack, the bottom first; the last one is what is running. */
  stack?: string[];
  /** What has been printed so far. */
  output?: string[];
  /** For lessons on the event loop: what is waiting to run. */
  queues?: { microtasks: string[]; tasks: string[] };
  /** For TypeScript: what the compiler knows each name to be at this point. */
  types?: { name: string; type: string; changed?: boolean }[];
  /** What the compiler reports, before anything runs. An empty list means it compiles. */
  errors?: { line: number; message: string }[];
  /** What the compiler warns about but still accepts: the program compiles and may go wrong when it runs. */
  warnings?: { line: number; message: string }[];
  /**
   * For lessons on algorithms: the array being worked on at this moment, with its pointers (and a stack). Taken
   * from a frame of the real algorithm (lib/learn/algo), never drawn by hand.
   */
  cells?: Pick<AlgoFrame, "items" | "marks" | "pointers" | "stack" | "tree" | "queue" | "list"> & { bars?: boolean; label?: string; stackLabel?: string };
  /** The language the program is written in, shown above it. JavaScript when not said. */
  language?: "JavaScript" | "TypeScript" | "C#";
  /**
   * Lines the program needs in front of it to compile that are not part of what is being taught (a package
   * reference, a using). Not shown as part of the program; the lesson's checks put them back.
   */
  setup?: string;
}

/** A question to answer before the lesson shows what happens: guessing first makes the answer stick. */
export interface Prediction {
  question: string;
  options: string[];
  answer: number;
  why: string;
}

/** Code for the person to write and run, with checks that say whether it does what was asked. */
export interface Exercise {
  /**
   * "ts": TypeScript, type-checked in the browser first and run there only when the compiler accepts it.
   * "csharp": C#, compiled and run by the code-running service, with its checks written in `harness`.
   * JavaScript, run in the browser, when not said.
   */
  language?: "ts" | "csharp";
  /** For "csharp": the checks, as C# statements calling Check("name", () => what to try, expected). Names must differ and hold no "|". */
  harness?: string;
  /** What to do, in a sentence or two. */
  task: string[];
  starter: string;
  /** Each is an expression evaluated after their code, and the value it must give (compared as JSON). */
  tests: { name: string; expr: string; expected: unknown }[];
  /** What the program must print, line by line, when that is the point of the exercise. */
  expectedOutput?: string[];
  /** One way to do it, shown only when asked for. */
  solution: string;
  /** How long to wait for timers and promises to finish before reading the output, in milliseconds. */
  settleMs?: number;
}

export interface LessonStep {
  /** A word or two for the timeline. */
  short: string;
  kind: StepKind;
  title: string;
  /** One or two short paragraphs. `code` between backticks is the only markup. */
  body: string[];
  callout?: { kind: "key" | "watch" | "know"; text: string };
  /** What is different in the picture from the step before: added, removed, changed. */
  changes?: { sign: "+" | "-" | "~"; text: string }[];
  /** The picture: boxes and lines for a system, or... */
  scene?: Scene;
  /** ...a program with the machine's state, for a coding lesson. A step has one or the other. */
  code?: CodeScene;
  predict?: Prediction;
  /** For a "try" step: the playground shown in place of the picture, or... */
  simulation?: SimulationType;
  /** ...code to write and run. */
  exercise?: Exercise;
}
export const CALLOUT_LABELS = { key: "Key idea", watch: "Watch out", know: "Good to know" } as const;

export interface StepLesson {
  slug: string;
  module: ModuleKey;
  title: string;
  summary: string;
  minutes: number;
  level: "Beginner" | "Intermediate";
  /** What the person will be able to explain afterwards; each is ticked off at the step that covers it. */
  learn: { text: string; atStep: number }[];
  steps: LessonStep[];
  quiz: { question: string; options: string[]; answer: number; why: string }[];
  /** Longer material for afterwards: a working example to build, production failures, interview questions. */
  deeper?: DeepDive;
}

/**
 * What a list of lessons needs to know about one: enough to name it, say how long it is and find it by a word.
 * It is a few hundred characters where the lesson itself is thousands, so pages that list lessons carry these.
 */
export interface LessonInfo {
  slug: string;
  module: ModuleKey;
  title: string;
  summary: string;
  minutes: number;
  level: StepLesson["level"];
  /** How many steps the lesson has. */
  stepCount: number;
  /** What the person will be able to explain afterwards, for searching. */
  goals: string[];
}

export const infoOf = (lesson: StepLesson): LessonInfo => ({
  slug: lesson.slug, module: lesson.module, title: lesson.title, summary: lesson.summary, minutes: lesson.minutes, level: lesson.level,
  stepCount: lesson.steps.length, goals: lesson.learn.map((g) => g.text),
});

/** The course, in the order it is best taken. Titles without a lesson yet are shown as coming. */
export const MODULES = [
  { key: "fundamentals", title: "Fundamentals", about: "What actually happens between a click and a page.", coming: ["Latency and throughput", "HTTP in ten minutes"] },
  { key: "scalability", title: "Scalability", about: "Serving more users than one machine can.", coming: ["Stateless services", "Auto scaling"] },
  { key: "caching", title: "Caching", about: "Not doing the same work twice.", coming: ["Cache invalidation", "Content delivery networks"] },
  { key: "data", title: "Data", about: "Keeping data safe, fast and in more than one place.", coming: ["Indexes", "Replication", "Sharding", "Transactions"] },
  { key: "apis", title: "APIs and messaging", about: "How services talk to each other and to the outside.", coming: ["Rate limiting", "Message queues", "Pub/sub and events"] },
  { key: "reliability", title: "Reliability", about: "Staying up when parts fail.", coming: ["Timeouts and retries", "Circuit breakers", "Observability"] },
  { key: "cloud", title: "Cloud building blocks", about: "The same ideas as AWS and Azure name them.", coming: ["Virtual networks", "Serverless functions", "Azure App Service and Service Bus"] },
  { key: "security", title: "Security", about: "Who is calling, and what they may do.", coming: ["Authentication", "Authorization", "Secrets"] },
  { key: "js-values", title: "Values and variables", about: "What a variable really holds, and what copying one does.", coming: ["Types and typeof", "Equality: == and ===", "Arrays in depth"] },
  { key: "js-functions", title: "Functions and scope", about: "Where a name can be seen, and what a function remembers.", coming: ["this", "Higher-order functions", "Modules"] },
  { key: "js-async", title: "Asynchronous JavaScript", about: "How one thread does many things without waiting.", coming: ["Promises", "async and await", "Fetching data and handling errors"] },
  { key: "ts-basics", title: "Types and inference", about: "What a type is, and how mistakes are caught before the code runs.", coming: ["Interfaces and type aliases", "Optional and readonly", "Functions and their types"] },
  { key: "ts-unions", title: "Unions and narrowing", about: "Values that can be one of several things, and how to tell which.", coming: ["Type guards", "The never type", "Modelling data with unions"] },
  { key: "ts-generics", title: "Generics", about: "Code that works for any type and still knows which one it has.", coming: ["Generic types", "keyof and indexed types", "Utility types"] },
  { key: "cs-types", title: "Types and memory", about: "What a variable holds, and what copying it does.", coming: ["Boxing and unboxing", "Enums", "Generics"] },
  { key: "cs-linq", title: "Collections and LINQ", about: "Asking questions of data without writing the loops.", coming: ["IEnumerable and IQueryable", "Sets and queues", "Sorting and paging"] },
  { key: "cs-async", title: "async and await", about: "Waiting without blocking a thread.", coming: ["Parallel work", "Channels", "ValueTask"] },
  { key: "cs-app", title: "Building applications", about: "The pieces every .NET application is assembled from.", coming: ["Configuration and options", "Logging", "Middleware"] },
  { key: "pm-plan", title: "Planning the work", about: "Turning a goal into a plan that can be estimated, scheduled and defended.", coming: ["Estimating: three points, not one", "Agile: Scrum in one sprint", "Budgets and earned value"] },
  { key: "pm-people", title: "Risk and people", about: "What might go wrong, and who has to be kept on side.", coming: ["Running a meeting that decides something", "Saying no to scope", "Status reports people read"] },
  { key: "dsa-search", title: "Searching and pointers", about: "Finding things in a list without looking at all of it.", coming: ["Big O in ten minutes", "Sliding window", "Hash maps for lookups"] },
  { key: "dsa-sorting", title: "Sorting", about: "Putting things in order, and what it costs.", coming: ["Insertion sort", "Merge sort", "Quick sort"] },
  { key: "dsa-stacks", title: "Stacks, queues and linked lists", about: "Structures that decide what comes out next, and one that is built from arrows.", coming: ["Hash tables from the inside", "Fast and slow pointers", "Backtracking"] },
  { key: "dsa-trees", title: "Trees", about: "Data that branches, so that most of it can be skipped.", coming: ["Walking a tree in order", "Balanced trees", "Heaps and priority queues"] },
] as const;
export type ModuleKey = (typeof MODULES)[number]["key"];

/**
 * The courses on the Learn page. A course with modules can be opened; one without is shown as coming, with what
 * it will cover, so people can see where the Learning Studio is going.
 */
export const AUDIENCES = ["developer", "project"] as const;
/** Who a course is for. Someone whose profile says neither is shown every course alike. */
export type Audience = (typeof AUDIENCES)[number];
export const AUDIENCE_WORDS: Record<Audience, string> = { developer: "software development", project: "project and delivery management" };

export const COURSES: { key: string; title: string; about: string; modules: ModuleKey[]; topics: string[]; audience: Audience[] }[] = [
  {
    key: "system-design",
    title: "System design",
    about: "How web systems are put together and kept running: requests, scaling, caching, APIs, failure, and the cloud services that provide them.",
    modules: ["fundamentals", "scalability", "caching", "data", "apis", "reliability", "cloud", "security"],
    topics: [],
    audience: ["developer"],
  },
  {
    key: "javascript",
    title: "JavaScript",
    about: "The language as it really runs: step through code line by line, watch the values change, guess what it prints, then write and run your own.",
    modules: ["js-values", "js-functions", "js-async"],
    topics: [],
    audience: ["developer"],
  },
  {
    key: "typescript",
    title: "TypeScript",
    about: "Types that catch mistakes before the code runs: see what the compiler knows at each line, guess whether it will compile, then write code a real type checker judges.",
    modules: ["ts-basics", "ts-unions", "ts-generics"],
    topics: [],
    audience: ["developer"],
  },
  {
    key: "csharp",
    title: "C# and .NET",
    about: "The parts of C# that come up in real work and in interviews: step through a program, see what is in memory and what is printed, and guess before you are shown.",
    modules: ["cs-types", "cs-linq", "cs-async", "cs-app"],
    topics: [],
    audience: ["developer"],
  },
  {
    key: "dsa",
    title: "Data structures and algorithms",
    about: "The classic techniques, watched as they run: cells light up, pointers move and numbers slide into place, on the example or on input of your own. Then you write it yourself.",
    modules: ["dsa-search", "dsa-sorting", "dsa-stacks", "dsa-trees"],
    topics: [],
    audience: ["developer"],
  },
  {
    key: "project-management",
    title: "Project management",
    about: "The handful of ideas every project runs on: what can flex, how work is broken down and scheduled, what might go wrong, and who has to be kept on side. Each told step by step on one worked project.",
    modules: ["pm-plan", "pm-people"],
    topics: [],
    audience: ["project"],
  },
  { key: "angular", title: "Angular", about: "How an Angular application updates what is on the screen.", modules: [], topics: ["Components and data flow", "Change detection", "Signals", "RxJS in practice"], audience: ["developer"] },
];

export const STEP_LIMITS = { minSteps: 5, maxSteps: 12, paragraphs: 2, paragraph: 340, title: 60, short: 14, label: 16, note: 18, nodes: 9, callout: 220, codeLines: 16, codeWidth: 62 } as const;

/** What is wrong with a lesson; empty when it can be shown. Run on every lesson in the tests, and on anything AI writes later. */
export function stepLessonProblems(lesson: StepLesson): string[] {
  const problems: string[] = [];
  const need = (ok: boolean, what: string) => void (ok || problems.push(what));
  need(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(lesson.slug), "slug must be lower-case words joined by hyphens");
  need(MODULES.some((m) => m.key === lesson.module), "unknown module");
  need(lesson.title.trim().length > 0 && lesson.summary.trim().length > 0, "title and summary are required");
  need(lesson.minutes >= 3 && lesson.minutes <= 20, "a lesson is 3 to 20 minutes: split anything longer");
  need(lesson.steps.length >= STEP_LIMITS.minSteps && lesson.steps.length <= STEP_LIMITS.maxSteps, `${STEP_LIMITS.minSteps} to ${STEP_LIMITS.maxSteps} steps`);
  need(lesson.steps.at(-1)?.kind === "recap", "the last step is the recap");
  need(lesson.learn.length >= 2 && lesson.learn.every((l) => l.atStep >= 1 && l.atStep <= lesson.steps.length), "two or more things to learn, each tied to a step");
  lesson.steps.forEach((step, i) => {
    const at = `step ${i + 1}`;
    need(step.title.trim().length > 0 && step.title.length <= STEP_LIMITS.title, `${at}: a title of at most ${STEP_LIMITS.title} characters`);
    need(step.short.trim().length > 0 && step.short.length <= STEP_LIMITS.short, `${at}: a timeline name of at most ${STEP_LIMITS.short} characters`);
    need(step.body.length >= 1 && step.body.length <= STEP_LIMITS.paragraphs, `${at}: one or two paragraphs`);
    need(step.body.every((p) => p.trim().length > 0 && p.length <= STEP_LIMITS.paragraph), `${at}: paragraphs of at most ${STEP_LIMITS.paragraph} characters`);
    need(!step.callout || step.callout.text.length <= STEP_LIMITS.callout, `${at}: a callout of at most ${STEP_LIMITS.callout} characters`);
    const hands = (step.simulation ? 1 : 0) + (step.exercise ? 1 : 0);
    need((step.kind === "try") === (hands === 1) && hands <= 1, `${at}: a "try" step has a playground or an exercise, and only a "try" step has one`);
    need((step.scene ? 1 : 0) + (step.code ? 1 : 0) === 1, `${at}: a step has a picture of a system or a program, one of the two`);
    if (step.predict) {
      const p = step.predict;
      need(p.options.length >= 2 && p.options.length <= 4 && new Set(p.options).size === p.options.length, `${at}: a prediction has two to four different options`);
      need(Number.isInteger(p.answer) && p.answer >= 0 && p.answer < p.options.length && p.why.trim().length > 0, `${at}: a prediction names its answer and says why`);
    }
    if (step.exercise) {
      const x = step.exercise;
      need(x.task.length >= 1 && x.starter.trim().length > 0 && x.solution.trim().length > 0, `${at}: an exercise has a task, starting code and a solution`);
      // For TypeScript, compiling is itself a check, so there may be nothing further to test.
      const checks = [...(x.harness ?? "").matchAll(/\bCheck\(\s*"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]!);
      need(x.language === "ts" || x.language === "csharp" || x.tests.length + (x.expectedOutput?.length ?? 0) > 0, `${at}: an exercise has something to check`);
      need(x.language !== "csharp" || (checks.length >= 1 && new Set(checks).size === checks.length && checks.every((c) => !c.includes("|")) && x.tests.length === 0), `${at}: a C# exercise has its checks in a harness, each with a name of its own`);
      need((x.language === "csharp") === (x.harness !== undefined), `${at}: a harness is for a C# exercise, and a C# exercise has one`);
    }
    if (step.code) {
      const lines = step.code.code.split("\n");
      const current = step.code.line === undefined ? [] : [step.code.line].flat();
      need(lines.length <= STEP_LIMITS.codeLines && lines.every((l) => l.length <= STEP_LIMITS.codeWidth), `${at}: a program of at most ${STEP_LIMITS.codeLines} lines of ${STEP_LIMITS.codeWidth} characters`);
      need(current.every((n) => Number.isInteger(n) && n >= 1 && n <= lines.length), `${at}: the running line must be a line of the program`);
      need([...(step.code.errors ?? []), ...(step.code.warnings ?? [])].every((e) => Number.isInteger(e.line) && e.line >= 1 && e.line <= lines.length && e.message.trim().length > 0), `${at}: a compiler error must be on a line of the program and say something`);
    }
    const scene = step.scene;
    if (!scene) return;
    const ids = scene.nodes.map((n) => n.id);
    need(scene.nodes.length >= 1 && scene.nodes.length <= STEP_LIMITS.nodes, `${at}: one to ${STEP_LIMITS.nodes} things in the picture`);
    need(new Set(ids).size === ids.length, `${at}: each thing in the picture needs its own id`);
    need(scene.nodes.every((n) => n.label.length <= STEP_LIMITS.label && (n.note ?? "").length <= STEP_LIMITS.note), `${at}: labels of at most ${STEP_LIMITS.label} and notes of at most ${STEP_LIMITS.note} characters`);
    need([0, 1, 2, 3, 4].every((col) => scene.nodes.filter((n) => n.col === col).length <= 4), `${at}: at most four things in a column`);
    need(scene.links.every((l) => ids.includes(l.from) && ids.includes(l.to) && l.from !== l.to), `${at}: every line joins two different things that are in the picture`);
    need(scene.stats.length <= 5, `${at}: at most five numbers along the top`);
  });
  need(lesson.quiz.length >= 2 && lesson.quiz.length <= 4, "two to four quiz questions");
  lesson.quiz.forEach((q, i) => {
    need(q.options.length >= 2 && q.options.length <= 4 && new Set(q.options).size === q.options.length, `quiz ${i + 1}: two to four different options`);
    need(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length, `quiz ${i + 1}: the answer must be one of the options`);
    need(q.why.trim().length > 0, `quiz ${i + 1}: say why`);
  });
  need(lesson.quiz.length < 3 || new Set(lesson.quiz.map((q) => q.answer)).size > 1, "the right answers must not all be in the same position");
  return problems;
}

/** The picture in words, for people who cannot see it: what is there, its state, and what moves where. */
export function describeScene(scene: Scene): string {
  const name = (id: string) => scene.nodes.find((n) => n.id === id)?.label ?? id;
  const things = scene.nodes.map((n) => `${n.label}${n.state && n.state !== "ok" ? ` (${NODE_STATE_WORDS[n.state]})` : ""}${n.note ? `, ${n.note}` : ""}`);
  const lines = scene.links.map((l) => `${name(l.from)} ${l.flow ? FLOW_WORDS[l.flow] : "is connected to"} ${name(l.to)}${l.label ? ` (${l.label})` : ""}`);
  const stats = scene.stats.map((s) => `${s.label} ${s.value}`);
  return [`In the picture: ${things.join("; ")}.`, lines.length > 0 ? `${lines.join("; ")}.` : "", stats.length > 0 ? `Numbers: ${stats.join(", ")}.` : ""].filter(Boolean).join(" ");
}
