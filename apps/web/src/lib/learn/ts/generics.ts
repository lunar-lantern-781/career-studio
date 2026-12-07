import type { StepLesson } from "../course";

const WITH_ANY = `function first(items: any[]) {
  return items[0];
}
const n = first([1, 2, 3]);
n.toUpperCase();`;

const COPIES = `function firstNumber(items: number[]): number {
  return items[0];
}
function firstString(items: string[]): string {
  return items[0];
}`;

const GENERIC = `function first<T>(items: T[]): T {
  return items[0];
}
const n = first([1, 2, 3]);
const s = first(["a", "b"]);
n.toUpperCase();`;

const USED = `function first<T>(items: T[]): T {
  return items[0];
}
const n = first([1, 2, 3]);
const s = first(["a", "b"]);
console.log(n + 1, s.toUpperCase());`;

const BUILT_IN = `const scores = new Map<string, number>();
scores.set("ada", 10);
scores.set("bob", "ten");`;

const NO_LENGTH = `function longest<T>(a: T, b: T): T {
  return a.length >= b.length ? a : b;
}`;

const CONSTRAINED = `type HasLength = { length: number };

function longest<T extends HasLength>(a: T, b: T): T {
  return a.length >= b.length ? a : b;
}
console.log(longest("ab", "abc"));
longest(1, 2);`;

export const generics: StepLesson = {
  slug: "ts-generics",
  module: "ts-generics",
  title: "Generics",
  summary: "How to write one function that works for any type and still knows exactly which type it was given.",
  minutes: 10,
  level: "Intermediate",
  learn: [
    { text: "Why any loses the information you need", atStep: 1 },
    { text: "What <T> means, and how it is filled in for each call", atStep: 4 },
    { text: "The generics you already use: Array, Map, Promise", atStep: 5 },
    { text: "Limiting what T may be with extends", atStep: 7 },
  ],
  steps: [
    {
      short: "Lost type",
      kind: "problem",
      title: "first works for any array. What is n?",
      body: [
        "`first` returns the first item of an array. To accept any kind of array, it uses `any[]`.",
        "Line 4 takes the first of three numbers. Line 5 then treats it as a string. Does the compiler notice?",
      ],
      predict: {
        question: "Does the compiler report line 5?",
        options: ["Yes: n is a number", "No: n is any, so anything is allowed", "Yes: first returns nothing"],
        answer: 1,
        why: "any[] gives back any. The compiler has forgotten the array held numbers, so it lets the mistake through, and the program crashes when it runs.",
      },
      code: { code: WITH_ANY },
    },
    {
      short: "Copies",
      kind: "problem",
      title: "Writing it once per type does not scale",
      body: [
        "To keep the type we could write `firstNumber`, `firstString`, and another for every type we ever use. The bodies are identical.",
        "What we want to say is: whatever type the array holds, that is the type that comes back.",
      ],
      code: { code: COPIES, types: [{ name: "firstNumber", type: "(items: number[]) => number" }, { name: "firstString", type: "(items: string[]) => string" }], errors: [] },
    },
    {
      short: "A placeholder",
      kind: "solution",
      title: "<T> is a placeholder for a type",
      body: [
        "`first<T>` introduces a type parameter. Read `T` as: some type, to be decided by the caller. An array of `T` goes in, a `T` comes out.",
        "Now the compiler remembers. `n` is a number, so line 6 is an error, which is what we wanted all along.",
      ],
      callout: { kind: "key", text: "A generic function is written once and keeps the link between what goes in and what comes out." },
      changes: [{ sign: "~", text: "any[] → T[], returns T" }, { sign: "~", text: "The mistake is caught" }],
      code: {
        code: GENERIC,
        line: [1, 6],
        types: [{ name: "n", type: "number", changed: true }, { name: "s", type: "string", changed: true }],
        errors: [{ line: 6, message: "Property 'toUpperCase' does not exist on type 'number'." }],
      },
    },
    {
      short: "Filled in",
      kind: "technique",
      title: "T is filled in for each call",
      body: [
        "You did not write `first<number>(...)`. The compiler looked at the argument, saw an array of numbers, and set `T` to `number` for that call. For the next call `T` is `string`.",
        "So `n + 1` and `s.toUpperCase()` are both fine, each checked against its own type.",
      ],
      callout: { kind: "know", text: "You can write the type yourself, first<number>([1, 2]), but it is rarely needed." },
      code: {
        code: USED,
        line: [4, 5],
        types: [{ name: "T (line 4)", type: "number", changed: true }, { name: "T (line 5)", type: "string", changed: true }, { name: "n", type: "number" }, { name: "s", type: "string" }],
        errors: [],
        output: ["2 A"],
      },
    },
    {
      short: "Already yours",
      kind: "technique",
      title: "You already use generics",
      body: [
        "`number[]` is short for `Array<number>`. `Map<string, number>` is a map from strings to numbers. `Promise<User>` is a promise that will give a `User`.",
        "The types between the angle brackets are what make line 3 an error: this map's values are numbers.",
      ],
      code: {
        code: BUILT_IN,
        line: 3,
        types: [{ name: "scores", type: "Map<string, number>", changed: true }],
        errors: [{ line: 3, message: "Argument of type 'string' is not assignable to parameter of type 'number'." }],
      },
    },
    {
      short: "Too open",
      kind: "problem",
      title: "T could be anything, so nothing is known about it",
      body: [
        "`longest` wants to compare lengths. But `T` could be a number or a boolean, which have no `length`.",
        "With a plain `T` the compiler allows only what every possible type can do, which is almost nothing.",
      ],
      code: { code: NO_LENGTH, line: 2, types: [{ name: "a", type: "T" }, { name: "b", type: "T" }], errors: [{ line: 2, message: "Property 'length' does not exist on type 'T'." }] },
    },
    {
      short: "Constrain it",
      kind: "solution",
      title: "extends says what T must have",
      body: [
        "`T extends HasLength` limits `T` to types that have a numeric `length`. Inside the function `a.length` is now allowed.",
        "Strings and arrays qualify, so line 6 compiles and still returns the right type. A number does not, so line 7 is refused.",
      ],
      callout: { kind: "key", text: "A constraint is the least you need to know about T. Ask for no more than the function actually uses." },
      changes: [{ sign: "+", text: "T extends HasLength" }],
      code: {
        code: CONSTRAINED,
        line: [3, 7],
        types: [{ name: "T (line 6)", type: "string", changed: true }],
        errors: [{ line: 7, message: "Argument of type 'number' is not assignable to parameter of type 'HasLength'." }],
      },
    },
    {
      short: "Try it",
      kind: "try",
      title: "Your turn: keep the type",
      body: [
        "`last` returns the last item of an array, or `undefined` when the array is empty. Written with `any`, it forgets what the array held.",
        "Make it generic. The marked line must then be an error, because a number (or nothing) is not a string.",
      ],
      exercise: {
        language: "ts",
        task: ["Rewrite last with a type parameter so that it returns the array's own item type, or undefined. The line under @ts-expect-error must become a real error."],
        starter: `function last(items: any[]): any {
  return items[items.length - 1];
}

const n = last([1, 2, 3]);
console.log(n);

// n is a number or undefined, so this must be rejected.
// @ts-expect-error
const wrong: string = n;`,
        tests: [
          { name: "last([1, 2, 3]) is 3", expr: "last([1, 2, 3])", expected: 3 },
          { name: 'last(["a", "b"]) is "b"', expr: 'last(["a", "b"])', expected: "b" },
          { name: "last([]) is undefined", expr: "last([]) === undefined", expected: true },
        ],
        solution: `function last<T>(items: T[]): T | undefined {
  return items[items.length - 1];
}

const n = last([1, 2, 3]);
console.log(n);

// n is a number or undefined, so this must be rejected.
// @ts-expect-error
const wrong: string = n;`,
      },
      code: { code: GENERIC },
    },
    {
      short: "Recap",
      kind: "recap",
      title: "Recap",
      body: [
        "`any` throws the type away. A type parameter, `<T>`, keeps it: one function, written once, that returns exactly the type it was given. The compiler fills `T` in for each call.",
        "Use `extends` to say what `T` must have when the function needs something from it.",
      ],
      code: { code: USED, types: [{ name: "n", type: "number" }, { name: "s", type: "string" }], errors: [], output: ["2 A"] },
    },
  ],
  quiz: [
    {
      question: "function first<T>(items: T[]): T. What is the type of first([true, false])?",
      options: ["any", "boolean", "T", "boolean[]"],
      answer: 1,
      why: "The compiler sees an array of booleans, sets T to boolean for this call, and the return type T is therefore boolean.",
    },
    {
      question: "Why is a generic better than any for a function like first?",
      options: ["It runs faster", "It needs less code", "It keeps the link between the argument's type and the result's, so mistakes are still caught", "It works with more types"],
      answer: 2,
      why: "Both accept any array. Only the generic remembers what the array held, so the compiler can check what you do with the result.",
    },
    {
      question: "What does <T extends { id: number }> mean?",
      options: ["T must be exactly { id: number }", "T is optional", "T is a number", "T can be any type that has at least a numeric id"],
      answer: 3,
      why: "A constraint is a minimum. Any type with a numeric id qualifies, whatever else it has, and inside the function id is safe to use.",
    },
  ],
};
