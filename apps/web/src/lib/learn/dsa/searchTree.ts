import type { StepLesson } from "../course";
import { pictures } from "./helper";

const run = pictures("bst");
const line = pictures("bst", { list: "1, 2, 3, 4", target: "4" });
const absent = pictures("bst", { target: "7" });

export const searchTree: StepLesson = {
  slug: "dsa-binary-search-tree",
  module: "dsa-trees",
  title: "Trees: data that branches",
  summary: "Watch numbers drop into a binary search tree one by one and find their place, then see a search skip most of the tree.",
  minutes: 12,
  level: "Beginner",
  learn: [
    { text: "What a tree is: a root, children, left and right", atStep: 2 },
    { text: "The one rule of a binary search tree: smaller left, bigger right", atStep: 3 },
    { text: "Why searching a tree skips most of it", atStep: 6 },
    { text: "How the order of adding can spoil a tree", atStep: 8 },
  ],
  steps: [
    {
      short: "The problem",
      kind: "problem",
      title: "Fast to search, and fast to add to",
      body: [
        "A sorted array is quick to search, as binary search showed. But add one number in the middle and everything after it has to shuffle along to make room.",
        "A tree keeps things in order without the shuffling. Each number sits in a box, and each box can have two boxes hanging under it.",
      ],
      predict: {
        question: "A tree holds 8 at the top. Where will 3 go?",
        options: ["Under 8, on the left", "Under 8, on the right", "Above 8, as the new top", "Anywhere that is free"],
        answer: 0,
        why: "The rule of a binary search tree: smaller numbers go to the left, bigger ones to the right.",
      },
      code: run.at("begin"),
    },
    {
      short: "The root",
      kind: "technique",
      title: "The first number becomes the root",
      body: [
        "The tree is empty, so there is nothing to compare 8 with. It becomes the root: the box at the top that everything else hangs from.",
        "Trees in programming are drawn upside down. The root is at the top and the tree grows downward.",
      ],
      changes: [{ sign: "+", text: "8 is the root" }],
      code: run.at("place"),
    },
    {
      short: "Smaller left",
      kind: "technique",
      title: "Smaller goes left, bigger goes right",
      body: [
        "Next comes 3. It starts at the root and asks one question: am I smaller or bigger than this box? 3 is smaller than 8, so it goes left.",
        "Nothing is on the left yet, so that is its place. Then 10 arrives, is bigger than 8, and goes right. 8 now has two children.",
      ],
      callout: { kind: "key", text: "Everything to the left of a box is smaller than it. Everything to the right is bigger. That holds at every box in the tree." },
      changes: [{ sign: "+", text: "3 is the left child of 8" }, { sign: "+", text: "10 is the right child of 8" }],
      code: run.at("place", 2),
    },
    {
      short: "Walk down",
      kind: "technique",
      title: "Keep asking until there is a free place",
      body: [
        "Now 6. It is smaller than 8, so it goes left and meets 3. The left place is taken, so it asks the same question again there.",
        "6 is bigger than 3, so it goes right of 3. That place is free. A new number always ends up at the bottom of the tree, as a leaf.",
      ],
      changes: [{ sign: "~", text: "6 compared with 8, then with 3" }],
      code: run.at("right", 1),
    },
    {
      short: "Built",
      kind: "solution",
      title: "Six numbers, three levels",
      body: [
        "All six are in. Nothing was shuffled along to make room: each number walked down, at most two boxes, and was hung where it belonged.",
        "The tree is three levels deep. That depth, not the number of boxes, is what decides how long a walk takes.",
      ],
      code: run.at("search"),
    },
    {
      short: "Search",
      kind: "technique",
      title: "Searching walks the same path",
      body: [
        "Look for 6. Start at the root. 6 is smaller than 8, so it can only be on the left: the whole right side, 10 and 14, is skipped without a look.",
        "At 3, 6 is bigger, so go right, and there it is. Three boxes looked at out of six. In a big tree the saving is enormous.",
      ],
      callout: { kind: "key", text: "Each step down throws away one whole side of the tree. This is binary search, with the halving built into the shape." },
      code: run.at("found"),
    },
    {
      short: "Not there",
      kind: "technique",
      title: "Running off the bottom means it is not there",
      body: [
        "Look for 7. Left of 8, right of 3, right of 6. But 6 has nothing on its right.",
        "That empty place is exactly where 7 would have been put. Since nothing is there, 7 is not in the tree, and the answer is false.",
      ],
      code: absent.at("missing"),
    },
    {
      short: "A bad tree",
      kind: "technique",
      title: "The order you add in shapes the tree",
      body: [
        "Add 1, 2, 3, 4 in that order. Each one is bigger than everything before it, so each goes right of the last. The tree is one long line.",
        "Finding 4 now means looking at every box, as slow as reading a list. Real libraries use trees that rebalance themselves so this cannot happen.",
      ],
      callout: { kind: "watch", text: "A balanced tree of a million boxes is about 20 levels deep. A lopsided one can be a million deep. Same data, same code." },
      code: line.at("found"),
    },
    {
      short: "Watch it",
      kind: "try",
      title: "Watch a tree grow from your numbers",
      body: [
        "Play it and watch each number walk down and settle. Then give it your own numbers.",
        "Try the same numbers in a different order and see the shape change. Put the middle number first for a well-balanced tree.",
      ],
      simulation: "algo_bst",
      code: run.whole,
    },
    {
      short: "Your turn",
      kind: "try",
      title: "Your turn: the smallest number",
      body: [
        "Write `smallest`. Given the root of a binary search tree, it returns the smallest value in it, or `null` for an empty tree.",
        "You do not need to look at every box. Think about where the rule sends small numbers, and keep walking that way until you cannot.",
      ],
      exercise: {
        task: ["Finish smallest(root): the smallest value in the tree, or null when the tree is empty. Each box is { value, left, right }, and a missing child is null."],
        starter: `function smallest(root) {
  if (root === null) return null;
  let node = root;
  // keep walking towards the small numbers
  return null;
}

// Makes a box, for trying things out.
const box = (value, left = null, right = null) => ({ value, left, right });`,
        tests: [
          { name: "In the lesson's tree it is 1", expr: "smallest(box(8, box(3, box(1), box(6)), box(10, null, box(14))))", expected: 1 },
          { name: "A single box is its own smallest", expr: "smallest(box(5))", expected: 5 },
          { name: "With nothing on the left, the root is smallest", expr: "smallest(box(2, null, box(9, box(4))))", expected: 2 },
          { name: "A long line to the left: 1", expr: "smallest(box(4, box(3, box(2, box(1)))))", expected: 1 },
          { name: "An empty tree gives null", expr: "smallest(null)", expected: null },
        ],
        solution: `function smallest(root) {
  if (root === null) return null;
  let node = root;
  while (node.left !== null) node = node.left; // smaller is always left
  return node.value;
}

// Makes a box, for trying things out.
const box = (value, left = null, right = null) => ({ value, left, right });`,
      },
      code: run.whole,
    },
    {
      short: "Recap",
      kind: "recap",
      title: "A tree is binary search you can add to",
      body: [
        "A binary search tree hangs smaller numbers on the left and bigger ones on the right, at every box. Adding and searching both walk down from the root, asking one question a level.",
        "The cost is the depth of the tree: about 20 steps for a million boxes when it is balanced, and far worse when it is lopsided.",
      ],
      code: run.at("found"),
    },
  ],
  quiz: [
    {
      question: "In a binary search tree, what is true of everything to the left of a box?",
      options: ["It was added earlier", "It is smaller than that box", "It is bigger than that box", "It has no children"],
      answer: 1,
      why: "Smaller left, bigger right, at every box. That is what lets a search skip a whole side.",
    },
    {
      question: "You add 1, 2, 3, 4, 5 to an empty binary search tree, in that order. What shape is it?",
      options: ["Perfectly balanced", "Two levels deep", "It cannot be built", "One long line to the right"],
      answer: 3,
      why: "Each number is bigger than all before it, so each becomes the right child of the last one.",
    },
    {
      question: "A search walks down and reaches a box with no child on the side it needs. What does that mean?",
      options: ["The value is not in the tree", "The search must start again", "The tree is broken", "It should try the other side"],
      answer: 0,
      why: "The empty place is the only place the value could have been. The other side holds only numbers that cannot match.",
    },
  ],
};
