import type { StepLesson } from "../course";
import { pictures } from "./helper";

const found = pictures("binary-search");
const missing = pictures("binary-search", { target: "10" });

export const binarySearch: StepLesson = {
  slug: "dsa-binary-search",
  module: "dsa-search",
  title: "Binary search: halve it every time",
  summary: "Find one number among a million in twenty looks, by throwing away half of what is left at every step. Watch the pointers close in.",
  minutes: 12,
  level: "Beginner",
  learn: [
    { text: "Why a sorted list lets you skip most of it", atStep: 4 },
    { text: "What lo, hi and mid are for, and how they move", atStep: 5 },
    { text: "How the search knows a number is not there", atStep: 7 },
    { text: "Why a million items take about twenty steps", atStep: 8 },
  ],
  steps: [
    {
      short: "The problem",
      kind: "problem",
      title: "Find 30 without looking at everything",
      body: [
        "Seven numbers, in order. Is 30 among them, and where? You could look at each cell from the left. That is fine for seven. For a million it is a million looks.",
        "The numbers are sorted, and that is a gift. Looking at one cell tells you something about all the others.",
      ],
      predict: {
        question: "A sorted list has 1,000,000 numbers. At most how many does binary search look at?",
        options: ["About 20", "About 1,000", "About 500,000", "All 1,000,000"],
        answer: 0,
        why: "Each look throws away half of what is left, and a million can only be halved about twenty times before one cell remains.",
      },
      code: found.whole,
    },
    {
      short: "lo and hi",
      kind: "technique",
      title: "Mark out where the answer could be",
      body: [
        "Two pointers fence in the part of the list still worth searching. `lo` is the first cell of it and `hi` is the last.",
        "At the start nothing has been ruled out, so `lo` is 0 and `hi` is the last position, 6.",
      ],
      changes: [{ sign: "+", text: "lo at position 0" }, { sign: "+", text: "hi at position 6" }],
      code: found.at("init"),
    },
    {
      short: "The middle",
      kind: "technique",
      title: "Look at the middle cell",
      body: [
        "`mid` is halfway between `lo` and `hi`: position 3, which holds 17. This is the only cell the program reads in this round.",
        "Compare it with the target, 30. Three things can happen: it is the target, it is too small, or it is too big.",
      ],
      changes: [{ sign: "+", text: "mid at position 3 (17)" }],
      code: found.at("mid"),
    },
    {
      short: "Throw half",
      kind: "technique",
      title: "17 is too small, so is everything left of it",
      body: [
        "17 is less than 30. Because the list is sorted, every cell to the left of 17 is smaller still. None of them can be 30.",
        "So four cells are ruled out by one look. `lo` jumps to just past the middle: position 4.",
      ],
      callout: { kind: "key", text: "One comparison rules out half of what is left. That is the whole trick." },
      changes: [{ sign: "~", text: "lo: 0 → 4" }, { sign: "-", text: "Positions 0 to 3 ruled out" }],
      code: found.at("right"),
    },
    {
      short: "Again",
      kind: "technique",
      title: "Do the same on what is left",
      body: [
        "Three cells remain, positions 4 to 6. Their middle is position 5.",
        "The loop does not care that the list got smaller. It is the same question on a smaller list: look at the middle, then keep one side.",
      ],
      changes: [{ sign: "~", text: "mid: 3 → 5 (30)" }],
      code: found.at("mid", 1),
    },
    {
      short: "Found",
      kind: "solution",
      title: "Found, after two looks",
      body: [
        "Position 5 holds 30. The function returns 5, the position, so the caller knows where it is as well as that it is there.",
        "Seven cells, two looks. Reading from the left would have taken six.",
      ],
      code: found.at("found"),
    },
    {
      short: "Not there",
      kind: "technique",
      title: "When the number is not there",
      body: [
        "Search the same list for 10. Each look still throws away half: first the right side, then the left, then the last cell.",
        "Now `lo` (2) has passed `hi` (1). The fenced-in part is empty: there is nowhere left for 10 to be. The loop ends and the function returns -1.",
      ],
      callout: { kind: "watch", text: "The loop condition is `lo <= hi`, not `lo < hi`. With `<` a part that is one cell wide is never looked at, and the search misses numbers that are there." },
      code: missing.at("missing"),
    },
    {
      short: "The cost",
      kind: "technique",
      title: "Why a million takes twenty looks",
      body: [
        "Each look halves what is left: 1,000,000, then 500,000, then 250,000. After about 20 halvings one cell remains. Doubling the list adds one look.",
        "This is written O(log n), said \"log n\". Reading every cell is O(n). For a million items that is 20 steps against 1,000,000.",
      ],
      callout: { kind: "watch", text: "It only works on a sorted list. On an unsorted one, looking at the middle tells you nothing about either side." },
      code: found.at("found"),
    },
    {
      short: "Watch it",
      kind: "try",
      title: "Watch it run, on your own numbers",
      body: [
        "Press Play, or use Step to go at your own pace. Then type your own numbers and a number to find.",
        "Try a target smaller than everything, one bigger than everything, and one that sits between two cells. Count the looks each time.",
      ],
      simulation: "algo_binary_search",
      code: found.whole,
    },
    {
      short: "Your turn",
      kind: "try",
      title: "Your turn: where would it go?",
      body: [
        "Write `firstAtLeast`. It returns the position of the first number that is `n` or more. If every number is smaller, it returns the length of the list.",
        "This is binary search with one change: when the middle is big enough you do not stop, you keep looking to its left for an earlier one.",
      ],
      exercise: {
        task: ["Finish firstAtLeast(list, n) for a sorted list: the position of the first number that is n or more, or list.length when there is none. Do it by halving, not by reading every cell."],
        starter: `function firstAtLeast(list, n) {
  let lo = 0;
  let hi = list.length; // one past the end
  // while there is something left, look at the middle
  return lo;
}`,
        tests: [
          { name: "In [1, 3, 5, 7], the first number that is 4 or more is at 2", expr: "firstAtLeast([1, 3, 5, 7], 4)", expected: 2 },
          { name: "A number that is there: 5 is at 2", expr: "firstAtLeast([1, 3, 5, 7], 5)", expected: 2 },
          { name: "Everything is big enough: 0", expr: "firstAtLeast([1, 3, 5, 7], 0)", expected: 0 },
          { name: "Nothing is big enough: the length, 4", expr: "firstAtLeast([1, 3, 5, 7], 9)", expected: 4 },
          { name: "With repeats, the first of them", expr: "firstAtLeast([2, 4, 4, 4, 9], 4)", expected: 1 },
          { name: "An empty list gives 0", expr: "firstAtLeast([], 3)", expected: 0 },
        ],
        solution: `function firstAtLeast(list, n) {
  let lo = 0;
  let hi = list.length; // one past the end
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (list[mid] < n) lo = mid + 1; // too small: look right
    else hi = mid;                   // big enough: keep it, look left
  }
  return lo;
}`,
      },
      code: found.whole,
    },
    {
      short: "Recap",
      kind: "recap",
      title: "Binary search in four lines",
      body: [
        "Keep two pointers around the part still worth searching. Look at the middle. Throw away the half that cannot hold the answer. Stop when you find it or nothing is left.",
        "The list must be sorted. The cost is about 20 looks for a million items, and one more each time the list doubles.",
      ],
      code: found.at("found"),
    },
  ],
  quiz: [
    {
      question: "What must be true of the list before binary search can be used?",
      options: ["It has an odd number of items", "It is sorted", "It has no repeated values", "It holds only numbers"],
      answer: 1,
      why: "Ruling out a whole half after one look only works if everything on one side is smaller and everything on the other is bigger.",
    },
    {
      question: "The middle cell holds 17 and the target is 30. What happens next?",
      options: ["hi moves to mid - 1", "The search returns -1", "lo moves to mid + 1", "mid moves one cell right"],
      answer: 2,
      why: "17 is too small, so it and everything to its left are ruled out. The search carries on from the cell after the middle.",
    },
    {
      question: "A sorted list grows from 1,000 items to 2,000. How many more looks does binary search need at most?",
      options: ["One more", "Twice as many", "1,000 more", "No more"],
      answer: 0,
      why: "The first look halves 2,000 back to 1,000. Doubling the list adds a single step.",
    },
  ],
};
