import type { StepLesson } from "../course";

const PLAIN = `function shout(name) {
  return name.toUpperCase() + "!";
}
console.log(shout("ada"));
console.log(shout(42));`;

const TYPED = `function shout(name: string) {
  return name.toUpperCase() + "!";
}
console.log(shout("ada"));
console.log(shout(42));`;

const FIXED = `function shout(name: string) {
  return name.toUpperCase() + "!";
}
console.log(shout("ada"));`;

const INFERRED = `let count = 1;
let title = "Ada";
count = "two";`;

const TYPO = `const user = { name: "Ada", age: 36 };
console.log(user.nmae);`;

const SHAPE = `type User = { name: string; age: number };

function greet(user: User) {
  return "Hello, " + user.name;
}
greet({ name: "Ada" });`;

const ANY = `function shout(name: any) {
  return name.toUpperCase() + "!";
}
console.log(shout(42));`;

export const typesCatchMistakes: StepLesson = {
  slug: "ts-types-catch-mistakes",
  module: "ts-basics",
  title: "Types catch mistakes early",
  summary: "What a type is, how TypeScript finds a mistake before the code runs, and how much it works out without being told.",
  minutes: 10,
  level: "Beginner",
  learn: [
    { text: "The difference between an error when it runs and an error before it runs", atStep: 2 },
    { text: "How to say what type a parameter is", atStep: 2 },
    { text: "What inference is: types you did not have to write", atStep: 4 },
    { text: "Why any switches the checking off", atStep: 7 },
  ],
  steps: [
    {
      short: "A crash",
      kind: "problem",
      title: "This is JavaScript. What happens on line 5?",
      body: [
        "`shout` makes a name upper case. Line 4 calls it with a string. Line 5 calls it with a number, by mistake.",
        "JavaScript does not check anything before it runs the code. Decide what happens when line 5 is reached.",
      ],
      predict: {
        question: "What does line 5 do in plain JavaScript?",
        options: ["Prints 42!", "The program crashes when it reaches that line", "Prints undefined!", "Nothing: the line is skipped"],
        answer: 1,
        why: "A number has no toUpperCase, so calling it throws a TypeError. Nobody finds out until that line actually runs, perhaps for a user.",
      },
      code: { code: PLAIN },
    },
    {
      short: "Say the type",
      kind: "solution",
      title: "Say what name is, and the mistake shows at once",
      body: [
        "TypeScript is JavaScript plus types. Write `name: string` and you have said: this function takes a string.",
        "Now the compiler reads the whole program before it runs and finds line 5: a number where a string was promised. The mistake is reported while you type, not when a user hits it.",
      ],
      callout: { kind: "key", text: "A type is a promise about what a value is. The compiler checks every use against the promise, before anything runs." },
      changes: [{ sign: "+", text: "name: string" }, { sign: "~", text: "Line 5 is now an error before running" }],
      code: {
        code: TYPED,
        line: 5,
        types: [{ name: "name", type: "string", changed: true }],
        errors: [{ line: 5, message: "Argument of type 'number' is not assignable to parameter of type 'string'." }],
      },
    },
    {
      short: "It compiles",
      kind: "technique",
      title: "Fix the call, and it compiles",
      body: [
        "Remove the wrong call and the compiler has nothing to report. Only then does the program run, and it prints ADA!",
        "Notice what you did not write: the type of what `shout` returns. TypeScript read the function and worked out that it gives back a string.",
      ],
      changes: [{ sign: "-", text: "The wrong call" }, { sign: "~", text: "Compiles, prints ADA!" }],
      code: { code: FIXED, line: 4, types: [{ name: "name", type: "string" }, { name: "shout", type: "(name: string) => string", changed: true }], errors: [], output: ["ADA!"] },
    },
    {
      short: "Inference",
      kind: "technique",
      title: "Most types you never write",
      body: [
        "`let count = 1` has no type written, yet TypeScript knows `count` is a number, from the value you gave it. This is inference.",
        "So line 3 is an error: you cannot put a string in a variable that started as a number. You get the checking without the typing.",
      ],
      callout: { kind: "know", text: "Write types on function parameters. Let TypeScript infer variables and return values." },
      code: {
        code: INFERRED,
        line: 3,
        types: [{ name: "count", type: "number", changed: true }, { name: "title", type: "string", changed: true }],
        errors: [{ line: 3, message: "Type 'string' is not assignable to type 'number'." }],
      },
    },
    {
      short: "A typo",
      kind: "technique",
      title: "It knows the shape of objects too",
      body: [
        "From line 1 TypeScript knows `user` has a `name` and an `age`, and nothing else. Line 2 asks for `nmae`.",
        "In JavaScript that quietly gives `undefined` and a bug that shows up somewhere else. Here it is an error on the line with the typo, with a suggestion.",
      ],
      code: {
        code: TYPO,
        line: 2,
        types: [{ name: "user", type: "{ name: string; age: number }", changed: true }],
        errors: [{ line: 2, message: "Property 'nmae' does not exist on type '{ name: string; age: number; }'. Did you mean 'name'?" }],
      },
    },
    {
      short: "Name a shape",
      kind: "technique",
      title: "Give a shape a name",
      body: [
        "`type User = { ... }` gives a shape a name you can use anywhere. `greet` says it needs a `User`.",
        "Line 6 passes an object with no `age`. It is not a `User`, and the compiler says exactly what is missing.",
      ],
      callout: { kind: "key", text: "Types describe the data your functions expect. A caller who passes the wrong shape is told immediately." },
      changes: [{ sign: "+", text: "type User" }],
      code: {
        code: SHAPE,
        line: 6,
        types: [{ name: "User", type: "{ name: string; age: number }", changed: true }],
        errors: [{ line: 6, message: "Argument of type '{ name: string; }' is not assignable to parameter of type 'User'. Property 'age' is missing." }],
      },
    },
    {
      short: "The any trap",
      kind: "problem",
      title: "any switches the checking off",
      body: [
        "`any` means: do not check this. With `name: any` the compiler accepts everything, including the call with 42.",
        "It compiles without a word, and then crashes when it runs, exactly like the JavaScript we started with. Every `any` is a hole in the net.",
      ],
      callout: { kind: "watch", text: "Avoid any. If you truly do not know a type, use unknown, which makes you check before you use the value." },
      changes: [{ sign: "~", text: "name: string → name: any" }, { sign: "~", text: "No error until it runs" }],
      code: { code: ANY, line: 4, types: [{ name: "name", type: "any", changed: true }], errors: [], output: ["TypeError: name.toUpperCase is not a function"] },
    },
    {
      short: "Try it",
      kind: "try",
      title: "Your turn: make the compiler catch it",
      body: [
        "`total` has no types, so the last line, which passes a string by mistake, is not caught. Add types to the parameters.",
        "The comment `// @ts-expect-error` means: the next line must be an error. Until your types make it one, that comment is itself reported.",
      ],
      exercise: {
        language: "ts",
        task: ["Give total's parameters types so that it only accepts numbers. When the last line is rejected for the right reason, everything compiles."],
        starter: `function total(price, quantity) {
  return price * quantity;
}

console.log(total(5, 3));

// The next line is a mistake: "5" is a string.
// @ts-expect-error
total("5", 3);`,
        tests: [{ name: "total(5, 3) is 15", expr: "total(5, 3)", expected: 15 }],
        solution: `function total(price: number, quantity: number) {
  return price * quantity;
}

console.log(total(5, 3));

// The next line is a mistake: "5" is a string.
// @ts-expect-error
total("5", 3);`,
      },
      code: { code: TYPED },
    },
    {
      short: "Recap",
      kind: "recap",
      title: "Recap",
      body: [
        "A type is a promise about a value. TypeScript checks every use of it before the program runs, so a wrong argument, a typo or a missing property is an error while you type.",
        "Write types on parameters, let the rest be inferred, and keep `any` out: it turns the checking off.",
      ],
      code: { code: FIXED, types: [{ name: "name", type: "string" }, { name: "shout", type: "(name: string) => string" }], errors: [], output: ["ADA!"] },
    },
  ],
  quiz: [
    {
      question: "When does TypeScript report that a number was passed where a string is required?",
      options: ["When that line runs", "Before the program runs, when it is compiled", "Only in the browser's console", "Never; it converts the number"],
      answer: 1,
      why: "Type checking happens at compile time. That is the whole point: the mistake is found without running the code.",
    },
    {
      question: "let score = 10; What type does TypeScript give score?",
      options: ["number, inferred from the value", "any, because no type was written", "unknown", "It is an error to leave the type out"],
      answer: 0,
      why: "TypeScript infers the type from the value assigned. You rarely need to write types on variables.",
    },
    {
      question: "What does giving a parameter the type any do?",
      options: ["Makes it accept only objects", "Makes the function faster", "Turns off checking for that value, so mistakes come back as crashes when it runs", "Makes it optional"],
      answer: 2,
      why: "any tells the compiler to accept anything and check nothing. The errors it would have caught happen at run time instead.",
    },
  ],
};
