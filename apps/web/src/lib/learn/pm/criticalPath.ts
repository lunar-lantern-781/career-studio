import type { StepLesson } from "../course";
import { link, node, stat } from "../steps/build";

type S = "key" | "late" | "idle" | "new" | undefined;
const tasks = (o: { design?: S; build?: S; content?: S; test?: S; launch?: S; buildNote?: string; contentNote?: string } = {}) => [
  node("design", "Design", "doc", 0, o.design, "2 weeks"),
  node("build", "Build", "task", 1, o.build, o.buildNote ?? "4 weeks"),
  node("content", "Content", "doc", 1, o.content, o.contentNote ?? "3 weeks"),
  node("test", "Test", "task", 3, o.test, "2 weeks"),
  node("launch", "Launch", "milestone", 4, o.launch, "1 week"),
];
const order = [link("design", "build", "then"), link("design", "content", "then"), link("build", "test", "then"), link("content", "test", "then"), link("test", "launch", "then")];
const critical = { design: "key", build: "key", test: "key", launch: "key" } as const;

export const criticalPath: StepLesson = {
  slug: "pm-critical-path",
  module: "pm-plan",
  title: "The critical path: which tasks set the date",
  summary: "Some tasks can slip without anyone noticing. Others move the launch by a day for every day they are late. Learn to tell which is which.",
  minutes: 10,
  level: "Beginner",
  learn: [
    { text: "How to draw tasks by what depends on what", atStep: 2 },
    { text: "What the critical path is and how to find it", atStep: 4 },
    { text: "What float is, and what it lets you do", atStep: 5 },
    { text: "Where to act when the project must finish sooner", atStep: 8 },
  ],
  steps: [
    {
      short: "The date",
      kind: "problem",
      title: "\"When will it be done?\"",
      body: [
        "The shop has five tasks: Design, 2 weeks. Build, 4. Content, 3. Test, 2. Launch, 1. Add them up and you get 12 weeks.",
        "But Build and Content can be done at the same time, by different people, once the design exists. So 12 is too many. The real number depends on the order.",
      ],
      predict: {
        question: "Build (4 weeks) and Content (3 weeks) run side by side after Design. Then Test, then Launch. How long is the project?",
        options: ["12 weeks", "9 weeks", "8 weeks", "7 weeks"],
        answer: 1,
        why: "Design 2, then the longer of Build and Content, which is 4, then Test 2 and Launch 1: 2 + 4 + 2 + 1 = 9.",
      },
      scene: { stats: [stat("Sum of all tasks", "12 weeks"), stat("Real length", "?")], nodes: tasks(), links: [] },
    },
    {
      short: "Dependencies",
      kind: "technique",
      title: "Draw what depends on what",
      body: [
        "An arrow from Design to Build says: Build cannot start until Design is finished. That is a dependency.",
        "Build and Content both wait for Design. Test waits for both of them, because you test the real site with the real words. Launch waits for Test. This picture is called a network diagram.",
      ],
      changes: [{ sign: "+", text: "Five arrows: what must finish before what" }],
      scene: { stats: [stat("Tasks", "5"), stat("Dependencies", "5")], nodes: tasks(), links: order },
    },
    {
      short: "Two paths",
      kind: "technique",
      title: "Add up every path from start to finish",
      body: [
        "Follow the arrows from the first task to the last. There are two routes. Through Build: 2 + 4 + 2 + 1 = 9 weeks. Through Content: 2 + 3 + 2 + 1 = 8 weeks.",
        "Both routes have to be completed before launch. So the project cannot finish before the longer one does.",
      ],
      changes: [{ sign: "+", text: "Path through Build: 9 weeks" }, { sign: "+", text: "Path through Content: 8 weeks" }],
      scene: { stats: [stat("Through Build", "9 weeks"), stat("Through Content", "8 weeks")], nodes: tasks(), links: order },
    },
    {
      short: "Critical path",
      kind: "solution",
      title: "The longest path is the critical path",
      body: [
        "The longest path sets the length of the project: 9 weeks. It is called the critical path, and the tasks on it are critical tasks: Design, Build, Test and Launch.",
        "Critical does not mean important or difficult. It means there is no slack: if a critical task is a day late, the project is a day late.",
      ],
      callout: { kind: "key", text: "The critical path is the longest chain of dependent tasks. Its length is the shortest time the project can take." },
      changes: [{ sign: "~", text: "Design, Build, Test, Launch: critical" }],
      scene: { stats: [stat("Project length", "9 weeks", "good"), stat("Critical tasks", "4 of 5")], nodes: tasks(critical), links: order },
    },
    {
      short: "Float",
      kind: "technique",
      title: "Float: how late a task can be",
      body: [
        "Content takes 3 weeks, but Build beside it takes 4. Content can start a week late, or take a week longer, and Test still starts on time. That spare week is its float.",
        "Float is where your freedom is. A person on a task with float can be lent to a critical task that is in trouble, without moving the launch.",
      ],
      callout: { kind: "know", text: "Critical tasks have zero float. That is another way of defining them." },
      changes: [{ sign: "~", text: "Content: 1 week of float" }],
      scene: { stats: [stat("Project length", "9 weeks"), stat("Float on Content", "1 week", "good")], nodes: tasks({ ...critical, content: "idle", contentNote: "3 wks, float 1" }), links: order },
    },
    {
      short: "A slip",
      kind: "problem",
      title: "A critical task slips a week",
      body: [
        "Build takes 5 weeks, not 4. It is on the critical path, so there is nothing to absorb it. Test starts a week late and so does Launch.",
        "The project is now 10 weeks. One week lost on a critical task is one week lost on the launch date, every time.",
      ],
      changes: [{ sign: "~", text: "Build: 4 → 5 weeks" }, { sign: "~", text: "Project: 9 → 10 weeks" }],
      scene: { stats: [stat("Project length", "10 weeks", "bad"), stat("Slip", "1 week", "bad")], nodes: tasks({ design: "key", build: "late", test: "key", launch: "late", buildNote: "5 weeks", content: "idle", contentNote: "3 wks, float 2" }), links: order },
    },
    {
      short: "Float used",
      kind: "technique",
      title: "A task with float slips, and nothing happens",
      body: [
        "Go back to the plan. This time Content is the one that takes a week longer: 4 weeks, not 3. It had a week of float, so Test still starts on time. Launch does not move.",
        "But its float is now gone. Both paths are 9 weeks and both are critical. One more day on either and the launch moves.",
      ],
      callout: { kind: "watch", text: "Used-up float is invisible on a status report that only says \"on track\". Report the float that is left, not just the date." },
      changes: [{ sign: "~", text: "Content: 3 → 4 weeks" }, { sign: "~", text: "Content is now critical too" }],
      scene: { stats: [stat("Project length", "9 weeks", "good"), stat("Float left", "none", "bad")], nodes: tasks({ ...critical, content: "key", contentNote: "4 weeks" }), links: order },
    },
    {
      short: "Go faster",
      kind: "technique",
      title: "To finish sooner, shorten the critical path",
      body: [
        "The client wants 8 weeks, not 9. Putting more people on Content achieves nothing: it is not what sets the date. Only shortening a critical task helps.",
        "Two ways. Crashing: add people or money to a critical task, such as Build. Fast-tracking: start a task before the one before it has finished, such as testing the catalogue while payments are still being built.",
      ],
      callout: { kind: "watch", text: "Both have a price. Crashing costs money, and new people slow a team down before they speed it up. Fast-tracking risks doing work twice." },
      changes: [{ sign: "~", text: "Build crashed: 4 → 3 weeks" }, { sign: "~", text: "Project: 9 → 8 weeks" }],
      scene: { stats: [stat("Project length", "8 weeks", "good"), stat("Extra cost", "£6,000", "bad")], nodes: tasks({ ...critical, build: "new", buildNote: "3 weeks, 2 people", content: "key" }), links: order },
    },
    {
      short: "Recap",
      kind: "recap",
      title: "Find the longest chain, and watch it",
      body: [
        "Draw the tasks with their dependencies, add up each path, and the longest is the critical path. Its length is the shortest the project can be.",
        "Tasks off it have float, which is freedom to use. Tasks on it have none: guard them, and shorten them when the date must come in.",
      ],
      scene: { stats: [stat("Project length", "9 weeks"), stat("Critical tasks", "4 of 5"), stat("Float on Content", "1 week")], nodes: tasks({ ...critical, content: "idle", contentNote: "3 wks, float 1" }), links: order },
    },
  ],
  quiz: [
    {
      question: "What is the critical path?",
      options: ["The most difficult tasks", "The tasks the client cares about", "The longest chain of dependent tasks", "The tasks done first"],
      answer: 2,
      why: "Its total length is the shortest time the project can take, and any delay on it delays the finish.",
    },
    {
      question: "A task has two weeks of float and runs one week late. What happens to the finish date?",
      options: ["Nothing: it had float to spare", "It moves by one week", "It moves by two weeks", "The project stops"],
      answer: 0,
      why: "Float is exactly the amount a task can slip without moving the end. One week of it is left.",
    },
    {
      question: "The project must finish a week sooner. Where do you add people?",
      options: ["To whichever task is biggest", "To a task with float", "To every task equally", "To a task on the critical path"],
      answer: 3,
      why: "Only critical tasks set the date. Speeding up a task that has float changes nothing.",
    },
  ],
};
