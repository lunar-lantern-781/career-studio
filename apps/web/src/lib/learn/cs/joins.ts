import type { StepLesson } from "../course";
import { cs } from "./helper";

const DATA = `var customers = new[]
{
    (Id: 1, Name: "Ada"), (Id: 2, Name: "Bob"),
};
var orders = new[]
{
    (Buyer: 1, Amount: 30), (Buyer: 1, Amount: 5),
    (Buyer: 3, Amount: 9),
};`;

const NESTED = `${DATA}
foreach (var o in orders)
{
    var c = customers.FirstOrDefault(x => x.Id == o.Buyer);
    Console.WriteLine($"{c.Name}: {o.Amount}");
}`;

const JOIN = `${DATA}
var rows = orders.Join(customers,
    o => o.Buyer, c => c.Id,
    (o, c) => $"{c.Name}: {o.Amount}");
foreach (var row in rows) Console.WriteLine(row);`;

const QUERY = `${DATA}
var rows = from o in orders
           join c in customers on o.Buyer equals c.Id
           select $"{c.Name}: {o.Amount}";
foreach (var row in rows) Console.WriteLine(row);`;

const LEFT = `${DATA}
var rows = orders.LeftJoin(customers,
    o => o.Buyer, c => c.Id,
    (o, c) => $"{c.Name ?? "unknown"}: {o.Amount}");
foreach (var row in rows) Console.WriteLine(row);`;

const GROUP = `${DATA}
var rows = customers.GroupJoin(orders,
    c => c.Id, o => o.Buyer,
    (c, own) => $"{c.Name}: {own.Sum(o => o.Amount)}");
foreach (var row in rows) Console.WriteLine(row);`;

const CUSTOMERS = "1 Ada, 2 Bob";
const ORDERS = "buyer 1: 30, buyer 1: 5, buyer 3: 9";

export const joins: StepLesson = {
  slug: "cs-joins",
  module: "cs-linq",
  title: "Joins: putting two lists together",
  summary: "Match each order with its customer, keep or drop the ones with no match, and see why one kind of join silently loses rows.",
  minutes: 10,
  level: "Intermediate",
  learn: [
    { text: "What a join does, and how to read its four arguments", atStep: 3 },
    { text: "Why an inner join drops rows with no match", atStep: 5 },
    { text: "A left join keeps every row from the first list", atStep: 6 },
    { text: "GroupJoin: each customer with all their orders", atStep: 7 },
  ],
  steps: [
    {
      short: "Two lists",
      kind: "problem",
      title: "Orders hold an id; the name is in another list",
      body: [
        "Each order knows its buyer only by id. To print a name beside each amount we search the customers for that id, once for every order.",
        "It is a search inside a loop, which gets slow as both lists grow. And the last line prints `: 9`, because buyer 3 is not in the customers at all.",
      ],
      callout: { kind: "watch", text: "A search inside a loop does (orders × customers) comparisons. A thousand of each is a million." },
      code: cs(NESTED, { line: [12, 13], variables: [{ name: "customers", value: CUSTOMERS }, { name: "orders", value: ORDERS }], output: ["Ada: 30", "Ada: 5", ": 9"] }),
    },
    {
      short: "Join",
      kind: "solution",
      title: "Join pairs up the rows that match",
      body: [
        "`Join` goes through the orders and, for each, finds the customer with the same key. Each matching pair is handed to the last function, which builds the result.",
        "There are three orders and two customers. How many lines come out?",
      ],
      predict: {
        question: "How many lines does this print?",
        options: ["3: one for each order", "2: only orders whose buyer is a customer", "6: every order with every customer", "4"],
        answer: 1,
        why: "Join keeps only pairs that match. The order from buyer 3 has no customer to pair with, so it produces nothing.",
      },
      code: cs(JOIN),
    },
    {
      short: "Four parts",
      kind: "technique",
      title: "Reading the four arguments",
      body: [
        "First, the other list: `customers`. Second, the key from an order: `o.Buyer`. Third, the key from a customer: `c.Id`. Fourth, what to make from a matching pair.",
        "Rows pair up when the two keys are equal. It is fast: `Join` builds a lookup from the second list once instead of searching it every time.",
      ],
      callout: { kind: "key", text: "Join(other, my key, their key, what to make from a pair). Pairs form where the keys are equal." },
      changes: [{ sign: "-", text: "The loop and the search" }, { sign: "+", text: "Join" }],
      code: cs(JOIN, { line: [10, 11, 12], variables: [{ name: "customers", value: CUSTOMERS }, { name: "orders", value: ORDERS }, { name: "rows", value: "Ada: 30, Ada: 5", changed: true }], output: ["Ada: 30", "Ada: 5"] }),
    },
    {
      short: "As a query",
      kind: "technique",
      title: "The same join, written as a query",
      body: [
        "C# has a second way to write LINQ that reads like SQL. `from ... join ... on ... equals ... select ...` is exactly the `Join` call from the last step.",
        "For joins many people find this form clearer. Use whichever your team uses; they compile to the same thing.",
      ],
      callout: { kind: "know", text: "In a query the word is equals, not ==, and the first list's key goes on the left." },
      code: cs(QUERY, { line: [10, 11, 12], variables: [{ name: "customers", value: CUSTOMERS }, { name: "orders", value: ORDERS }, { name: "rows", value: "Ada: 30, Ada: 5" }], output: ["Ada: 30", "Ada: 5"] }),
    },
    {
      short: "A lost row",
      kind: "problem",
      title: "An order disappeared",
      body: [
        "Three orders went in and two came out. The 9 from buyer 3 is gone, with no error and no warning. This kind of join is called an inner join: no match, no row.",
        "Sometimes that is what you want. In a report of sales it means money has silently gone missing from the total.",
      ],
      callout: { kind: "watch", text: "After any join, ask: what happened to the rows that had no match? Count them if it matters." },
      changes: [{ sign: "-", text: "The order from buyer 3" }],
      code: cs(JOIN, { line: 8, variables: [{ name: "orders", value: ORDERS }, { name: "rows", value: "Ada: 30, Ada: 5" }], output: ["Ada: 30", "Ada: 5"] }),
    },
    {
      short: "Left join",
      kind: "solution",
      title: "LeftJoin keeps every order",
      body: [
        "`LeftJoin` keeps every row from the first list. Where there is no match, the second part of the pair is empty, and you decide what to show: here `unknown`.",
        "All three orders are back, and the one with no customer is visible instead of missing.",
      ],
      callout: { kind: "know", text: "LeftJoin is new in .NET 10. Older code gets the same result with GroupJoin, SelectMany and DefaultIfEmpty." },
      changes: [{ sign: "~", text: "Join → LeftJoin" }, { sign: "+", text: "unknown: 9" }],
      code: cs(LEFT, { line: [10, 12], variables: [{ name: "orders", value: ORDERS }, { name: "rows", value: "Ada: 30, Ada: 5, unknown: 9", changed: true }], output: ["Ada: 30", "Ada: 5", "unknown: 9"] }),
    },
    {
      short: "One to many",
      kind: "technique",
      title: "GroupJoin: each customer with all their orders",
      body: [
        "Turn it round: start from customers. `GroupJoin` gives each customer once, together with the whole set of their orders, which may be empty.",
        "So Bob, who has ordered nothing, still appears, with a total of 0. That is the shape a customer list with totals needs.",
      ],
      callout: { kind: "key", text: "Join gives one row per matching pair. GroupJoin gives one row per item in the first list, with its matches as a group." },
      code: cs(GROUP, { line: [10, 12], variables: [{ name: "customers", value: CUSTOMERS }, { name: "rows", value: "Ada: 35, Bob: 0", changed: true }], output: ["Ada: 35", "Bob: 0"] }),
    },
    {
      short: "Recap",
      kind: "recap",
      title: "Recap",
      body: [
        "`Join` pairs rows from two lists where their keys are equal, and drops rows with no partner. `LeftJoin` keeps every row from the first list. `GroupJoin` gives each row of the first list with all its matches.",
        "Choose by asking what should happen to the rows that have no match.",
      ],
      code: cs(LEFT, { variables: [{ name: "rows", value: "Ada: 30, Ada: 5, unknown: 9" }], output: ["Ada: 30", "Ada: 5", "unknown: 9"] }),
    },
  ],
  quiz: [
    {
      question: "orders.Join(customers, ...) where one order's customer id matches no customer. What happens to that order?",
      options: ["It appears with an empty customer", "It is left out of the result", "It throws", "It is matched with the first customer"],
      answer: 1,
      why: "Join is an inner join: only pairs with equal keys are produced, so a row without a partner produces nothing.",
    },
    {
      question: "You need every customer listed once with the total of their orders, including customers with none. Which fits?",
      options: ["Join", "Where", "Select", "GroupJoin"],
      answer: 3,
      why: "GroupJoin yields each customer exactly once with the group of their orders, which is empty for a customer who has none.",
    },
    {
      question: "Why is Join faster than searching the second list inside a loop over the first?",
      options: ["It builds a lookup from the second list once, then finds each match directly", "It sorts both lists first", "It runs on several threads", "It only compares the first few items"],
      answer: 0,
      why: "With a lookup keyed on the join key, each row finds its matches without scanning the whole other list.",
    },
  ],
};
