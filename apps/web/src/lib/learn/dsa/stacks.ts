import type { StepLesson } from "../course";
import { pictures } from "./helper";

const good = pictures("brackets");
const wrong = pictures("brackets", { list: "([)]" });
const open = pictures("brackets", { list: "(()" });

export const stacks: StepLesson = {
  slug: "dsa-stacks",
  module: "dsa-stacks",
  title: "Stacks: last in, first out",
  summary: "A stack only lets you add to the top and take from the top. Watch one check whether every bracket in a piece of code is closed properly.",
  minutes: 11,
  level: "Beginner",
  learn: [
    { text: "What a stack is: push, pop, and last in, first out", atStep: 2 },
    { text: "Why matching brackets is a job for a stack", atStep: 4 },
    { text: "The two ways the check can fail", atStep: 7 },
    { text: "Where stacks turn up in real software", atStep: 8 },
  ],
  steps: [
    {
      short: "The problem",
      kind: "problem",
      title: "Is every bracket closed properly?",
      body: [
        "Your editor underlines a missing bracket the moment you type. How does it know? Counting is not enough: `( ]` has one opener and one closer and is still wrong.",
        "The rule is about order. A closing bracket must match the opening bracket that was opened most recently and is still open.",
      ],
      predict: {
        question: "Which of these is balanced?",
        options: ["( [ ) ]", "{ [ ( ) ] }", "( ( )", ") ("],
        answer: 1,
        why: "Each bracket there is closed by its own kind, innermost first. The others close the wrong kind, leave one open, or close before opening.",
      },
      code: good.at("init"),
    },
    {
      short: "Push",
      kind: "technique",
      title: "A stack: you only touch the top",
      body: [
        "Think of a stack of plates. You put a plate on top, and you take a plate from the top. You never pull one out of the middle.",
        "Adding is called push. The first character is `{`, an opener, so it is pushed. It now waits on the stack for its partner.",
      ],
      callout: { kind: "key", text: "Last in, first out: whatever was pushed most recently is the first to come off." },
      changes: [{ sign: "+", text: "{ pushed on the stack" }],
      code: good.at("push"),
    },
    {
      short: "Three deep",
      kind: "technique",
      title: "Each opener waits on top of the last",
      body: [
        "`[` and `(` are openers too, so each is pushed in turn. The stack is three deep.",
        "Look at the top: `(`. It was opened last, so it must be closed first. The stack has kept the order for us without any extra work.",
      ],
      changes: [{ sign: "+", text: "[ pushed" }, { sign: "+", text: "( pushed: it is now the top" }],
      code: good.at("push", 2),
    },
    {
      short: "Pop",
      kind: "technique",
      title: "A closer must match the top",
      body: [
        "Now `)` arrives, a closer. Taking from the top is called pop. The program pops the stack and gets `(`.",
        "`(` is the partner of `)`, so this pair is done. Underneath, `[` is the top again: exactly the bracket that must be closed next.",
      ],
      changes: [{ sign: "-", text: "( popped from the stack" }, { sign: "~", text: "The pair ( ) is finished" }],
      code: good.at("pop"),
    },
    {
      short: "Balanced",
      kind: "solution",
      title: "Empty at the end means balanced",
      body: [
        "`]` pops `[`, and `}` pops `{`. Every closer found its own partner on top.",
        "The text has ended and the stack is empty, so nothing was left open. The function returns true.",
      ],
      code: good.at("end"),
    },
    {
      short: "Wrong kind",
      kind: "technique",
      title: "Failure one: the wrong partner",
      body: [
        "Try `([)]`. Two openers are pushed. Then `)` arrives and pops the top, which is `[`.",
        "`[` is not the partner of `)`. The brackets cross over each other, so the function returns false at once without reading the rest.",
      ],
      callout: { kind: "watch", text: "A closer can also arrive when the stack is empty, as in `)(`. Popping an empty stack gives nothing, which matches no bracket, so that fails too." },
      code: wrong.at("wrong"),
    },
    {
      short: "Left open",
      kind: "technique",
      title: "Failure two: something left open",
      body: [
        "Try `(()`. Every closer that arrives matches. But when the text ends, one `(` is still waiting on the stack.",
        "That is why the last line checks that the stack is empty, and does not simply return true.",
      ],
      code: open.at("end"),
    },
    {
      short: "In real life",
      kind: "technique",
      title: "Where you meet stacks",
      body: [
        "Undo in an editor is a stack: the last thing you did is the first undone. So is the Back button in a browser.",
        "Every running program has a call stack: calling a function pushes it, returning pops it. A \"stack overflow\" is that stack growing too deep.",
      ],
      callout: { kind: "know", text: "Push and pop each take the same small time however big the stack is: O(1). Checking n characters is O(n)." },
      code: good.at("end"),
    },
    {
      short: "Watch it",
      kind: "try",
      title: "Watch the stack grow and shrink",
      body: [
        "Play it, then type your own text. Other characters are skipped, so you can paste a line of real code such as `f(a[0])`.",
        "Find an input for each kind of failure: a wrong partner, a closer with nothing open, and an opener never closed.",
      ],
      simulation: "algo_brackets",
      code: good.whole,
    },
    {
      short: "Your turn",
      kind: "try",
      title: "Your turn: build undo",
      body: [
        "Write `finalText`. It is given key presses in order. Each is a single character to type, or the word `UNDO`, which removes the last character still there.",
        "Keep the characters on a stack: push when one is typed, pop on `UNDO`. An `UNDO` with nothing to undo does nothing.",
      ],
      exercise: {
        task: ['Finish finalText(keys): the text left after all the key presses. "UNDO" removes the most recent character that is still there, and does nothing when there is none.'],
        starter: `function finalText(keys) {
  const stack = [];
  // push each character; pop on "UNDO"
  return stack.join("");
}`,
        tests: [
          { name: 'a, b, UNDO, c gives "ac"', expr: 'finalText(["a", "b", "UNDO", "c"])', expected: "ac" },
          { name: 'Two undos in a row: a, b, c, UNDO, UNDO gives "a"', expr: 'finalText(["a", "b", "c", "UNDO", "UNDO"])', expected: "a" },
          { name: "UNDO with nothing typed does nothing", expr: 'finalText(["UNDO", "x"])', expected: "x" },
          { name: "More undos than characters leaves nothing", expr: 'finalText(["a", "UNDO", "UNDO", "UNDO"])', expected: "" },
          { name: "No keys gives empty text", expr: "finalText([])", expected: "" },
        ],
        solution: `function finalText(keys) {
  const stack = [];
  for (const key of keys) {
    if (key === "UNDO") stack.pop(); // on an empty stack this does nothing
    else stack.push(key);
  }
  return stack.join("");
}`,
      },
      code: good.whole,
    },
    {
      short: "Recap",
      kind: "recap",
      title: "A stack remembers what is still open",
      body: [
        "A stack lets you push onto the top and pop from the top: last in, first out. That is exactly the order brackets, undo and function calls need.",
        "To check brackets: push every opener, and for every closer pop and compare. It fails on a wrong partner or an empty stack, and at the end the stack must be empty.",
      ],
      code: good.at("end"),
    },
  ],
  quiz: [
    {
      question: "You push A, then B, then C onto a stack. Which comes off first?",
      options: ["A", "B", "C", "Whichever you ask for"],
      answer: 2,
      why: "Last in, first out: C was pushed most recently, so it is on top.",
    },
    {
      question: "Every closing bracket matched, and the text has ended. Why check that the stack is empty?",
      options: ["An opener may never have been closed", "To free the memory", "A closer may have been skipped", "It is not needed"],
      answer: 0,
      why: "In `(()` every closer matches, yet one opener is still waiting. Only an empty stack shows that nothing was left open.",
    },
    {
      question: "Which of these works like a stack?",
      options: ["A queue at a shop", "A list sorted by name", "A printer's job list", "Undo in a text editor"],
      answer: 3,
      why: "Undo takes back the most recent action first. A shop queue and a printer serve the first to arrive first.",
    },
  ],
};
