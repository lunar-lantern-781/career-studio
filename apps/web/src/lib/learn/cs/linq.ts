import type { StepLesson } from "../course";
import { cs } from "./helper";

const LOOP = `var prices = new List<int> { 5, 12, 8, 20 };
var result = new List<int>();
foreach (var p in prices)
{
    if (p > 6) result.Add(p * 2);
}
Console.WriteLine(string.Join(", ", result));`;

const WHERE = `var prices = new List<int> { 5, 12, 8, 20 };
var big = prices.Where(p => p > 6);
Console.WriteLine(string.Join(", ", big));`;

const SELECT = `var prices = new List<int> { 5, 12, 8, 20 };
var result = prices.Where(p => p > 6).Select(p => p * 2);
Console.WriteLine(string.Join(", ", result));`;

const CHAIN = `var prices = new List<int> { 5, 12, 8, 20 };
var result = prices
    .Where(p => p > 6)
    .Select(p => p * 2)
    .OrderBy(p => p);
Console.WriteLine(string.Join(", ", result));`;

const DEFERRED = `var numbers = new List<int> { 1, 2, 3 };
var big = numbers.Where(n => n > 1);
numbers.Add(4);
Console.WriteLine(big.Count());`;

const TOLIST = `var numbers = new List<int> { 1, 2, 3 };
var big = numbers.Where(n => n > 1).ToList();
numbers.Add(4);
Console.WriteLine(big.Count);`;

const TOUR = `var prices = new List<int> { 5, 12, 8, 20 };
Console.WriteLine(prices.Any(p => p > 15));
Console.WriteLine(prices.First(p => p > 6));
Console.WriteLine(prices.Sum());
Console.WriteLine(prices.Max());`;

export const linq: StepLesson = {
  slug: "cs-linq",
  module: "cs-linq",
  title: "LINQ: say what you want",
  summary: "Filter, transform and sort a list in one readable chain, and the one surprise that catches everyone: a query runs when it is read, not when it is written.",
  minutes: 10,
  level: "Beginner",
  learn: [
    { text: "Where keeps, Select transforms", atStep: 3 },
    { text: "How to read a chain of LINQ calls", atStep: 4 },
    { text: "Deferred execution: a query is a recipe, not a result", atStep: 6 },
    { text: "When to call ToList", atStep: 7 },
  ],
  steps: [
    {
      short: "The loop",
      kind: "problem",
      title: "Keep the big prices and double them",
      body: [
        "This works: a new list, a loop, an `if`, an `Add`. Seven lines to say something simple: the prices above 6, doubled.",
        "The intent is buried in the mechanics. With three more conditions it gets hard to see what the code is for.",
      ],
      code: cs(LOOP, { line: [3, 5], variables: [{ name: "prices", value: "5, 12, 8, 20" }, { name: "result", value: "24, 16, 40", changed: true }], output: ["24, 16, 40"] }),
    },
    {
      short: "Where",
      kind: "solution",
      title: "Where keeps the items that pass a test",
      body: [
        "`Where` takes a test and keeps the items for which it is true. `p => p > 6` is a small function: given a price `p`, is it above 6?",
        "The loop, the `if` and the second list are gone. What is left says what you want.",
      ],
      callout: { kind: "key", text: "p => p > 6 is a lambda: a function written in place. Read it as: p goes to p greater than 6." },
      changes: [{ sign: "-", text: "The loop and the if" }, { sign: "+", text: "Where" }],
      code: cs(WHERE, { line: 2, variables: [{ name: "prices", value: "5, 12, 8, 20" }, { name: "big", value: "12, 8, 20", changed: true }], output: ["12, 8, 20"] }),
    },
    {
      short: "Select",
      kind: "technique",
      title: "Select turns each item into something else",
      body: [
        "`Select` takes each item and gives back a new one: here the price doubled. It could as easily turn a customer into their name or an order into its total.",
        "`Where` then `Select`: keep some, transform those. Same answer as the loop, in one line.",
      ],
      callout: { kind: "know", text: "Where never changes the items and Select never changes how many there are." },
      code: cs(SELECT, { line: 2, variables: [{ name: "prices", value: "5, 12, 8, 20" }, { name: "result", value: "24, 16, 40", changed: true }], output: ["24, 16, 40"] }),
    },
    {
      short: "A chain",
      kind: "technique",
      title: "Read a chain from top to bottom",
      body: [
        "Each call takes the result of the one before. Written one per line it reads like a list of steps: keep those above 6, double them, sort them.",
        "The original `prices` list is never changed. Every step produces a new sequence.",
      ],
      changes: [{ sign: "+", text: "OrderBy" }],
      code: cs(CHAIN, { line: [3, 4, 5], variables: [{ name: "prices", value: "5, 12, 8, 20" }, { name: "result", value: "16, 24, 40", changed: true }], output: ["16, 24, 40"] }),
    },
    {
      short: "A surprise",
      kind: "problem",
      title: "The query is written before 4 is added",
      body: [
        "Line 2 asks for the numbers above 1. At that moment the list holds 1, 2, 3. Line 3 then adds 4. Line 4 counts what `big` holds.",
        "Was the answer worked out on line 2, or on line 4?",
      ],
      predict: {
        question: "What does line 4 print?",
        options: ["2", "3", "4", "It throws, because the list changed"],
        answer: 1,
        why: "Where did not run on line 2. It runs when Count asks for the items, on line 4, and by then the list holds 2, 3 and 4.",
      },
      code: cs(DEFERRED),
    },
    {
      short: "A recipe",
      kind: "technique",
      title: "A query is a recipe, not a result",
      body: [
        "`Where` does not go through the list when you call it. It returns a description of what to do. The work happens only when something reads the items: a `foreach`, `Count()`, `ToList()`.",
        "So the query on line 2 runs on line 4, against the list as it is then. This is called deferred execution.",
      ],
      callout: { kind: "watch", text: "Read a query twice and it runs twice. Against a database that is two round trips." },
      changes: [{ sign: "~", text: "numbers now holds 1, 2, 3, 4" }, { sign: "~", text: "The query runs on line 4: 3 items" }],
      code: cs(DEFERRED, { line: 4, variables: [{ name: "numbers", value: "1, 2, 3, 4" }, { name: "big", value: "a query, not yet run", changed: true }], output: ["3"] }),
    },
    {
      short: "ToList",
      kind: "solution",
      title: "ToList runs it now and keeps the answer",
      body: [
        "`ToList()` runs the query on the spot and stores the items in a new list. That list is a result, fixed at that moment.",
        "Adding 4 afterwards does not affect it: `big` holds 2 and 3. Call `ToList` when you want a snapshot or will read the result more than once.",
      ],
      changes: [{ sign: "+", text: "ToList()" }, { sign: "~", text: "Printed: 3 → 2" }],
      code: cs(TOLIST, { line: 2, variables: [{ name: "numbers", value: "1, 2, 3, 4" }, { name: "big", value: "2, 3", changed: true }], output: ["2"] }),
    },
    {
      short: "Asking",
      kind: "technique",
      title: "Questions with one answer",
      body: [
        "Some LINQ methods give a single value and so run at once: `Any` (is there one?), `First` (the first that matches), `Sum`, `Max`, `Count`.",
        "`Any` is the one to prefer over `Count() > 0`: it stops at the first match instead of counting everything.",
      ],
      callout: { kind: "watch", text: "First throws when nothing matches. Use FirstOrDefault when that can happen, and check the result." },
      code: cs(TOUR, { line: [2, 3, 4, 5], variables: [{ name: "prices", value: "5, 12, 8, 20" }], output: ["True", "12", "45", "20"] }),
    },
    {
      short: "Try it",
      kind: "try",
      title: "Your turn: a query of your own",
      body: [
        "Write `Expensive`. Given some products and a price limit, it returns the names of the products that cost more than the limit, in capitals, cheapest first.",
        "Three LINQ calls and a `ToList()` will do it. Do not change the list you are given.",
      ],
      exercise: {
        language: "csharp",
        task: ["Finish Expensive so that it returns the names of the products priced above the limit, in capitals, ordered from cheapest to dearest."],
        starter: `List<string> Expensive(List<Product> products, decimal limit)
{
    // Where, OrderBy, Select, ToList
    throw new NotImplementedException();
}

record Product(string Name, decimal Price);`,
        harness: `var items = new List<Product> { new("pen", 2), new("lamp", 30), new("desk", 120), new("chair", 60) };
Check("Over 50 gives CHAIR then DESK", () => Expensive(items, 50), new List<string> { "CHAIR", "DESK" });
Check("Over 1000 gives nothing", () => Expensive(items, 1000), new List<string>());
Check("Exactly the limit is not over it", () => Expensive(items, 60), new List<string> { "DESK" });
Check("The list given is not changed", () => { Expensive(items, 50); return items.Count; }, 4);`,
        tests: [],
        solution: `List<string> Expensive(List<Product> products, decimal limit)
{
    return products
        .Where(p => p.Price > limit)
        .OrderBy(p => p.Price)
        .Select(p => p.Name.ToUpper())
        .ToList();
}

record Product(string Name, decimal Price);`,
      },
      code: cs(CHAIN),
    },
    {
      short: "Recap",
      kind: "recap",
      title: "Recap",
      body: [
        "`Where` keeps, `Select` transforms, `OrderBy` sorts, and they chain into something that reads as what you want. None of them changes the original list.",
        "A query runs when it is read, each time it is read. `ToList` runs it once and keeps the answer.",
      ],
      code: cs(CHAIN, { variables: [{ name: "prices", value: "5, 12, 8, 20" }, { name: "result", value: "16, 24, 40" }], output: ["16, 24, 40"] }),
    },
  ],
  quiz: [
    {
      question: "names.Where(n => n.Length > 3).Select(n => n.ToUpper()) on { \"Al\", \"Maria\", \"Chen\" } gives:",
      options: ["MARIA, CHEN", "AL, MARIA, CHEN", "Maria, Chen", "MARIA"],
      answer: 0,
      why: "Where keeps the names longer than three letters (Maria, Chen); Select then turns each into capitals.",
    },
    {
      question: "var q = items.Where(i => i.Active); When does the filtering happen?",
      options: ["On that line", "When q is read, for example by foreach, Count() or ToList()", "When the program starts", "Never, unless you call Run()"],
      answer: 1,
      why: "LINQ queries are deferred. The line only describes the work; reading the items is what does it.",
    },
    {
      question: "Why call ToList() on a query you will loop over twice?",
      options: ["It makes the items sorted", "It is required before foreach", "It converts the items to strings", "So the query runs once and both loops read the stored result"],
      answer: 3,
      why: "Without it the query runs again for each loop, and may give different items if the source changed in between.",
    },
  ],
};
