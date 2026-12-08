import type { StepLesson } from "../course";
import { pictures } from "./helper";

const run = pictures("bubble-sort");
const sorted = pictures("bubble-sort", { list: "1, 2, 4, 5, 8" });

export const bubbleSort: StepLesson = {
  slug: "dsa-bubble-sort",
  module: "dsa-sorting",
  title: "Bubble sort: your first sorting algorithm",
  summary: "Sort a list by swapping neighbours that are in the wrong order. Watch the biggest number bubble to the end, and count what it costs.",
  minutes: 12,
  level: "Beginner",
  learn: [
    { text: "How comparing and swapping neighbours sorts a list", atStep: 3 },
    { text: "Why each pass can stop one cell earlier", atStep: 6 },
    { text: "How the sort notices it has finished early", atStep: 7 },
    { text: "Why bubble sort is too slow for big lists", atStep: 8 },
  ],
  steps: [
    {
      short: "The problem",
      kind: "problem",
      title: "Five numbers in the wrong order",
      body: [
        "A computer cannot glance at a list and see the order as you can. It can do two small things: compare two numbers, and swap two numbers.",
        "Bubble sort uses the simplest rule there is. Walk along the list, and wherever two neighbours are in the wrong order, swap them.",
      ],
      predict: {
        question: "After one walk from left to right, swapping wrong neighbours, what is certain?",
        options: ["The smallest number is first", "The biggest number is last", "The whole list is sorted", "Nothing is certain"],
        answer: 1,
        why: "Once the walk reaches the biggest number, it wins every comparison and is carried all the way to the end.",
      },
      code: run.at("pass"),
    },
    {
      short: "Compare",
      kind: "technique",
      title: "Compare two neighbours",
      body: [
        "`i` is 0, so the program compares position 0 with position 1: 5 and 2.",
        "5 is bigger than 2 and stands to its left. In a sorted list the smaller one comes first, so these two are the wrong way round.",
      ],
      changes: [{ sign: "+", text: "Comparing 5 and 2" }],
      code: run.at("compare"),
    },
    {
      short: "Swap",
      kind: "technique",
      title: "Wrong order: swap them",
      body: [
        "The two change places. 5 has moved one cell to the right, and `swapped` is now true: this pass changed something.",
        "The walk then moves on one cell and compares the next two neighbours. 5 meets 8, and those are already in order, so nothing happens.",
      ],
      changes: [{ sign: "~", text: "5 and 2 change places" }, { sign: "~", text: "swapped: false → true" }],
      code: run.at("swap"),
    },
    {
      short: "Carry on",
      kind: "technique",
      title: "The biggest one keeps winning",
      body: [
        "Now the walk has reached 8, the biggest number. It is bigger than 1, so they swap. It is bigger than 4, so they swap again.",
        "Whatever the walk meets after it has the biggest number, the biggest number wins and moves on.",
      ],
      changes: [{ sign: "~", text: "8 swaps past 1, then past 4" }],
      code: run.at("swap", 2),
    },
    {
      short: "One settled",
      kind: "solution",
      title: "8 has bubbled to the end",
      body: [
        "The first pass is over. The list is not sorted yet, but one thing is certain: the biggest number is in its final place.",
        "That is where the name comes from. Big numbers rise to the end like bubbles in water.",
      ],
      callout: { kind: "key", text: "Every pass puts one more number in its final place: the biggest of those still unsettled." },
      changes: [{ sign: "+", text: "Position 4 is finished" }],
      code: run.at("settled"),
    },
    {
      short: "Next pass",
      kind: "technique",
      title: "The next pass stops one cell short",
      body: [
        "8 will never move again, so there is no point comparing anything with it. `end` drops from 4 to 3 and the next pass only walks positions 0 to 3.",
        "Each pass is one comparison shorter than the one before: 4, then 3, then 2, then 1.",
      ],
      changes: [{ sign: "~", text: "end: 4 → 3" }],
      code: run.at("pass", 1),
    },
    {
      short: "Done early",
      kind: "technique",
      title: "A pass with no swaps means it is sorted",
      body: [
        "Here the same program is given a list that is already in order. It walks once, compares four pairs, and swaps nothing.",
        "If no neighbours are in the wrong order, the list is sorted. `swapped` is still false, so the program stops instead of doing three more useless passes.",
      ],
      code: sorted.at("early"),
    },
    {
      short: "The cost",
      kind: "technique",
      title: "What it costs",
      body: [
        "Five numbers took 10 comparisons: 4 + 3 + 2 + 1. For n numbers it is about n² ÷ 2. A thousand numbers need about 500,000 comparisons; a million need 500 billion.",
        "This is written O(n²). Good sorts, like the one behind `sort()` in your language, need about n × log n: 20 million steps for a million numbers.",
      ],
      callout: { kind: "know", text: "Nobody ships bubble sort. It is taught because it shows the two moves every sort is made of, compare and swap, and what O(n²) feels like." },
      code: run.last,
    },
    {
      short: "Watch it",
      kind: "try",
      title: "Watch the numbers bubble up",
      body: [
        "Play it and keep your eye on the tallest bar. Then give it your own numbers.",
        "Try a list in reverse order, such as 8, 6, 4, 2, which is the worst case. Then try one already sorted, and compare the counts of comparisons.",
      ],
      simulation: "algo_bubble_sort",
      code: run.whole,
    },
    {
      short: "Your turn",
      kind: "try",
      title: "Your turn: biggest first",
      body: [
        "Write `sortBiggestFirst`. It returns a new list with the biggest number first, and leaves the list it was given untouched.",
        "Write the two loops yourself rather than calling `sort()`. Only one character of the comparison needs to differ from what you watched.",
      ],
      exercise: {
        task: ["Finish sortBiggestFirst(list): a new array, biggest number first. Do not change the array you are given, and do not call sort()."],
        starter: `function sortBiggestFirst(list) {
  const result = [...list]; // a copy, so the original is safe
  // bubble sort result, biggest first
  return result;
}`,
        tests: [
          { name: "[3, 1, 2] becomes [3, 2, 1]", expr: "sortBiggestFirst([3, 1, 2])", expected: [3, 2, 1] },
          { name: "[1, 2, 3, 4, 5] becomes [5, 4, 3, 2, 1]", expr: "sortBiggestFirst([1, 2, 3, 4, 5])", expected: [5, 4, 3, 2, 1] },
          { name: "Repeats stay: [5, 1, 5] becomes [5, 5, 1]", expr: "sortBiggestFirst([5, 1, 5])", expected: [5, 5, 1] },
          { name: "An empty list stays empty", expr: "sortBiggestFirst([])", expected: [] },
          { name: "The list given is not changed", expr: "(() => { const a = [1, 3, 2]; sortBiggestFirst(a); return a; })()", expected: [1, 3, 2] },
          { name: "It does not call sort()", expr: 'sortBiggestFirst.toString().includes(".sort(")', expected: false },
        ],
        solution: `function sortBiggestFirst(list) {
  const result = [...list]; // a copy, so the original is safe
  for (let end = result.length - 1; end > 0; end--) {
    let swapped = false;
    for (let i = 0; i < end; i++) {
      if (result[i] < result[i + 1]) { // smaller on the left: wrong
        [result[i], result[i + 1]] = [result[i + 1], result[i]];
        swapped = true;
      }
    }
    if (!swapped) break;
  }
  return result;
}`,
      },
      code: run.whole,
    },
    {
      short: "Recap",
      kind: "recap",
      title: "Bubble sort, and why to move on from it",
      body: [
        "Walk the list, swapping neighbours that are in the wrong order. Each pass settles the biggest number left, so each pass is one shorter. A pass with no swaps means it is done.",
        "It costs about n² ÷ 2 comparisons, which is fine for ten items and hopeless for a million. The sorting lessons that follow get that down to n × log n.",
      ],
      code: run.last,
    },
  ],
  quiz: [
    {
      question: "After the first full pass of bubble sort, what do you know for certain?",
      options: ["The list is sorted", "The smallest number is first", "The biggest number is last", "Half of the list is sorted"],
      answer: 2,
      why: "The biggest number wins every comparison it is in, so one pass carries it to the end.",
    },
    {
      question: "A pass finishes and swapped is still false. What does that mean?",
      options: ["The list is sorted, so stop", "The pass must be run again", "The list is empty", "There was an error"],
      answer: 0,
      why: "No two neighbours were in the wrong order, and a list where every neighbouring pair is in order is sorted.",
    },
    {
      question: "A list becomes ten times longer. Roughly how much more work does bubble sort do?",
      options: ["Ten times", "Twenty times", "A hundred times", "A thousand times"],
      answer: 2,
      why: "The work grows with n × n. Ten times the numbers is ten times ten: a hundred times the comparisons.",
    },
  ],
};
