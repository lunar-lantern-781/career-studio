import type { StepLesson } from "../course";
import { pictures } from "./helper";

const run = pictures("recursion");
const deep = pictures("recursion", { target: "6" });

export const recursion: StepLesson = {
  slug: "dsa-recursion",
  module: "dsa-stacks",
  title: "Recursion and the call stack",
  summary: "A function that calls itself is not magic. Watch the frames pile up on the call stack on the way down, and the answers come back on the way up.",
  minutes: 12,
  level: "Beginner",
  learn: [
    { text: "Every call gets its own frame, with its own variables", atStep: 2 },
    { text: "What a base case is, and why recursion needs one", atStep: 4 },
    { text: "How the answers come back up as frames are removed", atStep: 5 },
    { text: "What a stack overflow is", atStep: 7 },
  ],
  steps: [
    {
      short: "The problem",
      kind: "problem",
      title: "A function that calls itself",
      body: [
        "The factorial of 4 is 4 × 3 × 2 × 1. Look at it another way: it is 4 times the factorial of 3. And that is 3 times the factorial of 2.",
        "So the function can be written in terms of itself. That looks like it should go round for ever. It does not, and the call stack is why.",
      ],
      predict: {
        question: "What does factorial(4) return?",
        options: ["10", "24", "4", "It never finishes"],
        answer: 1,
        why: "4 × 3 × 2 × 1 is 24. It finishes because each call asks for a smaller number, until it reaches 1.",
      },
      code: run.whole,
    },
    {
      short: "A frame",
      kind: "technique",
      title: "Every call gets its own frame",
      body: [
        "When a function is called, the language puts a frame on the call stack: a box holding that call's variables and the line it has reached.",
        "`factorial(4)` is called, so one frame goes on, with `n` = 4. This is the same stack as in the stacks lesson: push on a call, pop on a return.",
      ],
      callout: { kind: "key", text: "One frame for each call, not one for each function. The same function called four times has four frames, each with its own n." },
      changes: [{ sign: "+", text: "A frame for factorial(4)" }],
      code: run.at("call"),
    },
    {
      short: "It waits",
      kind: "technique",
      title: "A frame waits for the call it made",
      body: [
        "4 is more than 1, so line 3 calls `factorial(3)`. A second frame goes on top, with its own `n` = 3.",
        "The first frame is not finished. It is paused on line 3, still holding `n` = 4, waiting to be handed an answer it can multiply by.",
      ],
      changes: [{ sign: "~", text: "factorial(4) is waiting" }, { sign: "+", text: "A frame for factorial(3)" }],
      code: run.at("call", 1),
    },
    {
      short: "Base case",
      kind: "technique",
      title: "Down, until a call can answer by itself",
      body: [
        "The same thing happens for 3 and for 2. Four frames are stacked, three of them waiting.",
        "`factorial(1)` is different. Line 2 sees that `n` is 1 and returns 1 at once, without calling anything. This is the base case: the call that needs no further help.",
      ],
      callout: { kind: "key", text: "Every recursive function needs two things: a base case that answers directly, and a step that moves towards it." },
      code: run.at("base"),
    },
    {
      short: "Back up",
      kind: "technique",
      title: "The answers come back up",
      body: [
        "`factorial(1)` returns 1 and its frame is removed. The frame underneath wakes up exactly where it stopped, on line 3, and now `rest` is 1.",
        "It still remembers its own `n`, which is 2. So it returns 2 × 1 = 2, and it too is about to be removed.",
      ],
      changes: [{ sign: "-", text: "The frame for factorial(1)" }, { sign: "~", text: "factorial(2) has its answer: 2" }],
      code: run.at("back"),
    },
    {
      short: "Unwinding",
      kind: "solution",
      title: "Each frame finishes and hands its answer down",
      body: [
        "2 is handed to `factorial(3)`, which returns 3 × 2 = 6. 6 is handed to `factorial(4)`, which returns 4 × 6 = 24.",
        "The multiplying happens on the way back up, not on the way down. On the way down the function only collects work to do.",
      ],
      code: run.at("back", 2),
    },
    {
      short: "Overflow",
      kind: "technique",
      title: "Forget the base case: stack overflow",
      body: [
        "Here is `factorial(6)` at its deepest: six frames. Each one takes a little memory until it returns.",
        "Now imagine line 2 was missing. The calls would never stop, frames would pile up until the stack's memory ran out, and the program would crash. That crash is a stack overflow.",
      ],
      callout: { kind: "watch", text: "A base case that is never reached is just as bad. `factorial(-1)` with the test `n === 1` in place of `n <= 1` goes down for ever." },
      code: deep.at("base"),
    },
    {
      short: "When to use",
      kind: "technique",
      title: "When recursion is the right tool",
      body: [
        "Use it when the data is shaped like itself: a folder holds folders, a tree's branch is a tree, a comment has replies. The tree lesson's `insert` is recursive for exactly that reason.",
        "For a plain run from 1 to n, a loop does the same job without stacking frames. Factorial is taught with recursion because it is the smallest example, not because it is the best use.",
      ],
      callout: { kind: "know", text: "Anything written with recursion can be written with a loop and a stack of your own. The language's call stack is simply doing the bookkeeping for you." },
      code: run.last,
    },
    {
      short: "Watch it",
      kind: "try",
      title: "Watch the stack grow, then unwind",
      body: [
        "Play it and watch the frames pile up, then come off one at a time with an answer each.",
        "Try 1, where the base case answers at once, and 6. Before each step on the way back, work out what the frame on top will return.",
      ],
      simulation: "algo_recursion",
      code: run.whole,
    },
    {
      short: "Your turn",
      kind: "try",
      title: "Your turn: how big is this folder?",
      body: [
        "Write `totalSize`. A folder has a list of file sizes and a list of folders inside it, which have the same shape. Return the size of everything in it, however deep.",
        "Add up this folder's own files. Then, for each folder inside, ask the same function for its total. A folder with no folders inside is the base case, and it needs no special code.",
      ],
      exercise: {
        task: ["Finish totalSize(folder): the sum of every file size in the folder and in all the folders inside it. A folder is { files: [sizes], folders: [folders] }."],
        starter: `function totalSize(folder) {
  let total = 0;
  // add this folder's files, then each inner folder's total
  return total;
}

// Makes a folder, for trying things out.
const dir = (files, ...folders) => ({ files, folders });`,
        tests: [
          { name: "Files only: 10 + 20 is 30", expr: "totalSize(dir([10, 20]))", expected: 30 },
          { name: "One folder inside: 5 + 7 is 12", expr: "totalSize(dir([5], dir([7])))", expected: 12 },
          { name: "Three levels deep: 1 + 2 + 3 is 6", expr: "totalSize(dir([1], dir([2], dir([3]))))", expected: 6 },
          { name: "Two folders side by side, each with one inside: 15", expr: "totalSize(dir([1], dir([2], dir([3])), dir([4], dir([5]))))", expected: 15 },
          { name: "An empty folder is 0", expr: "totalSize(dir([]))", expected: 0 },
          { name: "Empty folders inside add nothing", expr: "totalSize(dir([8], dir([]), dir([], dir([]))))", expected: 8 },
        ],
        solution: `function totalSize(folder) {
  let total = 0;
  for (const size of folder.files) total += size;
  for (const inner of folder.folders) total += totalSize(inner); // the same question, one level down
  return total;
}

// Makes a folder, for trying things out.
const dir = (files, ...folders) => ({ files, folders });`,
      },
      code: run.whole,
    },
    {
      short: "Recap",
      kind: "recap",
      title: "Down with questions, up with answers",
      body: [
        "Each call gets its own frame on the call stack. A frame that calls again waits there until the answer comes back. The base case answers without calling, and then the stack unwinds, one frame and one answer at a time.",
        "Without a reachable base case the stack grows until it overflows. Reach for recursion when the data is shaped like itself.",
      ],
      code: run.last,
    },
  ],
  quiz: [
    {
      question: "factorial(4) is running and has reached the base case. How many frames are on the call stack?",
      options: ["One", "Two", "Three", "Four"],
      answer: 3,
      why: "One each for factorial(4), factorial(3), factorial(2) and factorial(1). Three are waiting and one is about to return.",
    },
    {
      question: "What is a base case?",
      options: ["A call that answers without calling again", "The first call that is made", "The biggest input allowed", "The frame at the bottom of the stack"],
      answer: 0,
      why: "It is where the calls stop going down. Without one that can be reached, the recursion never ends.",
    },
    {
      question: "A recursive function has no base case. What happens when it runs?",
      options: ["It returns 0", "It returns undefined", "The stack grows until it overflows", "The compiler refuses it"],
      answer: 2,
      why: "Every call makes another and none returns, so frames pile up until the stack's memory runs out.",
    },
  ],
};
