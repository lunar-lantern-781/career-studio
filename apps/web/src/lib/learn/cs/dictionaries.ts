import type { StepLesson } from "../course";
import { cs } from "./helper";

const SCAN = `var users = new List<(int Id, string Name)>
{
    (1, "Ada"), (2, "Bob"), (3, "Cy"),
};
var found = users.First(u => u.Id == 3);
Console.WriteLine(found.Name);`;

const LOOKUP = `var users = new Dictionary<int, string>
{
    [1] = "Ada", [2] = "Bob", [3] = "Cy",
};
Console.WriteLine(users[3]);`;

const MISSING = `var users = new Dictionary<int, string> { [1] = "Ada" };
Console.WriteLine(users[7]);`;

const TRYGET = `var users = new Dictionary<int, string> { [1] = "Ada" };
if (users.TryGetValue(7, out var name))
    Console.WriteLine(name);
else
    Console.WriteLine("No user 7");`;

const WRITE = `var users = new Dictionary<int, string> { [1] = "Ada" };
users[1] = "Ada L.";
users[2] = "Bob";
Console.WriteLine(users.Count);
users.Add(2, "Bobby");`;

const COUNTING = `string[] words = { "a", "b", "a", "c", "a" };
var counts = new Dictionary<string, int>();
foreach (var w in words)
{
    counts[w] = counts.GetValueOrDefault(w) + 1;
}
Console.WriteLine($"{counts["a"]} {counts["b"]}");`;

const LOOPING = `var stock = new Dictionary<string, int>
{
    ["pen"] = 4, ["ink"] = 0,
};
foreach (var (item, count) in stock)
    Console.WriteLine($"{item}: {count}");
Console.WriteLine(stock.ContainsKey("cap"));`;

export const dictionaries: StepLesson = {
  slug: "cs-dictionaries",
  module: "cs-linq",
  title: "Dictionaries: find it by its key",
  summary: "The collection for looking things up: why it is fast, what happens when the key is missing, and the everyday patterns built on it.",
  minutes: 9,
  level: "Beginner",
  learn: [
    { text: "Why a dictionary finds an item without searching", atStep: 3 },
    { text: "What a missing key does, and TryGetValue", atStep: 5 },
    { text: "The difference between setting a key and adding one", atStep: 6 },
    { text: "Counting things with a dictionary", atStep: 7 },
  ],
  steps: [
    {
      short: "Searching",
      kind: "problem",
      title: "Finding user 3 in a list",
      body: [
        "To find a user by id in a list, `First` looks at each item in turn until one matches. With three users that is nothing.",
        "With a million users, the last one takes a million looks. Do that lookup inside a loop and the program crawls.",
      ],
      callout: { kind: "watch", text: "A search through a list takes longer the more items there are. Inside another loop, that multiplies." },
      code: cs(SCAN, { line: 5, variables: [{ name: "users", value: "3 items" }, { name: "found", value: "(3, Cy)", changed: true }], output: ["Cy"] }),
    },
    {
      short: "By key",
      kind: "solution",
      title: "A dictionary goes straight to it",
      body: [
        "A `Dictionary<int, string>` stores pairs: a key and its value. `users[3]` asks for the value under key 3 and gets it directly, without looking at the others.",
        "It takes about the same time whether there are three entries or three million.",
      ],
      changes: [{ sign: "~", text: "List → Dictionary<int, string>" }, { sign: "~", text: "No searching" }],
      code: cs(LOOKUP, { line: 5, variables: [{ name: "users", value: "1: Ada, 2: Bob, 3: Cy", changed: true }], output: ["Cy"] }),
    },
    {
      short: "How",
      kind: "technique",
      title: "How it finds the key so fast",
      body: [
        "Each key is turned into a number, its hash code, and that number says which slot the pair lives in. Looking up a key computes the same number and goes to that slot.",
        "That is why keys must be things that compare by value and do not change: numbers, strings, records. And why there is exactly one value for each key.",
      ],
      callout: { kind: "key", text: "Dictionary: one value per key, found by computing where it is, not by searching." },
      code: cs(LOOKUP, { line: 5, variables: [{ name: "users", value: "1: Ada, 2: Bob, 3: Cy" }], output: ["Cy"] }),
    },
    {
      short: "Not there",
      kind: "problem",
      title: "Asking for a key that is not there",
      body: [
        "This dictionary has one user, with key 1. Line 2 asks for key 7.",
        "A list search that finds nothing has its own ways of telling you. What does a dictionary do?",
      ],
      predict: {
        question: "What does line 2 do?",
        options: ["Prints an empty line", "Prints null", "Throws a KeyNotFoundException", "Adds key 7 with an empty name"],
        answer: 2,
        why: "The indexer insists the key exists. When it does not, it throws rather than hand back something that looks like a real value.",
      },
      code: cs(MISSING),
    },
    {
      short: "TryGetValue",
      kind: "solution",
      title: "TryGetValue: ask and fetch in one go",
      body: [
        "`users[7]` threw `KeyNotFoundException`. When a key may be missing, use `TryGetValue`: it returns true or false, and puts the value in `name` when it is there.",
        "It looks the key up once. Checking `ContainsKey` and then reading the value looks it up twice.",
      ],
      callout: { kind: "key", text: "Use the indexer when the key must be there. Use TryGetValue when it might not be." },
      code: cs(TRYGET, { line: [2, 5], variables: [{ name: "users", value: "1: Ada" }, { name: "name", value: "null" }], output: ["No user 7"] }),
    },
    {
      short: "Set or Add",
      kind: "technique",
      title: "Setting replaces; Add refuses",
      body: [
        "`users[1] = ...` sets the value for key 1, replacing what was there. `users[2] = ...` creates key 2, because it did not exist. Two entries.",
        "`Add` is stricter: it is only for new keys. Key 2 exists now, so line 5 throws. Choose `Add` when a duplicate would be a bug you want to hear about.",
      ],
      callout: { kind: "watch", text: "Add throws on a key that already exists. The indexer quietly overwrites." },
      code: cs(WRITE, {
        line: 5,
        variables: [{ name: "users", value: "1: Ada L., 2: Bob", changed: true }],
        output: ["2", "System.ArgumentException: An item with the same key has already been added. Key: 2"],
      }),
    },
    {
      short: "Counting",
      kind: "technique",
      title: "The counting pattern",
      body: [
        "To count how often each word appears, keep a dictionary from word to count. `GetValueOrDefault(w)` gives the count so far, or 0 if the word is new, with no exception.",
        "Add one and store it back. This few-line pattern counts votes, visits, errors by type, anything.",
      ],
      code: cs(COUNTING, { line: 5, variables: [{ name: "counts", value: "a: 3, b: 1, c: 1", changed: true }], output: ["3 1"] }),
    },
    {
      short: "Looping",
      kind: "technique",
      title: "Going through every pair",
      body: [
        "A `foreach` over a dictionary gives each pair, which you can split into key and value on the spot. `ContainsKey` answers whether a key exists without fetching anything.",
        "Do not rely on the order the pairs come out in. A dictionary promises fast lookup, not an order; use `OrderBy` if you need one.",
      ],
      callout: { kind: "know", text: "Need each value only once and in order? A list is fine. Need to find things by a key? A dictionary." },
      code: cs(LOOPING, { line: [5, 7], variables: [{ name: "stock", value: "pen: 4, ink: 0" }], output: ["pen: 4", "ink: 0", "False"] }),
    },
    {
      short: "Try it",
      kind: "try",
      title: "Your turn: count the votes",
      body: [
        "Write `CountVotes`. Given a list of names, one per vote, it returns a dictionary from each name to the number of votes it got.",
        "This is the counting pattern from two steps back. Capitals should not matter: \"Ada\" and \"ada\" are the same person.",
      ],
      exercise: {
        language: "csharp",
        task: ["Finish CountVotes so that it returns how many times each name appears. Treat names that differ only in capitals as the same, and use the lower-case name as the key."],
        starter: `Dictionary<string, int> CountVotes(string[] votes)
{
    var counts = new Dictionary<string, int>();
    // add one for each vote
    return counts;
}`,
        harness: `var votes = new[] { "Ada", "bob", "ada", "Cy", "ADA" };
Check("ada has 3 votes", () => CountVotes(votes)["ada"], 3);
Check("bob has 1 vote", () => CountVotes(votes)["bob"], 1);
Check("There are 3 different names", () => CountVotes(votes).Count, 3);
Check("No votes gives an empty dictionary", () => CountVotes(new string[0]).Count, 0);`,
        tests: [],
        solution: `Dictionary<string, int> CountVotes(string[] votes)
{
    var counts = new Dictionary<string, int>();
    foreach (var vote in votes)
    {
        var name = vote.ToLower();
        counts[name] = counts.GetValueOrDefault(name) + 1;
    }
    return counts;
}`,
      },
      code: cs(COUNTING),
    },
    {
      short: "Recap",
      kind: "recap",
      title: "Recap",
      body: [
        "A dictionary holds one value per key and finds it without searching. Reading a missing key with the indexer throws; `TryGetValue` and `GetValueOrDefault` do not.",
        "Setting with the indexer overwrites, `Add` refuses duplicates, and the order of the pairs is not something to depend on.",
      ],
      code: cs(LOOKUP, { variables: [{ name: "users", value: "1: Ada, 2: Bob, 3: Cy" }], output: ["Cy"] }),
    },
  ],
  quiz: [
    {
      question: "var d = new Dictionary<string, int>(); What does d[\"x\"] do when \"x\" was never added?",
      options: ["Returns 0", "Throws KeyNotFoundException", "Returns null", "Adds \"x\" with 0"],
      answer: 1,
      why: "Reading through the indexer requires the key to exist. Use TryGetValue or GetValueOrDefault when it may not.",
    },
    {
      question: "d[\"x\"] = 1; d[\"x\"] = 2; What is in the dictionary?",
      options: ["Two entries for \"x\"", "It throws on the second line", "One entry: \"x\" with 1", "One entry: \"x\" with 2"],
      answer: 3,
      why: "Setting through the indexer replaces the value for an existing key. A dictionary never holds the same key twice.",
    },
    {
      question: "Why is looking up a key in a dictionary fast even with millions of entries?",
      options: ["The key's hash code says where the entry is, so nothing is searched", "The entries are kept sorted", "It searches from both ends", "It keeps the most recent entries first"],
      answer: 0,
      why: "The dictionary computes the slot from the key. The number of other entries hardly matters.",
    },
  ],
};
