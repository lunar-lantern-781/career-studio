import type { StepLesson } from "../course";
import { cs } from "./helper";

const LIE = `string name = FindName(2);
Console.WriteLine(name.Length);

string FindName(int id) => id == 1 ? "Ada" : null;`;

const HONEST = `string? name = FindName(2);
Console.WriteLine(name.Length);

string? FindName(int id) => id == 1 ? "Ada" : null;`;

const CHECKED = `string? name = FindName(2);
if (name is null)
{
    Console.WriteLine("No such user");
    return;
}
Console.WriteLine(name.Length);

string? FindName(int id) => id == 1 ? "Ada" : null;`;

const OPERATORS = `string? name = FindName(2);
int? length = name?.Length;
Console.WriteLine(length is null);
Console.WriteLine(name ?? "unknown");
Console.WriteLine(name?.Length ?? 0);

string? FindName(int id) => id == 1 ? "Ada" : null;`;

const BANG = `string? name = FindName(2);
Console.WriteLine(name!.Length);

string? FindName(int id) => id == 1 ? "Ada" : null;`;

const NUMBERS = `int? age = null;
Console.WriteLine(age.HasValue);
Console.WriteLine(age ?? 18);
age = 30;
Console.WriteLine(age.Value + 1);`;

const CRASH = "System.NullReferenceException: Object reference not set to an instance of an object.";

export const nullableReferences: StepLesson = {
  slug: "cs-nullable-reference-types",
  module: "cs-types",
  title: "null, and how the compiler helps",
  summary: "The most common crash in C#, and the small question mark that lets the compiler find it before your users do.",
  minutes: 9,
  level: "Beginner",
  learn: [
    { text: "What string? says that string does not", atStep: 3 },
    { text: "How a null check changes what the compiler knows", atStep: 4 },
    { text: "The ?. and ?? operators", atStep: 5 },
    { text: "Why the ! operator is a promise you may regret", atStep: 6 },
  ],
  steps: [
    {
      short: "No user 2",
      kind: "problem",
      title: "Looking up a user who is not there",
      body: [
        "`FindName` returns a name for user 1 and nothing for anyone else. We ask for user 2 and print the length of the name.",
        "What happens when this runs?",
      ],
      predict: {
        question: "What does the program do?",
        options: ["Prints 0", "Stops with a NullReferenceException", "Prints nothing and carries on", "Does not compile"],
        answer: 1,
        why: "FindName returns null for user 2. name.Length then follows a reference that points at nothing, which throws.",
      },
      code: cs(LIE),
    },
    {
      short: "The lie",
      kind: "problem",
      title: "The method's type is not telling the truth",
      body: [
        "`FindName` says it returns a `string`. It can return `null`. The compiler has noticed: it warns on line 4.",
        "The caller on line 1 was told it would get a string, believed it, and crashed. The mistake is in the promise, not in the caller.",
      ],
      callout: { kind: "key", text: "With nullable checking on, string means: never null. If null is possible, the type must say so." },
      code: cs(LIE, { line: [2, 4], variables: [{ name: "name", value: "null", changed: true }], warnings: [{ line: 4, message: "Possible null reference return." }], output: [CRASH] }),
    },
    {
      short: "Say so",
      kind: "technique",
      title: "string? says: this may be null",
      body: [
        "Add a question mark. `string?` means a string or nothing. Now the method's type is honest, and its warning is gone.",
        "A new warning appears where it belongs: on line 2, where the caller uses the name without checking. It still crashes if you run it, but now you were told exactly where.",
      ],
      changes: [{ sign: "~", text: "string → string?" }, { sign: "~", text: "The warning moves to the caller" }],
      code: cs(HONEST, { line: 2, variables: [{ name: "name", value: "null" }], warnings: [{ line: 2, message: "Dereference of a possibly null reference." }], output: [CRASH] }),
    },
    {
      short: "Check",
      kind: "solution",
      title: "Check, and the warning goes away",
      body: [
        "Deal with the missing case first and leave. After that `if`, the compiler knows `name` cannot be null on line 7, so there is nothing to warn about.",
        "You did not silence the warning. You wrote the code that handles the case it was pointing at.",
      ],
      callout: { kind: "key", text: "The compiler follows your checks. After if (x is null) return; it treats x as not null." },
      changes: [{ sign: "+", text: "A null check" }, { sign: "~", text: "No warnings, no crash" }],
      code: cs(CHECKED, { line: [2, 4], variables: [{ name: "name", value: "null" }], warnings: [], output: ["No such user"] }),
    },
    {
      short: "?. and ??",
      kind: "technique",
      title: "Two operators that save a lot of ifs",
      body: [
        "`name?.Length` means: the length if there is a name, otherwise null. It never throws. `name ?? \"unknown\"` means: the name, or this instead when it is null.",
        "Together, `name?.Length ?? 0` reads: the length, or 0 if there is no name.",
      ],
      callout: { kind: "know", text: "?. is the null-conditional operator, ?? the null-coalescing operator. You will see both constantly." },
      code: cs(OPERATORS, { line: [2, 4, 5], variables: [{ name: "name", value: "null" }, { name: "length", value: "null", changed: true }], warnings: [], output: ["True", "unknown", "0"] }),
    },
    {
      short: "The ! trap",
      kind: "problem",
      title: "! tells the compiler to be quiet",
      body: [
        "`name!` means: trust me, this is not null. The warning disappears. Nothing else changes: at run time it is still null, and it crashes exactly as before.",
        "It is a promise the compiler cannot check. Use it only when you know something the compiler cannot, and never just to make a warning go away.",
      ],
      callout: { kind: "watch", text: "Every ! is a place where a NullReferenceException can still happen. Prefer a check, ?. or ??." },
      changes: [{ sign: "+", text: "!" }, { sign: "~", text: "No warning, same crash" }],
      code: cs(BANG, { line: 2, variables: [{ name: "name", value: "null" }], warnings: [], output: [CRASH] }),
    },
    {
      short: "int?",
      kind: "technique",
      title: "The same idea for numbers",
      body: [
        "An `int` always holds a number. `int?` can also hold nothing, which is what you want for a value that may be missing: an optional age, a date not yet set.",
        "`HasValue` asks whether there is one, `??` supplies a fallback, and `.Value` reads it once you know it is there.",
      ],
      code: cs(NUMBERS, { line: [2, 3, 5], variables: [{ name: "age", value: "30", changed: true }], warnings: [], output: ["False", "18", "31"] }),
    },
    {
      short: "Recap",
      kind: "recap",
      title: "Recap",
      body: [
        "`string` promises a value; `string?` admits there may be none. Be honest in what your methods return and the compiler will point at every place that forgets to check.",
        "Handle null with a check, `?.` or `??`. Keep `!` for the rare case where you truly know better.",
      ],
      code: cs(CHECKED, { variables: [{ name: "name", value: "null" }], warnings: [], output: ["No such user"] }),
    },
  ],
  quiz: [
    {
      question: "string? city = GetCity(); What does the ? tell you?",
      options: ["city is optional to declare", "city may be null, so check before using it", "city is a nullable number", "city is read-only"],
      answer: 1,
      why: "string? is a string or null. The compiler will warn where the value is used without a check.",
    },
    {
      question: "user?.Name ?? \"guest\" when user is null gives:",
      options: ["A NullReferenceException", "null", "An empty string", "\"guest\""],
      answer: 3,
      why: "user?.Name is null because user is null, and ?? replaces null with the value on its right.",
    },
    {
      question: "What does writing name! do when the program runs?",
      options: ["Nothing: it only removes the compiler's warning", "Converts null to an empty string", "Throws immediately if name is null", "Makes name read-only"],
      answer: 0,
      why: "The ! operator exists only at compile time. If the value is null at run time, using it fails just as it would without the !.",
    },
  ],
};
