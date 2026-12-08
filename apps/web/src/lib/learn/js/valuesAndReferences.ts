import type { StepLesson } from "../course";

const SURPRISE = `const a = { name: "Ada" };
const b = a;
b.name = "Bob";
console.log(a.name);`;

const NUMBERS = `let x = 1;
let y = x;
y = 2;
console.log(x, y);`;

const SPREAD = `const a = { name: "Ada" };
const b = { ...a };
b.name = "Bob";
console.log(a.name, b.name);`;

const CONST = `const user = { name: "Ada" };
user.name = "Bob";    // allowed
user = { name: "Cy" }; // TypeError`;

export const valuesAndReferences: StepLesson = {
  slug: "js-values-and-references",
  module: "js-values",
  title: "Copies that are not copies",
  summary: "Why changing one variable sometimes changes another: what a variable holds for a number, and what it holds for an object.",
  minutes: 9,
  level: "Beginner",
  learn: [
    { text: "Numbers and strings are copied by value", atStep: 2 },
    { text: "A variable holds a reference to an object, not the object", atStep: 4 },
    { text: "How to make a real copy, and what a shallow copy misses", atStep: 6 },
    { text: "What const does and does not protect", atStep: 7 },
  ],
  steps: [
    {
      short: "A surprise",
      kind: "problem",
      title: "You changed b. What happened to a?",
      body: [
        "Four lines. We make an object `a`, make `b` from it, change `b`, and print `a`.",
        "Decide what you think it prints before going on. Most people new to JavaScript get this wrong once, and then never again.",
      ],
      predict: {
        question: "What does line 4 print?",
        options: ["Ada", "Bob", "undefined", "It throws an error"],
        answer: 1,
        why: "a and b are two names for one object, so changing it through b is seen through a. The next steps show how.",
      },
      code: { code: SURPRISE },
    },
    {
      short: "Numbers",
      kind: "technique",
      title: "First, numbers: a real copy",
      body: [
        "Start with something simpler. `y = x` copies the value 1 into `y`. They are now two separate boxes that happen to hold the same number.",
        "Changing `y` to 2 leaves `x` alone. Numbers, strings and booleans all behave this way: they are copied by value.",
      ],
      callout: { kind: "key", text: "A primitive (number, string, boolean) lives in the variable itself. Assigning it makes a copy." },
      changes: [{ sign: "~", text: "y: 1 → 2" }, { sign: "~", text: "x stays 1" }],
      code: { code: NUMBERS, line: 3, variables: [{ name: "x", value: "1" }, { name: "y", value: "2", changed: true }], output: [] },
    },
    {
      short: "Objects",
      kind: "technique",
      title: "An object lives somewhere else",
      body: [
        "Now line 1 of the surprise. The object `{ name: \"Ada\" }` is created in memory, on its own. Call it #1.",
        "The variable `a` does not contain the object. It contains a reference to it: a note saying where the object is.",
      ],
      callout: { kind: "key", text: "A variable never holds an object. It holds a reference: an arrow pointing at the object." },
      changes: [{ sign: "+", text: "Object #1 in memory" }, { sign: "+", text: "a points at #1" }],
      code: { code: SURPRISE, line: 1, variables: [{ name: "a", value: "→ #1", changed: true }], objects: [{ id: "#1", value: '{ name: "Ada" }', changed: true }], output: [] },
    },
    {
      short: "Copy the arrow",
      kind: "technique",
      title: "b = a copies the arrow, not the object",
      body: [
        "Line 2 does exactly what it did for numbers: it copies what is in `a` into `b`. But what is in `a` is the reference.",
        "So now there are two variables and still only one object. No second object was made.",
      ],
      callout: { kind: "watch", text: "Assigning an object to another variable, or passing it to a function, never copies the object." },
      changes: [{ sign: "+", text: "b points at #1 too" }],
      code: { code: SURPRISE, line: 2, variables: [{ name: "a", value: "→ #1" }, { name: "b", value: "→ #1", changed: true }], objects: [{ id: "#1", value: '{ name: "Ada" }' }], output: [] },
    },
    {
      short: "One object",
      kind: "technique",
      title: "One object, changed through b, seen through a",
      body: [
        "Line 3 follows `b`'s arrow to object #1 and changes its name. Line 4 follows `a`'s arrow to the same object and reads the name.",
        "It prints Bob. Nothing strange happened: there was only ever one object.",
      ],
      changes: [{ sign: "~", text: 'Object #1: name "Ada" → "Bob"' }, { sign: "~", text: "Printed: Bob" }],
      code: { code: SURPRISE, line: [3, 4], variables: [{ name: "a", value: "→ #1" }, { name: "b", value: "→ #1" }], objects: [{ id: "#1", value: '{ name: "Bob" }', changed: true }], output: ["Bob"] },
    },
    {
      short: "A real copy",
      kind: "solution",
      title: "Making a real copy",
      body: [
        "To get a second object, build one. `{ ...a }` makes a new object and copies `a`'s properties into it. Now `b` points at #2, and changing it leaves #1 alone.",
        "For arrays, `[...list]` does the same.",
      ],
      callout: { kind: "watch", text: "This copy is shallow: one level deep. An object inside the object is still shared. For a full copy use structuredClone(a)." },
      changes: [{ sign: "+", text: "Object #2, a copy" }, { sign: "~", text: "Printed: Ada Bob" }],
      code: {
        code: SPREAD,
        line: [2, 3],
        variables: [{ name: "a", value: "→ #1" }, { name: "b", value: "→ #2", changed: true }],
        objects: [{ id: "#1", value: '{ name: "Ada" }' }, { id: "#2", value: '{ name: "Bob" }', changed: true }],
        output: ["Ada Bob"],
      },
    },
    {
      short: "const",
      kind: "technique",
      title: "const does not freeze the object",
      body: [
        "`const` means the variable cannot be pointed at something else. It says nothing about the object at the other end of the arrow.",
        "So line 2 is fine: the object changes, the arrow does not. Line 3 tries to move the arrow, and that is the error.",
      ],
      callout: { kind: "know", text: "To stop an object being changed, use Object.freeze(user). It is shallow too." },
      code: { code: CONST, line: 3, variables: [{ name: "user", value: "→ #1" }], objects: [{ id: "#1", value: '{ name: "Bob" }' }], output: ["TypeError: Assignment to constant variable."] },
    },
    {
      short: "Try it",
      kind: "try",
      title: "Your turn: change without changing",
      body: [
        "Write `rename` so that it gives back a user with the new name and leaves the one it was given exactly as it was.",
        "This is the habit behind React state, Redux and most modern JavaScript: never change what you were handed, return a new one.",
      ],
      exercise: {
        task: ["Finish rename(user, name). It must return a new object with the new name and every other property kept, and must not change the user passed in."],
        starter: `function rename(user, name) {
  // This changes the object it was given. Fix it.
  user.name = name;
  return user;
}

const ada = { name: "Ada", age: 36 };
const bob = rename(ada, "Bob");
console.log(ada.name, bob.name);`,
        tests: [
          { name: "The new user has the new name", expr: 'rename({ name: "Ada", age: 36 }, "Bob").name', expected: "Bob" },
          { name: "Other properties are kept", expr: 'rename({ name: "Ada", age: 36 }, "Bob").age', expected: 36 },
          { name: "The original is not changed", expr: '(() => { const u = { name: "Ada" }; rename(u, "Bob"); return u.name; })()', expected: "Ada" },
          { name: "A new object is returned, not the same one", expr: '(() => { const u = { name: "Ada" }; return rename(u, "Bob") !== u; })()', expected: true },
        ],
        solution: `function rename(user, name) {
  return { ...user, name };
}`,
      },
      code: { code: SPREAD },
    },
    {
      short: "Recap",
      kind: "recap",
      title: "Recap",
      body: [
        "Numbers, strings and booleans are copied by value. Objects, arrays and functions are reached through references, and assigning one copies the reference, so two names can mean one object.",
        "Make a copy when you need one (`{ ...obj }`, `[...list]`), and remember `const` fixes the arrow, not the object.",
      ],
      code: { code: SURPRISE, variables: [{ name: "a", value: "→ #1" }, { name: "b", value: "→ #1" }], objects: [{ id: "#1", value: '{ name: "Bob" }' }], output: ["Bob"] },
    },
  ],
  quiz: [
    {
      question: "let a = 5; let b = a; b = 9; What is a?",
      options: ["9", "5", "undefined", "14"],
      answer: 1,
      why: "A number is copied by value. b got its own 5, and changing b does not touch a.",
    },
    {
      question: "const list = [1, 2]; const other = list; other.push(3); How many items does list have?",
      options: ["3", "2", "It throws, because list is const", "0"],
      answer: 0,
      why: "An array is an object. other and list point at the same array, so the push is seen through both. const only stops list being pointed elsewhere.",
    },
    {
      question: "Which line makes b a separate copy of the object a?",
      options: ["const b = a;", "let b = a;", "const b = { ...a };", "const b = a.valueOf();"],
      answer: 2,
      why: "The spread builds a new object with a's properties. The first two copy the reference, and valueOf returns the same object.",
    },
  ],
};
