import type { StepLesson } from "../course";
import { cs } from "./helper";

const IFS = `object value = 42;
string text;
if (value is int)
{
    int n = (int)value;
    text = n > 10 ? "big number" : "small number";
}
else if (value is string)
    text = "text";
else
    text = "something else";
Console.WriteLine(text);`;

const IS = `object value = 42;
if (value is int n && n > 10)
    Console.WriteLine($"big number {n}");`;

const SWITCH = `Console.WriteLine(Describe(42));
Console.WriteLine(Describe("hi"));
Console.WriteLine(Describe(null));

string Describe(object? value) => value switch
{
    int n when n > 10 => "big number",
    int => "small number",
    string s => $"text of {s.Length}",
    null => "nothing",
    _ => "something else",
};`;

const RANGES = `Console.WriteLine(Grade(95));
Console.WriteLine(Grade(70));
Console.WriteLine(Grade(20));

string Grade(int score) => score switch
{
    >= 90 => "A",
    >= 60 and < 90 => "B",
    _ => "C",
};`;

const PROPERTIES = `var order = new Order("Ada", 120, true);
Console.WriteLine(Shipping(order));

decimal Shipping(Order o) => o switch
{
    { Express: true } => 15,
    { Total: > 100 } => 0,
    _ => 5,
};

record Order(string Customer, decimal Total, bool Express);`;

const MISSING = `Console.WriteLine(Label(Size.Large));

string Label(Size size) => size switch
{
    Size.Small => "S",
    Size.Medium => "M",
};

enum Size { Small, Medium, Large }`;

export const patternMatching: StepLesson = {
  slug: "cs-pattern-matching",
  module: "cs-types",
  title: "Pattern matching and switch expressions",
  summary: "Ask what shape a value has and act on it in one readable table, instead of a ladder of ifs and casts.",
  minutes: 9,
  level: "Intermediate",
  learn: [
    { text: "Testing a type and naming the value in one step", atStep: 2 },
    { text: "How a switch expression reads, top to bottom", atStep: 3 },
    { text: "Patterns for ranges and for properties", atStep: 5 },
    { text: "Why the first matching line wins, and what a missing case does", atStep: 7 },
  ],
  steps: [
    {
      short: "A ladder",
      kind: "problem",
      title: "Ifs, casts and a variable set in three places",
      body: [
        "`value` could be anything. To describe it we test its type, cast it, test again, and assign `text` in three different branches.",
        "It works. But the reader has to trace every branch to see what `text` can be, and each cast repeats what the `is` already checked.",
      ],
      code: cs(IFS, { line: [3, 5, 6], variables: [{ name: "value", value: "42 (an int)" }, { name: "n", value: "42", changed: true }, { name: "text", value: '"big number"', changed: true }], output: ["big number"] }),
    },
    {
      short: "is with a name",
      kind: "solution",
      title: "Test the type and name the value at once",
      body: [
        "`value is int n` asks: is this an int? If so, here it is as `n`, already the right type. No cast.",
        "Because `n` exists only when the test passed, you can use it straight away in the same condition: `&& n > 10`.",
      ],
      callout: { kind: "key", text: "A pattern asks a question about a value and, when the answer is yes, hands you the parts by name." },
      changes: [{ sign: "-", text: "The cast" }, { sign: "+", text: "is int n" }],
      code: cs(IS, { line: 2, variables: [{ name: "value", value: "42 (an int)" }, { name: "n", value: "42", changed: true }], output: ["big number 42"] }),
    },
    {
      short: "switch",
      kind: "solution",
      title: "A switch expression is a table of cases",
      body: [
        "Each line is a pattern, an arrow, and the result for that case. The value is tried against the lines from the top, and the first one that matches gives the answer.",
        "`when` adds a condition to a pattern. `_` matches anything, so it goes last as the catch-all. The whole thing is one expression that produces a value.",
      ],
      callout: { kind: "key", text: "Read a switch expression as: when the value looks like this, the answer is that." },
      changes: [{ sign: "~", text: "The ladder of ifs → one table" }],
      code: cs(SWITCH, { line: [5, 7, 9, 10], variables: [{ name: "value", value: "42, then \"hi\", then null" }], stack: ["(program)", "Describe(value)"], output: ["big number", "text of 2", "nothing"] }),
    },
    {
      short: "Ranges",
      kind: "technique",
      title: "Patterns for ranges of numbers",
      body: [
        "A pattern can be a comparison: `>= 90`. Join them with `and`, `or` and `not`: `>= 60 and < 90`.",
        "This is the usual way to turn a number into a label: a score into a grade, an age into a price band, a status code into a message.",
      ],
      code: cs(RANGES, { line: [7, 8, 9], variables: [{ name: "score", value: "95, then 70, then 20" }], stack: ["(program)", "Grade(score)"], output: ["A", "B", "C"] }),
    },
    {
      short: "Properties",
      kind: "technique",
      title: "Patterns that look inside an object",
      body: [
        "`{ Express: true }` matches an order whose `Express` property is true. `{ Total: > 100 }` matches one whose total is over 100. You describe the shape you are looking for.",
        "This order is both express and over 100. Which shipping price does it get?",
      ],
      predict: {
        question: "What does line 2 print?",
        options: ["15", "0", "5", "15 and 0"],
        answer: 0,
        why: "Cases are tried from the top and the first match wins. The order is express, so the first line answers, and the second is never looked at.",
      },
      code: cs(PROPERTIES),
    },
    {
      short: "First wins",
      kind: "technique",
      title: "The first match wins, so order is a decision",
      body: [
        "The express line is first, so an express order costs 15 even when it is large enough for free shipping. Swap the two lines and the same order would ship free.",
        "Put the most specific cases first and the general ones after. The compiler tells you when a line can never be reached because an earlier one always matches.",
      ],
      callout: { kind: "watch", text: "A switch expression is not a set of independent rules. It is a list, checked in order." },
      code: cs(PROPERTIES, { line: [6, 7], variables: [{ name: "order", value: "→ #1" }], objects: [{ id: "#1", value: "Order Ada, 120, express" }], stack: ["(program)", "Shipping(order)"], output: ["15"] }),
    },
    {
      short: "A gap",
      kind: "problem",
      title: "A case nobody handled",
      body: [
        "`Size` has three values and the switch handles two. The compiler notices and warns, naming the one that is missing.",
        "Run it with `Size.Large` and there is no line to give an answer, so it throws. The warning was the bug report, before the bug.",
      ],
      callout: { kind: "watch", text: "Do not silence this with a catch-all you have not thought about. Add the missing case, or throw a clear error in _." },
      code: cs(MISSING, {
        line: 3,
        variables: [{ name: "size", value: "Large" }],
        warnings: [{ line: 3, message: "The switch expression does not handle all possible values of its input type (it is not exhaustive). For example, the pattern 'Size.Large' is not covered." }],
        output: ["System.Runtime.CompilerServices.SwitchExpressionException: Non-exhaustive switch expression failed to match its input.", "Unmatched value was Large."],
      }),
    },
    {
      short: "Try it",
      kind: "try",
      title: "Your turn: a ticket price",
      body: [
        "Write `Price` as a switch expression. Children under 5 go free. Under 18 costs 8. From 65 up costs 9. Everyone else pays 15.",
        "Mind the order of your cases: the first one that matches wins.",
      ],
      exercise: {
        language: "csharp",
        task: ["Finish Price with a switch expression: under 5 is 0, under 18 is 8, 65 and over is 9, anyone else is 15."],
        starter: `int Price(int age) => age switch
{
    // your cases here
    _ => 15,
};`,
        harness: `Check("A 3 year old goes free", () => Price(3), 0);
Check("A 5 year old pays 8", () => Price(5), 8);
Check("A 17 year old pays 8", () => Price(17), 8);
Check("An 18 year old pays 15", () => Price(18), 15);
Check("A 65 year old pays 9", () => Price(65), 9);`,
        tests: [],
        solution: `int Price(int age) => age switch
{
    < 5 => 0,
    < 18 => 8,
    >= 65 => 9,
    _ => 15,
};`,
      },
      code: cs(RANGES),
    },
    {
      short: "Recap",
      kind: "recap",
      title: "Recap",
      body: [
        "A pattern asks what a value is and names its parts: a type (`int n`), a comparison (`>= 90`), a shape (`{ Express: true }`). A switch expression lists patterns with their results.",
        "Cases are tried in order and the first match wins. Listen when the compiler says a case is missing.",
      ],
      code: cs(SWITCH, { output: ["big number", "text of 2", "nothing"] }),
    },
  ],
  quiz: [
    {
      question: "if (shape is Circle c) { ... } What is c inside the braces?",
      options: ["A copy of shape as an object", "The same value, already typed as Circle", "Always null", "A bool saying whether it matched"],
      answer: 1,
      why: "The pattern both tests the type and declares a variable of that type, so no cast is needed.",
    },
    {
      question: "x switch { > 0 => \"positive\", > 10 => \"large\", _ => \"other\" } with x = 50 gives:",
      options: ["\"large\"", "\"other\"", "\"positive\"", "A run-time error"],
      answer: 2,
      why: "The first line already matches 50, so it wins. The > 10 line can never be reached, and the compiler reports that.",
    },
    {
      question: "A switch expression over an enum leaves one value out and has no _ case. What happens for that value?",
      options: ["It returns null", "It returns the default of the result type", "It picks the nearest case", "The compiler warns, and at run time it throws"],
      answer: 3,
      why: "Nothing matches, so there is no value to return and a SwitchExpressionException is thrown. The compiler warning names the missing case.",
    },
  ],
};
