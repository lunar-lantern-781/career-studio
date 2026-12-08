import type { StepLesson } from "../course";

const COUNTER = `function makeCounter() {
  let count = 0;
  return function () {
    count = count + 1;
    return count;
  };
}

const next = makeCounter();
console.log(next());
console.log(next());`;

const TWO = `const a = makeCounter();
const b = makeCounter();
a();
a();
console.log(a(), b());`;

const LOOP_VAR = `for (var i = 0; i < 3; i++) {
  setTimeout(() => console.log(i), 0);
}`;

const LOOP_LET = `for (let i = 0; i < 3; i++) {
  setTimeout(() => console.log(i), 0);
}`;

export const closures: StepLesson = {
  slug: "js-closures",
  module: "js-functions",
  title: "Closures: functions that remember",
  summary: "How a function keeps using a variable after the function that made it has finished, and the classic loop bug this explains.",
  minutes: 10,
  level: "Beginner",
  learn: [
    { text: "A function can see the variables around where it was written", atStep: 2 },
    { text: "What a closure is, and why the variable survives", atStep: 4 },
    { text: "Each call makes its own separate variables", atStep: 6 },
    { text: "The var-in-a-loop bug, and why let fixes it", atStep: 8 },
  ],
  steps: [
    {
      short: "A puzzle",
      kind: "problem",
      title: "Where does count live?",
      body: [
        "`makeCounter` makes a variable `count`, returns a function, and finishes. Normally a function's variables are gone when it returns.",
        "Yet we then call `next()` twice, and it uses `count`. What do the two calls print?",
      ],
      predict: {
        question: "What do lines 10 and 11 print?",
        options: ["1 then 1", "1 then 2", "0 then 1", "An error: count is not defined"],
        answer: 1,
        why: "The returned function keeps count alive and adds to the same one each time. That is a closure.",
      },
      code: { code: COUNTER },
    },
    {
      short: "Looking out",
      kind: "technique",
      title: "A function can see outwards",
      body: [
        "Look at the inner function on lines 3 to 6. It uses `count`, but does not declare it. JavaScript looks for the name where the function was written, moving outwards: first inside itself, then in `makeCounter`, then in the file.",
        "It finds `count` in `makeCounter`. This is decided by where the code is written, not by who calls it.",
      ],
      callout: { kind: "key", text: "Scope follows the text of the program: a function sees the variables of every function it is written inside." },
      code: { code: COUNTER, line: [3, 4, 5, 6], variables: [], stack: ["(file)"], output: [] },
    },
    {
      short: "Call it",
      kind: "technique",
      title: "Calling makeCounter",
      body: [
        "Line 9 calls `makeCounter`. A new frame goes on the call stack, and inside it a fresh variable `count` is created and set to 0.",
        "Then line 3 creates the inner function. It is not run yet, only made.",
      ],
      changes: [{ sign: "+", text: "makeCounter on the call stack" }, { sign: "+", text: "count = 0" }],
      code: { code: COUNTER, line: [2, 3], variables: [{ name: "count", value: "0", changed: true, scope: "makeCounter" }], stack: ["(file)", "makeCounter()"], output: [] },
    },
    {
      short: "It returns",
      kind: "technique",
      title: "makeCounter finishes, count stays",
      body: [
        "`makeCounter` returns the inner function and leaves the call stack. But the function it returned still refers to `count`, so `count` cannot be thrown away. It stays in memory, reachable only through that function.",
        "A function together with the outer variables it holds on to is called a closure.",
      ],
      callout: { kind: "key", text: "Closure: a function plus the variables from outside it that it still uses. They live as long as the function does." },
      changes: [{ sign: "-", text: "makeCounter left the call stack" }, { sign: "~", text: "count kept alive by next" }],
      code: {
        code: COUNTER,
        line: 9,
        variables: [{ name: "next", value: "→ #1", changed: true }, { name: "count", value: "0", scope: "kept by #1" }],
        objects: [{ id: "#1", value: "function, remembers count", changed: true }],
        stack: ["(file)"],
        output: [],
      },
    },
    {
      short: "Use it",
      kind: "technique",
      title: "Each call uses the same count",
      body: [
        "Line 10 calls `next()`. It adds 1 to the `count` it remembers and returns 1. Line 11 calls it again: the same `count`, now 2.",
        "Nothing outside can read or change `count` directly. The only way in is through `next`. That makes closures a way to keep data private.",
      ],
      changes: [{ sign: "~", text: "count: 0 → 1 → 2" }, { sign: "~", text: "Printed: 1, 2" }],
      code: {
        code: COUNTER,
        line: [10, 11],
        variables: [{ name: "next", value: "→ #1" }, { name: "count", value: "2", changed: true, scope: "kept by #1" }],
        objects: [{ id: "#1", value: "function, remembers count" }],
        stack: ["(file)"],
        output: ["1", "2"],
      },
    },
    {
      short: "Two counters",
      kind: "technique",
      title: "Every call makes its own",
      body: [
        "Call `makeCounter` twice and you get two functions, each with a `count` of its own, because each call created a new variable.",
        "Using `a` three times does not move `b`. So line 5 prints 3 and 1.",
      ],
      callout: { kind: "know", text: "This is how React hooks, event handlers and module-private state all work underneath." },
      code: {
        code: TWO,
        line: 5,
        variables: [{ name: "a", value: "→ #1" }, { name: "b", value: "→ #2" }, { name: "count", value: "3", changed: true, scope: "kept by #1" }, { name: "count", value: "1", changed: true, scope: "kept by #2" }],
        objects: [{ id: "#1", value: "function, remembers its count" }, { id: "#2", value: "function, remembers its count" }],
        stack: ["(file)"],
        output: ["3 1"],
      },
    },
    {
      short: "The loop bug",
      kind: "problem",
      title: "The classic loop bug",
      body: [
        "This loop sets three timers. Each timer's function prints `i`. Many people expect 0, 1, 2.",
        "But `var` makes one `i` for the whole loop, and all three functions remember that same `i`. By the time the timers run, the loop has finished and `i` is 3. It prints 3, 3, 3.",
      ],
      callout: { kind: "watch", text: "A closure remembers the variable, not the value it had at the time. If the variable changes later, the function sees the new value." },
      code: { code: LOOP_VAR, line: 2, variables: [{ name: "i", value: "3", scope: "one for the whole loop" }], stack: [], output: ["3", "3", "3"] },
    },
    {
      short: "The fix",
      kind: "solution",
      title: "let makes a new variable each time round",
      body: [
        "Change `var` to `let`. A `let` in a `for` loop creates a fresh `i` for every turn of the loop, so each function remembers its own.",
        "Now it prints 0, 1, 2. This is one of the main reasons modern code uses `let` and `const` and never `var`.",
      ],
      changes: [{ sign: "~", text: "var → let" }, { sign: "~", text: "Printed: 0, 1, 2" }],
      code: {
        code: LOOP_LET,
        line: 1,
        variables: [{ name: "i", value: "0", scope: "first turn" }, { name: "i", value: "1", scope: "second turn" }, { name: "i", value: "2", scope: "third turn" }],
        stack: [],
        output: ["0", "1", "2"],
      },
    },
    {
      short: "Try it",
      kind: "try",
      title: "Your turn: a function that remembers",
      body: [
        "Write `makeAdder`. `makeAdder(5)` should give back a function that adds 5 to whatever it is given.",
        "The number you pass in has to be remembered by the function you return. That is a closure, written by you.",
      ],
      exercise: {
        task: ["Finish makeAdder(n) so that it returns a function. That function takes a number and returns it plus n."],
        starter: `function makeAdder(n) {
  // return a function here
}

const addFive = makeAdder(5);
console.log(addFive(2));`,
        tests: [
          { name: "makeAdder(5)(2) is 7", expr: "makeAdder(5)(2)", expected: 7 },
          { name: "makeAdder(10)(1) is 11", expr: "makeAdder(10)(1)", expected: 11 },
          { name: "Two adders do not affect each other", expr: "(() => { const a = makeAdder(1); const b = makeAdder(100); return [a(1), b(1), a(1)]; })()", expected: [2, 101, 2] },
        ],
        solution: `function makeAdder(n) {
  return function (x) {
    return x + n;
  };
}`,
      },
      code: { code: COUNTER },
    },
    {
      short: "Recap",
      kind: "recap",
      title: "Recap",
      body: [
        "A function sees the variables around where it was written, and keeps the ones it uses alive after the outer function returns. That pair is a closure.",
        "Each call of the outer function makes new variables. A closure remembers the variable itself, so use `let` in loops to give each turn its own.",
      ],
      code: { code: COUNTER, variables: [{ name: "next", value: "→ #1" }, { name: "count", value: "2", scope: "kept by #1" }], objects: [{ id: "#1", value: "function, remembers count" }], stack: [], output: ["1", "2"] },
    },
  ],
  quiz: [
    {
      question: "What is a closure?",
      options: ["A function that has finished running", "A function together with the outside variables it still uses", "A way to close a file", "A loop that ends early"],
      answer: 1,
      why: "The function keeps a live link to variables from the scope it was written in, so they outlast the call that created them.",
    },
    {
      question: "const a = makeCounter(); const b = makeCounter(); a(); a(); What does b() return?",
      options: ["3", "2", "1", "0"],
      answer: 2,
      why: "Each call to makeCounter creates its own count. Using a does not change b's, so b's first call returns 1.",
    },
    {
      question: "Why does the var loop with setTimeout print 3, 3, 3?",
      options: ["Timers run in reverse", "All three functions share one i, which is 3 when they finally run", "setTimeout copies the wrong value", "var cannot be used in loops"],
      answer: 1,
      why: "var gives the loop a single i. The functions remember that variable, not its value at the time, and the loop has ended at 3 before any timer runs.",
    },
  ],
};
