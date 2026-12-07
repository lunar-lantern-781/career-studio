import type { StepLesson } from "../course";
import { cs } from "./helper";

const CLASS_EQ = `var a = new Money(5, "USD");
var b = new Money(5, "USD");
Console.WriteLine(a == b);

class Money(decimal amount, string currency)
{
    public decimal Amount { get; } = amount;
    public string Currency { get; } = currency;
}`;

const RECORD_EQ = `var a = new Money(5, "USD");
var b = new Money(5, "USD");
Console.WriteLine(a == b);

record Money(decimal Amount, string Currency);`;

const PRINT = `var price = new Money(5, "USD");
Console.WriteLine(price);
Console.WriteLine(price.Amount);

record Money(decimal Amount, string Currency);`;

const FIXED = `var price = new Money(5, "USD");
price.Amount = 6;

record Money(decimal Amount, string Currency);`;

const WITH = `var price = new Money(5, "USD");
var sale = price with { Amount = 4 };
Console.WriteLine(price);
Console.WriteLine(sale);

record Money(decimal Amount, string Currency);`;

const APART = `var price = new Money(5, "USD");
var (amount, currency) = price;
Console.WriteLine($"{amount} {currency}");

record Money(decimal Amount, string Currency);`;

const STILL = `var a = new Money(5, "USD");
var b = a;
Console.WriteLine(ReferenceEquals(a, b));
Console.WriteLine(a == new Money(5, "USD"));

record Money(decimal Amount, string Currency);`;

export const records: StepLesson = {
  slug: "cs-records",
  module: "cs-types",
  title: "Records: data that compares by value",
  summary: "One line that gives you a type for data: equal when its contents are equal, readable when printed, and safe from being changed.",
  minutes: 9,
  level: "Beginner",
  learn: [
    { text: "Why two identical objects of a class are not equal", atStep: 2 },
    { text: "What a record gives you for one line of code", atStep: 4 },
    { text: "How to change a record without changing it: with", atStep: 6 },
    { text: "When to reach for a record and when for a class", atStep: 8 },
  ],
  steps: [
    {
      short: "Equal?",
      kind: "problem",
      title: "Two amounts of 5 USD",
      body: [
        "`Money` is a small class holding an amount and a currency. We make two of them with the same values and compare them with `==`.",
        "Are five dollars equal to five dollars?",
      ],
      predict: {
        question: "What does line 3 print?",
        options: ["True", "False", "It does not compile"],
        answer: 1,
        why: "For a class, == asks whether the two variables point at the same object. These are two objects, so the answer is False, whatever is inside them.",
      },
      code: cs(CLASS_EQ),
    },
    {
      short: "Identity",
      kind: "technique",
      title: "A class compares by identity",
      body: [
        "`a` and `b` point at two different objects that happen to hold the same values. By default a class is equal only to itself.",
        "For a customer or an order that is right: two customers with the same name are still two customers. For a piece of data like an amount of money it is wrong, and fixing it by hand means writing `Equals`, `GetHashCode` and `==` yourself.",
      ],
      callout: { kind: "key", text: "Class: equal means the same object. For plain data you want: equal means the same contents." },
      code: cs(CLASS_EQ, {
        line: 3,
        variables: [{ name: "a", value: "→ #1" }, { name: "b", value: "→ #2" }],
        objects: [{ id: "#1", value: "Money 5 USD" }, { id: "#2", value: "Money 5 USD" }],
        output: ["False"],
      }),
    },
    {
      short: "record",
      kind: "solution",
      title: "One line: a record",
      body: [
        "Replace the whole class with `record Money(decimal Amount, string Currency);`. The two properties are created for you from the names in the brackets.",
        "The same comparison now prints True. A record is equal to another when every property is equal.",
      ],
      changes: [{ sign: "~", text: "class → record, 5 lines → 1" }, { sign: "~", text: "Printed: False → True" }],
      code: cs(RECORD_EQ, {
        line: [3, 5],
        variables: [{ name: "a", value: "→ #1" }, { name: "b", value: "→ #2" }],
        objects: [{ id: "#1", value: "Money 5 USD" }, { id: "#2", value: "Money 5 USD" }],
        output: ["True"],
      }),
    },
    {
      short: "For free",
      kind: "technique",
      title: "What else that one line gives you",
      body: [
        "Print a record and you see its contents, not just the name of its type. That alone makes logs and debugging easier.",
        "You also get the constructor, the properties, value equality and a matching hash code, so records work correctly as dictionary keys and in `Distinct()`.",
      ],
      callout: { kind: "know", text: "A class prints only its type name unless you write ToString yourself." },
      code: cs(PRINT, { line: [2, 3], variables: [{ name: "price", value: "→ #1" }], objects: [{ id: "#1", value: "Money 5 USD" }], output: ["Money { Amount = 5, Currency = USD }", "5"] }),
    },
    {
      short: "Fixed",
      kind: "technique",
      title: "Once made, it does not change",
      body: [
        "The properties of a record like this can be set when it is created and never again. Line 2 does not compile.",
        "That is deliberate. Data that cannot change is safe to pass around and share: nobody can alter it behind your back.",
      ],
      callout: { kind: "key", text: "Immutable: fixed after creation. You do not change a record, you make a new one." },
      code: cs(FIXED, { line: 2, errors: [{ line: 2, message: "Init-only property or indexer 'Money.Amount' can only be assigned in an object initializer, or on 'this' or 'base' in an instance constructor or an 'init' accessor." }] }),
    },
    {
      short: "with",
      kind: "solution",
      title: "with: a copy with one thing different",
      body: [
        "`price with { Amount = 4 }` makes a new record: everything copied from `price`, except what you list.",
        "`price` is untouched. There are now two records, and you have the old value and the new one side by side.",
      ],
      changes: [{ sign: "+", text: "sale: a new record" }, { sign: "~", text: "price is unchanged" }],
      code: cs(WITH, {
        line: 2,
        variables: [{ name: "price", value: "→ #1" }, { name: "sale", value: "→ #2", changed: true }],
        objects: [{ id: "#1", value: "Money 5 USD" }, { id: "#2", value: "Money 4 USD", changed: true }],
        output: ["Money { Amount = 5, Currency = USD }", "Money { Amount = 4, Currency = USD }"],
      }),
    },
    {
      short: "Take apart",
      kind: "technique",
      title: "Taking a record apart",
      body: [
        "A record written this way can be split back into its parts in one line. `var (amount, currency) = price;` makes two variables from it, in the order the properties were declared.",
        "It is handy when a method returns a record and you only want its values.",
      ],
      code: cs(APART, { line: 2, variables: [{ name: "price", value: "→ #1" }, { name: "amount", value: "5", changed: true }, { name: "currency", value: '"USD"', changed: true }], objects: [{ id: "#1", value: "Money 5 USD" }], output: ["5 USD"] }),
    },
    {
      short: "Which one",
      kind: "technique",
      title: "Record or class?",
      body: [
        "A record is still a reference type: `b = a` shares one object, as line 3 shows. What changed is what equal means.",
        "Use a record for data that is defined by its values: an amount, an address, a request or response sent over an API. Use a class for things with an identity and behaviour: a customer, an order, a service.",
      ],
      callout: { kind: "know", text: "record struct gives you the same features on a value type, for small data such as a point or a date range." },
      code: cs(STILL, { line: [3, 4], variables: [{ name: "a", value: "→ #1" }, { name: "b", value: "→ #1" }], objects: [{ id: "#1", value: "Money 5 USD" }], output: ["True", "True"] }),
    },
    {
      short: "Try it",
      kind: "try",
      title: "Your turn: add two amounts",
      body: [
        "Write `Add`. It takes two `Money` records and returns a new one with the amounts added. Neither of the two it was given may change.",
        "Adding dollars to euros makes no sense, so when the currencies differ it must throw an `InvalidOperationException`.",
      ],
      exercise: {
        language: "csharp",
        task: ["Finish Add so that it returns a new Money with the two amounts added, and throws InvalidOperationException when the currencies are different."],
        starter: `Money Add(Money a, Money b)
{
    throw new NotImplementedException();
}

record Money(decimal Amount, string Currency);`,
        harness: `var five = new Money(5, "USD");
Check("5 USD + 3 USD is 8 USD", () => Add(five, new Money(3, "USD")), new Money(8, "USD"));
Check("The first amount is not changed", () => { Add(five, new Money(3, "USD")); return five.Amount; }, 5m);
Check("USD + EUR throws", () => Add(five, new Money(1, "EUR")), "threw InvalidOperationException");`,
        tests: [],
        solution: `Money Add(Money a, Money b)
{
    if (a.Currency != b.Currency)
        throw new InvalidOperationException("Different currencies");
    return a with { Amount = a.Amount + b.Amount };
}

record Money(decimal Amount, string Currency);`,
      },
      code: cs(WITH),
    },
    {
      short: "Recap",
      kind: "recap",
      title: "Recap",
      body: [
        "A class is equal only to itself. A record is equal to any record with the same contents, prints readably, and cannot be changed after it is made.",
        "To change one, make a copy with `with`. Reach for a record whenever the thing is just data.",
      ],
      code: cs(WITH, { variables: [{ name: "price", value: "→ #1" }, { name: "sale", value: "→ #2" }], objects: [{ id: "#1", value: "Money 5 USD" }, { id: "#2", value: "Money 4 USD" }], output: ["Money { Amount = 5, Currency = USD }", "Money { Amount = 4, Currency = USD }"] }),
    },
  ],
  quiz: [
    {
      question: "record Point(int X, int Y); What does new Point(1, 2) == new Point(1, 2) give?",
      options: ["False, because they are two objects", "True, because every property is equal", "A compile error", "It depends on the hash code"],
      answer: 1,
      why: "Records compare by value: two records of the same type are equal when all their properties are equal.",
    },
    {
      question: "var b = a with { Y = 9 }; What happens to a?",
      options: ["Nothing: b is a new record", "Its Y becomes 9", "It becomes null", "It is disposed"],
      answer: 0,
      why: "with copies the record and changes the listed properties on the copy. The original is left as it was.",
    },
    {
      question: "Which is the better fit for a record?",
      options: ["A service that sends emails", "A Customer that is loaded, changed and saved over time", "A database connection", "An Address made of street, city and postcode"],
      answer: 3,
      why: "An address is defined entirely by its values. The others have identity, behaviour or a lifetime, which is what classes are for.",
    },
  ],
};
