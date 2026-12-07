import type { CodeScene, StepLesson } from "../course";

const cs = (code: string, rest: Omit<CodeScene, "code" | "language"> = {}): CodeScene => ({ code, language: "C#", ...rest });

const STRUCT = `var a = new Point { X = 1 };
var b = a;
b.X = 9;
Console.WriteLine(a.X);

struct Point { public int X; }`;

const CLASS = `var a = new Point { X = 1 };
var b = a;
b.X = 9;
Console.WriteLine(a.X);

class Point { public int X; }`;

const WHICH = `int x = 5;
int y = x;
y = 6;
int[] first = { 1, 2 };
int[] second = first;
second[0] = 99;
Console.WriteLine($"{x} {first[0]}");`;

const METHOD = `var cart = new Cart();
int total = 0;
Add(cart, total);
Console.WriteLine($"{cart.Items} {total}");

void Add(Cart c, int t) { c.Items++; t++; }

class Cart { public int Items; }`;

const STRING = `string s = "ada";
string t = s;
t = t.ToUpper();
Console.WriteLine($"{s} {t}");`;

const NULL = `Cart? cart = null;
Console.WriteLine(cart.Items);

class Cart { public int Items { get; set; } }`;

export const valueAndReferenceTypes: StepLesson = {
  slug: "cs-value-and-reference-types",
  module: "cs-types",
  title: "Value types and reference types",
  summary: "Why changing a copy sometimes changes the original: what struct and class each put in a variable.",
  minutes: 10,
  level: "Beginner",
  learn: [
    { text: "A struct is copied; a class is shared", atStep: 4 },
    { text: "Which built-in types are values and which are references", atStep: 5 },
    { text: "What a method can and cannot change in what it is given", atStep: 6 },
    { text: "Why only a reference can be null", atStep: 8 },
  ],
  steps: [
    {
      short: "A copy?",
      kind: "problem",
      title: "b is made from a, then changed",
      body: [
        "`Point` is a `struct` with one field. We make `a`, assign it to `b`, change `b.X`, and print `a.X`.",
        "Decide what is printed. Then we will change one word and ask again.",
      ],
      predict: {
        question: "What does line 4 print?",
        options: ["1", "9", "0", "It does not compile"],
        answer: 0,
        why: "A struct is a value type: b = a copied the whole point. b is a separate point, so changing it leaves a alone.",
      },
      code: cs(STRUCT),
    },
    {
      short: "struct",
      kind: "technique",
      title: "A struct lives in the variable",
      body: [
        "A `struct` is a value type. The variable holds the data itself, all of it. `b = a` copies that data, field by field.",
        "After line 3 there are two points. `a.X` is still 1, and that is what is printed.",
      ],
      callout: { kind: "key", text: "Value type: the variable is the value. Assigning it makes a full copy." },
      changes: [{ sign: "~", text: "b.X: 1 → 9" }, { sign: "~", text: "a.X stays 1" }],
      code: cs(STRUCT, { line: [2, 3], variables: [{ name: "a", value: "Point { X = 1 }" }, { name: "b", value: "Point { X = 9 }", changed: true }], output: ["1"] }),
    },
    {
      short: "One word",
      kind: "problem",
      title: "Change struct to class",
      body: [
        "The only difference is the last line: `class` where it said `struct`. The four lines above are the same.",
        "Now it prints 9. Changing `b` changed `a`.",
      ],
      changes: [{ sign: "~", text: "struct → class" }, { sign: "~", text: "Printed: 1 → 9" }],
      code: cs(CLASS, { line: 6, output: ["9"] }),
    },
    {
      short: "class",
      kind: "technique",
      title: "A class lives elsewhere; the variable points at it",
      body: [
        "A `class` is a reference type. `new Point` creates the object on the heap, and `a` holds a reference to it: where it is, not what it is.",
        "`b = a` copies the reference. Two variables, one object. Changing it through `b` is seen through `a`.",
      ],
      callout: { kind: "key", text: "Reference type: the variable holds a reference. Assigning it copies the reference, never the object." },
      changes: [{ sign: "+", text: "One object, #1" }, { sign: "~", text: "a and b both point at it" }],
      code: cs(CLASS, {
        line: [2, 3],
        variables: [{ name: "a", value: "→ #1" }, { name: "b", value: "→ #1", changed: true }],
        objects: [{ id: "#1", value: "Point { X = 9 }", changed: true }],
        output: ["9"],
      }),
    },
    {
      short: "Which is which",
      kind: "technique",
      title: "The types you use every day",
      body: [
        "Values: `int`, `double`, `bool`, `decimal`, `DateTime`, every `enum` and every `struct`. References: every `class`, arrays, `List<T>`, `string`.",
        "So `y = x` copies the number and `x` stays 5. But `second = first` copies a reference to one array, and writing through `second` changes what `first` sees.",
      ],
      callout: { kind: "watch", text: "An array of ints is still a reference type. It is the array that is shared, whatever it holds." },
      code: cs(WHICH, {
        line: [3, 6],
        variables: [{ name: "x", value: "5" }, { name: "y", value: "6", changed: true }, { name: "first", value: "→ #1" }, { name: "second", value: "→ #1" }],
        objects: [{ id: "#1", value: "int[] { 99, 2 }", changed: true }],
        output: ["5 99"],
      }),
    },
    {
      short: "Methods",
      kind: "technique",
      title: "The same rule when you call a method",
      body: [
        "Passing an argument is an assignment. `Add` receives a copy of the reference in `cart`, so `c.Items++` changes the caller's cart. It receives a copy of the number in `total`, so `t++` changes only its own copy.",
        "The cart has 1 item; `total` is still 0.",
      ],
      callout: { kind: "know", text: "To let a method change the caller's variable itself, C# has ref and out. They are rarely needed." },
      code: cs(METHOD, {
        line: [3, 6],
        variables: [{ name: "cart", value: "→ #1" }, { name: "total", value: "0" }, { name: "c", value: "→ #1", scope: "in Add" }, { name: "t", value: "1", changed: true, scope: "in Add" }],
        objects: [{ id: "#1", value: "Cart { Items = 1 }", changed: true }],
        stack: ["(program)", "Add(cart, total)"],
        output: ["1 0"],
      }),
    },
    {
      short: "string",
      kind: "technique",
      title: "string is a reference type that acts like a value",
      body: [
        "`string` is a class, so `t = s` copies a reference. But a string can never be changed once made: `ToUpper` builds a new string and `t` is pointed at that.",
        "`s` still points at the original. Because nothing can alter a string, sharing one is harmless.",
      ],
      callout: { kind: "key", text: "Strings are immutable. Every method that seems to change one returns a new string." },
      code: cs(STRING, {
        line: 3,
        variables: [{ name: "s", value: "→ #1" }, { name: "t", value: "→ #2", changed: true }],
        objects: [{ id: "#1", value: '"ada"' }, { id: "#2", value: '"ADA"', changed: true }],
        output: ["ada ADA"],
      }),
    },
    {
      short: "null",
      kind: "problem",
      title: "A reference can point at nothing",
      body: [
        "A reference may be `null`: it points at no object. Line 2 follows it anyway and the program stops with the best-known error in C#.",
        "The `?` in `Cart?` says: this may be null. The compiler then warns on line 2 before you run it. An `int` can never be null; there is always a number in it.",
      ],
      callout: { kind: "watch", text: "Treat the null warnings as errors. Check for null, or use cart?.Items, before following a reference that may be empty." },
      code: cs(NULL, {
        line: 2,
        variables: [{ name: "cart", value: "null", changed: true }],
        warnings: [{ line: 2, message: "Dereference of a possibly null reference." }],
        output: ["System.NullReferenceException: Object reference not set to an instance of an object."],
      }),
    },
    {
      short: "Recap",
      kind: "recap",
      title: "Recap",
      body: [
        "A `struct` (and `int`, `bool`, `DateTime`) is a value: assigning or passing it makes a copy. A `class` (and arrays, lists) is reached through a reference: assigning or passing it shares one object.",
        "Strings are references that cannot be changed, and only a reference can be `null`.",
      ],
      code: cs(CLASS, { variables: [{ name: "a", value: "→ #1" }, { name: "b", value: "→ #1" }], objects: [{ id: "#1", value: "Point { X = 9 }" }], output: ["9"] }),
    },
  ],
  quiz: [
    {
      question: "var a = new List<int> { 1 }; var b = a; b.Add(2); How many items does a have?",
      options: ["1", "2", "0", "It does not compile"],
      answer: 1,
      why: "List<T> is a class. a and b refer to the same list, so the item added through b is in the list a refers to.",
    },
    {
      question: "Which of these is a value type?",
      options: ["DateTime", "string", "int[]", "List<int>"],
      answer: 0,
      why: "DateTime is a struct. string, arrays and List<T> are classes, so they are reference types.",
    },
    {
      question: "void Reset(int n) { n = 0; } is called with Reset(count). What happens to count?",
      options: ["It becomes 0", "It becomes null", "Nothing: the method changed its own copy", "It throws"],
      answer: 2,
      why: "int is a value type, so the method received a copy. Assigning to the parameter does not touch the caller's variable.",
    },
  ],
};
