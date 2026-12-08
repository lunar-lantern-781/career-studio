import type { StepLesson } from "../course";

const ORDER = `console.log("A");
setTimeout(() => console.log("B"), 0);
Promise.resolve().then(() => console.log("C"));
console.log("D");`;

const BLOCKING = `button.onclick = () => {
  const end = Date.now() + 3000;
  while (Date.now() < end) {} // 3 seconds of work
  console.log("done");
};`;

const none = { microtasks: [], tasks: [] };

export const eventLoop: StepLesson = {
  slug: "js-event-loop",
  module: "js-async",
  title: "The event loop",
  summary: "Why a timer set to zero still runs last, why promises jump the queue, and why one slow loop freezes a whole page.",
  minutes: 11,
  level: "Beginner",
  learn: [
    { text: "JavaScript runs one thing at a time, on the call stack", atStep: 2 },
    { text: "Where a timer's callback waits", atStep: 4 },
    { text: "Microtasks (promises) run before tasks (timers)", atStep: 7 },
    { text: "Why long-running code freezes the page", atStep: 9 },
  ],
  steps: [
    {
      short: "What order?",
      kind: "problem",
      title: "Four lines, in what order?",
      body: [
        "Each line prints a letter. Line 2 uses a timer with a delay of zero. Line 3 uses a promise that is already resolved.",
        "Zero delay sounds like \"now\". Decide the order before going on.",
      ],
      predict: {
        question: "What is printed, in order?",
        options: ["A B C D", "A D B C", "A D C B", "A C D B"],
        answer: 2,
        why: "The plain lines run first (A, D). Then waiting promise callbacks (C). Only then timers (B).",
      },
      code: { code: ORDER },
    },
    {
      short: "One at a time",
      kind: "technique",
      title: "One thread, one call stack",
      body: [
        "JavaScript does one thing at a time. What it is doing right now is on the call stack. It cannot start anything else until the stack is empty.",
        "Line 1 runs straight away: A is printed.",
      ],
      callout: { kind: "key", text: "Nothing interrupts running JavaScript. A callback can only start when the current code has completely finished." },
      changes: [{ sign: "~", text: "Printed: A" }],
      code: { code: ORDER, line: 1, stack: ["(file)", 'console.log("A")'], queues: none, output: ["A"] },
    },
    {
      short: "The timer",
      kind: "technique",
      title: "setTimeout hands the work away",
      body: [
        "Line 2 does not run the arrow function. It gives it to the browser with a note: call this after 0 ms. Then the line is finished and the program carries on.",
        "The browser's timer is not part of JavaScript's single thread, which is how waiting never blocks the code.",
      ],
      changes: [{ sign: "~", text: "Callback given to the browser's timer" }],
      code: { code: ORDER, line: 2, stack: ["(file)", "setTimeout(...)"], queues: none, output: ["A"] },
    },
    {
      short: "Task queue",
      kind: "technique",
      title: "The callback joins the task queue",
      body: [
        "The timer fires at once (0 ms). But the stack is busy with the file, so the callback cannot run. It is put in the task queue to wait its turn.",
        "A delay is a minimum, not a promise: \"not before 0 ms\", and only when JavaScript is free.",
      ],
      callout: { kind: "watch", text: "setTimeout(fn, 0) does not mean now. It means: as soon as you are free, after everything already waiting." },
      changes: [{ sign: "+", text: "Task waiting: print B" }],
      code: { code: ORDER, line: 2, stack: ["(file)"], queues: { microtasks: [], tasks: ['() => log("B")'] }, output: ["A"] },
    },
    {
      short: "The promise",
      kind: "technique",
      title: "A promise callback joins a different queue",
      body: [
        "Line 3: the promise is already resolved, so its `.then` callback is ready. It too cannot run while the file is running, so it waits.",
        "But it waits in a separate, higher-priority line: the microtask queue.",
      ],
      changes: [{ sign: "+", text: "Microtask waiting: print C" }],
      code: { code: ORDER, line: 3, stack: ["(file)"], queues: { microtasks: ['() => log("C")'], tasks: ['() => log("B")'] }, output: ["A"] },
    },
    {
      short: "Finish file",
      kind: "technique",
      title: "The file finishes first",
      body: [
        "Line 4 is ordinary code, so it runs now: D is printed. That was the last line, and the call stack is empty for the first time.",
        "Two callbacks are waiting. Which goes first?",
      ],
      changes: [{ sign: "~", text: "Printed: D" }, { sign: "~", text: "Call stack empty" }],
      code: { code: ORDER, line: 4, stack: [], queues: { microtasks: ['() => log("C")'], tasks: ['() => log("B")'] }, output: ["A", "D"] },
    },
    {
      short: "Microtasks",
      kind: "technique",
      title: "Microtasks go first, all of them",
      body: [
        "Whenever the stack empties, JavaScript first runs every waiting microtask, until that queue is empty. So the promise callback runs: C.",
        "Promise callbacks and the code after an `await` are microtasks. That is why they feel almost immediate.",
      ],
      callout: { kind: "key", text: "Order when the stack is empty: all microtasks, then one task, then all microtasks again, and so on." },
      changes: [{ sign: "-", text: "Microtask ran" }, { sign: "~", text: "Printed: C" }],
      code: { code: ORDER, line: 3, stack: ['() => log("C")'], queues: { microtasks: [], tasks: ['() => log("B")'] }, output: ["A", "D", "C"] },
    },
    {
      short: "Then a task",
      kind: "technique",
      title: "Then one task",
      body: [
        "With no microtasks left, the event loop takes one task from the task queue: the timer's callback. B is printed, last of all.",
        "This cycle, forever, is the event loop: run what is on the stack, then microtasks, then the next task.",
      ],
      changes: [{ sign: "-", text: "Task ran" }, { sign: "~", text: "Printed: B" }],
      code: { code: ORDER, line: 2, stack: ['() => log("B")'], queues: none, output: ["A", "D", "C", "B"] },
    },
    {
      short: "Frozen page",
      kind: "problem",
      title: "Why a slow loop freezes the page",
      body: [
        "Clicks, typing, timers and screen updates are all tasks waiting in that queue. While this handler spins for three seconds, the stack is never empty, so none of them can run.",
        "The page does not respond at all: buttons do nothing, animations stop. The code is not broken. It is hogging the only thread.",
      ],
      callout: { kind: "watch", text: "Never do long work in one go on the main thread. Break it up, make it asynchronous, or move it to a Web Worker." },
      code: { code: BLOCKING, line: 3, stack: ["onclick handler"], queues: { microtasks: [], tasks: ["click", "click", "repaint", "timer"] }, output: [] },
    },
    {
      short: "Try it",
      kind: "try",
      title: "Your turn: put them in order",
      body: [
        "This prints 1, 3, 2. Change it so that it prints 1, 2, 3, keeping the `setTimeout` and all three `console.log` calls.",
        "Think about where line 3 has to be so that it runs after the timer's callback.",
      ],
      exercise: {
        task: ["Make the program print 1, then 2, then 3. Keep the setTimeout; do not remove any console.log."],
        starter: `console.log(1);
setTimeout(() => {
  console.log(2);
}, 0);
console.log(3);`,
        tests: [],
        expectedOutput: ["1", "2", "3"],
        settleMs: 400,
        solution: `console.log(1);
setTimeout(() => {
  console.log(2);
  console.log(3);
}, 0);`,
      },
      code: { code: ORDER },
    },
    {
      short: "Recap",
      kind: "recap",
      title: "Recap",
      body: [
        "JavaScript runs one thing at a time. Callbacks wait until the stack is empty: promise callbacks (microtasks) first, all of them, then one timer or event (a task).",
        "So A, D, C, B. And because everything shares one thread, code that runs for a long time stops the whole page.",
      ],
      code: { code: ORDER, stack: [], queues: none, output: ["A", "D", "C", "B"] },
    },
  ],
  quiz: [
    {
      question: "setTimeout(fn, 0) is called. When does fn run?",
      options: ["Immediately, before the next line", "After the current code finishes and any waiting promise callbacks have run", "Exactly 0 ms later, interrupting the current code", "Never"],
      answer: 1,
      why: "The callback is a task. It waits for the stack to empty and for all microtasks to run first. Nothing interrupts running code.",
    },
    {
      question: "A promise callback and a timer callback are both waiting. Which runs first?",
      options: ["The promise callback, because microtasks run before tasks", "The timer, because it was set to 0 ms", "Whichever was created first", "They run at the same time"],
      answer: 0,
      why: "When the stack empties, the whole microtask queue is run before the next task is taken.",
    },
    {
      question: "A click handler runs a calculation that takes 5 seconds. What does the user see?",
      options: ["The page stays responsive, because JavaScript is asynchronous", "Only that button is disabled", "The whole page is frozen for 5 seconds", "The browser runs it on another thread automatically"],
      answer: 2,
      why: "Clicks, input and repainting are tasks on the same thread. While the handler runs, none of them can be processed.",
    },
  ],
};
