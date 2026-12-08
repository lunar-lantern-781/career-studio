import type { StepLesson } from "../course";

const BROKEN = `function describe(id: string | number) {
  return id.toUpperCase();
}`;

const NARROWED = `function describe(id: string | number) {
  if (typeof id === "string") {
    return id.toUpperCase();
  }
  return id.toFixed(2);
}
console.log(describe("ab"), describe(7));`;

const LITERALS = `type Status = "open" | "closed";

let status: Status = "open";
status = "opne";`;

const SHAPES = `type Shape =
  | { kind: "circle"; radius: number }
  | { kind: "square"; side: number };

function area(shape: Shape): number {
  if (shape.kind === "circle") {
    return 3 * shape.radius * shape.radius;
  }
  return shape.side * shape.side;
}
console.log(area({ kind: "square", side: 4 }));`;

const MAYBE = `function firstWord(text: string | undefined) {
  return text.split(" ")[0];
}`;

const CHECKED = `function firstWord(text: string | undefined) {
  if (text === undefined) return "";
  return text.split(" ")[0];
}
console.log(firstWord("hello there"));`;

export const unionsAndNarrowing: StepLesson = {
  slug: "ts-unions-and-narrowing",
  module: "ts-unions",
  title: "Unions and narrowing",
  summary: "Values that can be one of several types, and how a simple check tells TypeScript which one you have.",
  minutes: 10,
  level: "Beginner",
  learn: [
    { text: "What a union type allows, and what it does not", atStep: 2 },
    { text: "Narrowing: how an if tells the compiler more", atStep: 3 },
    { text: "Unions of exact values, and of shapes with a kind", atStep: 5 },
    { text: "Why a value that may be undefined must be checked first", atStep: 7 },
  ],
  steps: [
    {
      short: "Will it?",
      kind: "problem",
      title: "An id can be a string or a number",
      body: [
        "`string | number` is a union: `id` is allowed to be either. Line 2 calls `toUpperCase` on it.",
        "Decide whether the compiler accepts this before you go on.",
      ],
      predict: {
        question: "Does this compile?",
        options: ["Yes", "No: it might be a number, and a number has no toUpperCase", "No: a parameter cannot have two types"],
        answer: 1,
        why: "With a union you may only do what is safe for every member. toUpperCase is fine for a string and wrong for a number, so it is refused.",
      },
      code: { code: BROKEN },
    },
    {
      short: "Either one",
      kind: "technique",
      title: "A union allows only what is safe for all",
      body: [
        "The compiler does not know which one `id` is, so it allows only what works for both a string and a number. `toUpperCase` exists on one and not the other.",
        "The error is the compiler protecting you from the case you forgot.",
      ],
      callout: { kind: "key", text: "A | B means: one of these, and I do not yet know which. Only what both can do is allowed." },
      code: {
        code: BROKEN,
        line: 2,
        types: [{ name: "id", type: "string | number", changed: true }],
        errors: [{ line: 2, message: "Property 'toUpperCase' does not exist on type 'string | number'. Property 'toUpperCase' does not exist on type 'number'." }],
      },
    },
    {
      short: "Narrow it",
      kind: "solution",
      title: "Check, and the compiler follows you",
      body: [
        "Ask the question with an ordinary `if`: `typeof id === \"string\"`. Inside that block TypeScript knows `id` is a string, so `toUpperCase` is allowed.",
        "After the block, the string case has returned. Only a number is left, so `toFixed` is allowed there. This is called narrowing.",
      ],
      callout: { kind: "key", text: "Narrowing: the compiler reads your checks and makes the type more exact inside each branch." },
      changes: [{ sign: "+", text: "typeof check" }, { sign: "~", text: "Compiles, prints AB 7.00" }],
      code: {
        code: NARROWED,
        line: [2, 3, 5],
        types: [{ name: "id (line 3)", type: "string", changed: true }, { name: "id (line 5)", type: "number", changed: true }],
        errors: [],
        output: ["AB 7.00"],
      },
    },
    {
      short: "Exact values",
      kind: "technique",
      title: "A union of exact values",
      body: [
        "A type does not have to be as wide as `string`. `\"open\" | \"closed\"` allows exactly those two strings and no other.",
        "Line 4 has a typo. As a plain string it would be accepted and cause a bug later. As a `Status` it is an error now, with a suggestion.",
      ],
      callout: { kind: "know", text: "Use this for anything with a fixed set of values: a status, a role, a direction, a size." },
      code: {
        code: LITERALS,
        line: 4,
        types: [{ name: "Status", type: '"open" | "closed"', changed: true }],
        errors: [{ line: 4, message: "Type '\"opne\"' is not assignable to type 'Status'. Did you mean '\"open\"'?" }],
      },
    },
    {
      short: "Shapes",
      kind: "technique",
      title: "A union of shapes, told apart by kind",
      body: [
        "Each shape carries a `kind` with an exact value. Checking `shape.kind === \"circle\"` narrows `shape` to the circle, so `radius` is known to be there.",
        "After that block only the square is left, and `side` is allowed. This pattern models real data very well: one field says which case it is.",
      ],
      callout: { kind: "key", text: "Give every member of a union the same field with a different exact value. Checking it narrows the whole object." },
      code: {
        code: SHAPES,
        line: [6, 7, 9],
        types: [{ name: "shape (line 7)", type: '{ kind: "circle"; radius: number }', changed: true }, { name: "shape (line 9)", type: '{ kind: "square"; side: number }', changed: true }],
        errors: [],
        output: ["16"],
      },
    },
    {
      short: "Maybe nothing",
      kind: "problem",
      title: "A value that might not be there",
      body: [
        "`string | undefined` is a union too: there may be text, or there may be nothing. Line 2 uses it as if it were always text.",
        "In JavaScript this is the most common crash there is: cannot read properties of undefined. TypeScript refuses it up front.",
      ],
      callout: { kind: "watch", text: "This check needs the strict setting switched on. Every new project should have it on." },
      code: { code: MAYBE, line: 2, types: [{ name: "text", type: "string | undefined", changed: true }], errors: [{ line: 2, message: "'text' is possibly 'undefined'." }] },
    },
    {
      short: "Check first",
      kind: "solution",
      title: "Deal with nothing first",
      body: [
        "Handle the missing case and return. After that line the compiler knows `text` is a string, and the rest of the function is simple.",
        "Narrowing works the same for `undefined` and `null` as it did for `typeof`.",
      ],
      changes: [{ sign: "+", text: "A check for undefined" }, { sign: "~", text: "Compiles, prints hello" }],
      code: { code: CHECKED, line: [2, 3], types: [{ name: "text (line 3)", type: "string", changed: true }], errors: [], output: ["hello"] },
    },
    {
      short: "Try it",
      kind: "try",
      title: "Your turn: narrow a union",
      body: [
        "`label` takes a string or a number and must return a string: capitals for a string, two decimals for a number.",
        "As it stands the compiler refuses it. Add the check that tells it which case it is in.",
      ],
      exercise: {
        language: "ts",
        task: ["Make label return the text in capitals when it is given a string, and the number with two decimals (toFixed(2)) when it is given a number."],
        starter: `function label(value: string | number): string {
  return value.toUpperCase();
}

console.log(label("ab"), label(1.5));`,
        tests: [
          { name: 'label("ab") is "AB"', expr: 'label("ab")', expected: "AB" },
          { name: 'label(1.5) is "1.50"', expr: "label(1.5)", expected: "1.50" },
          { name: 'label(7) is "7.00"', expr: "label(7)", expected: "7.00" },
        ],
        solution: `function label(value: string | number): string {
  if (typeof value === "string") {
    return value.toUpperCase();
  }
  return value.toFixed(2);
}

console.log(label("ab"), label(1.5));`,
      },
      code: { code: NARROWED },
    },
    {
      short: "Recap",
      kind: "recap",
      title: "Recap",
      body: [
        "A union says a value is one of several things. You may do only what is safe for all of them, until a check narrows it: `typeof`, comparing a `kind`, or testing for `undefined`.",
        "Unions of exact values and of shapes with a `kind` describe real data precisely, and the compiler makes sure no case is forgotten.",
      ],
      code: { code: NARROWED, types: [{ name: "id (line 3)", type: "string" }, { name: "id (line 5)", type: "number" }], errors: [], output: ["AB 7.00"] },
    },
  ],
  quiz: [
    {
      question: "value has the type string | number. Which is allowed without any check?",
      options: ["value.toUpperCase()", "value.toFixed(2)", "value.toString()", "value.length"],
      answer: 2,
      why: "Only what exists on both members is allowed. Both strings and numbers have toString; the others belong to one of them only.",
    },
    {
      question: "What is narrowing?",
      options: ["The compiler making a type more exact inside a branch, because of a check you wrote", "Converting a number to a string", "Removing unused code", "Making a variable private"],
      answer: 0,
      why: "A check like typeof x === \"string\" tells the compiler what x is inside that block, so it allows what that type can do.",
    },
    {
      question: 'type Size = "small" | "large"; let s: Size = "medium"; What happens?',
      options: ["s becomes \"medium\"", "A compile error: \"medium\" is not one of the allowed values", "s becomes undefined", "It compiles but warns when run"],
      answer: 1,
      why: "A union of exact values accepts only those values. Anything else is rejected before the program runs.",
    },
  ],
};
