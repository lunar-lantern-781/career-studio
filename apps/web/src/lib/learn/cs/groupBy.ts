import type { StepLesson } from "../course";
import { cs } from "./helper";

const DATA = `var orders = new[]
{
    (Customer: "Ada", Amount: 30),
    (Customer: "Bob", Amount: 10),
    (Customer: "Ada", Amount: 5),
};`;

const BY_HAND = `${DATA}
var totals = new Dictionary<string, int>();
foreach (var o in orders)
{
    var soFar = totals.GetValueOrDefault(o.Customer);
    totals[o.Customer] = soFar + o.Amount;
}
Console.WriteLine($"{totals["Ada"]} {totals["Bob"]}");`;

const GROUPS = `${DATA}
var groups = orders.GroupBy(o => o.Customer);
foreach (var g in groups)
    Console.WriteLine($"{g.Key}: {g.Count()}");`;

const TOTALS = `${DATA}
var totals = orders
    .GroupBy(o => o.Customer)
    .Select(g => new { g.Key, Total = g.Sum(o => o.Amount) });
foreach (var t in totals)
    Console.WriteLine($"{t.Key}: {t.Total}");`;

const BEST = `${DATA}
var best = orders
    .GroupBy(o => o.Customer)
    .OrderByDescending(g => g.Sum(o => o.Amount))
    .First();
Console.WriteLine(best.Key);`;

const AS_DICTIONARY = `${DATA}
var totals = orders
    .GroupBy(o => o.Customer)
    .ToDictionary(g => g.Key, g => g.Sum(o => o.Amount));
Console.WriteLine(totals["Ada"]);`;

const ORDERS = "Ada 30, Bob 10, Ada 5";

export const groupBy: StepLesson = {
  slug: "cs-groupby",
  module: "cs-linq",
  title: "GroupBy: totals per customer",
  summary: "How to turn a flat list into groups and get a count, a total or a best one for each, the way reports and dashboards need.",
  minutes: 9,
  level: "Intermediate",
  learn: [
    { text: "What GroupBy gives back: a key and the items under it", atStep: 3 },
    { text: "One number per group with Select", atStep: 4 },
    { text: "Sorting groups and picking the top one", atStep: 5 },
    { text: "Turning groups into a dictionary for lookup", atStep: 6 },
  ],
  steps: [
    {
      short: "By hand",
      kind: "problem",
      title: "Total spent by each customer",
      body: [
        "Three orders, two customers. To get a total for each, you can keep a dictionary and add each order's amount to its customer's running total.",
        "It works, and it is the counting pattern from the dictionaries lesson. But the question was simple, and the code is all bookkeeping.",
      ],
      code: cs(BY_HAND, { line: [10, 11], variables: [{ name: "orders", value: ORDERS }, { name: "totals", value: "Ada: 35, Bob: 10", changed: true }], output: ["35 10"] }),
    },
    {
      short: "GroupBy",
      kind: "solution",
      title: "GroupBy sorts the items into piles",
      body: [
        "`GroupBy(o => o.Customer)` puts every order into a pile according to its customer. You say what to group by; it does the sorting into piles.",
        "How many piles will these three orders make?",
      ],
      predict: {
        question: "How many lines does this print?",
        options: ["3: one for each order", "2: one for each customer", "1: the grand total"],
        answer: 1,
        why: "There are two different customers, so two groups. Ada's group holds two orders and Bob's holds one.",
      },
      code: cs(GROUPS),
    },
    {
      short: "A group",
      kind: "technique",
      title: "A group is a key and its items",
      body: [
        "Each group has a `Key`, the value its items share (here the customer's name), and it is itself a sequence of the items in that pile.",
        "So `g.Count()` counts the orders in the pile, and you can use any LINQ method on `g`: `Sum`, `Max`, `Where`, `First`.",
      ],
      callout: { kind: "key", text: "A group is a small list with a label. g.Key is the label; g itself is the list." },
      changes: [{ sign: "+", text: "Group Ada: 2 orders" }, { sign: "+", text: "Group Bob: 1 order" }],
      code: cs(GROUPS, { line: [7, 9], variables: [{ name: "orders", value: ORDERS }, { name: "groups", value: "Ada: [30, 5], Bob: [10]", changed: true }], output: ["Ada: 2", "Bob: 1"] }),
    },
    {
      short: "A total",
      kind: "technique",
      title: "One result per group",
      body: [
        "`Select` turns each group into what you want to know about it. Here: its key and the sum of its amounts.",
        "`new { g.Key, Total = ... }` makes a small object on the spot with those two properties, enough to carry the answer to the next line.",
      ],
      callout: { kind: "know", text: "new { ... } is an anonymous type: a quick, nameless holder for a few values, used within one method." },
      code: cs(TOTALS, { line: [7, 8, 9], variables: [{ name: "orders", value: ORDERS }, { name: "totals", value: "Ada 35, Bob 10", changed: true }], output: ["Ada: 35", "Bob: 10"] }),
    },
    {
      short: "The best",
      kind: "technique",
      title: "Sort the groups, take the top one",
      body: [
        "Groups can be sorted like anything else. `OrderByDescending` on each group's total puts the biggest spender first, and `First` takes it.",
        "Read the chain top to bottom: group by customer, sort by total, take the first. The answer is Ada.",
      ],
      code: cs(BEST, { line: [7, 8, 9, 10], variables: [{ name: "orders", value: ORDERS }, { name: "best", value: "group Ada: [30, 5]", changed: true }], output: ["Ada"] }),
    },
    {
      short: "To look up",
      kind: "technique",
      title: "Groups into a dictionary",
      body: [
        "When you will look totals up by customer afterwards, finish with `ToDictionary`: the first function gives each entry's key, the second its value.",
        "The result is the same dictionary the loop built in step 1, from one readable expression.",
      ],
      changes: [{ sign: "~", text: "The loop from step 1, in one chain" }],
      code: cs(AS_DICTIONARY, { line: [7, 8, 9], variables: [{ name: "orders", value: ORDERS }, { name: "totals", value: "Ada: 35, Bob: 10", changed: true }], output: ["35"] }),
    },
    {
      short: "Watch out",
      kind: "problem",
      title: "Two things to keep in mind",
      body: [
        "Like every LINQ query, a `GroupBy` runs when it is read, and again each time it is read. Call `ToList` or `ToDictionary` if you need the result more than once.",
        "Against a database, grouping should happen in the database. Fetch a million rows and group them in memory and you have moved the slow part into your program.",
      ],
      callout: { kind: "watch", text: "With Entity Framework, put GroupBy and the sums in the query so SQL does the work, and bring back only the totals." },
      code: cs(TOTALS, { variables: [{ name: "orders", value: ORDERS }, { name: "totals", value: "a query, run when read" }], output: ["Ada: 35", "Bob: 10"] }),
    },
    {
      short: "Recap",
      kind: "recap",
      title: "Recap",
      body: [
        "`GroupBy` sorts items into groups by a key. Each group has that `Key` and is a sequence of its items, so `Count`, `Sum` and the rest work on it.",
        "Use `Select` for one result per group, `OrderBy` to rank groups, and `ToDictionary` when you want to look the results up.",
      ],
      code: cs(AS_DICTIONARY, { variables: [{ name: "orders", value: ORDERS }, { name: "totals", value: "Ada: 35, Bob: 10" }], output: ["35"] }),
    },
  ],
  quiz: [
    {
      question: "people.GroupBy(p => p.City) on five people living in three cities gives how many groups?",
      options: ["5", "3", "1", "15"],
      answer: 1,
      why: "One group for each distinct key. Three different cities, three groups, each holding the people who live there.",
    },
    {
      question: "Inside .Select(g => ...) after a GroupBy, what is g.Key?",
      options: ["The value the group's items have in common", "The position of the group", "The first item in the group", "The number of items"],
      answer: 0,
      why: "Key is the value that was grouped by. The items themselves are reached by treating g as a sequence.",
    },
    {
      question: "sales.GroupBy(s => s.Region).Select(g => g.Sum(s => s.Amount)) gives:",
      options: ["The grand total of all sales", "The number of regions", "One total for each region", "Every sale, sorted by region"],
      answer: 2,
      why: "Select runs once per group, and Sum adds up the amounts inside that group, so there is one total per region.",
    },
  ],
};
