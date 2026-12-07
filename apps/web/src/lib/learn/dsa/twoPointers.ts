import type { StepLesson } from "../course";
import { pictures } from "./helper";

const run = pictures("pair-sum");

export const twoPointers: StepLesson = {
  slug: "dsa-two-pointers",
  module: "dsa-search",
  title: "Two pointers: close in from both ends",
  summary: "Find two numbers that add up to a target in one walk across a sorted list, instead of trying every pair.",
  minutes: 11,
  level: "Beginner",
  learn: [
    { text: "Why trying every pair is slow", atStep: 1 },
    { text: "Which pointer to move, and why only that one makes sense", atStep: 4 },
    { text: "Why no pair is missed", atStep: 7 },
  ],
  steps: [
    {
      short: "The problem",
      kind: "problem",
      title: "Which two numbers add up to 10?",
      body: [
        "Six numbers, in order. Two of them add up to 10. The plain way is to try every pair: the first with each other one, the second with each other one, and so on.",
        "Six numbers make 15 pairs. That grows fast: every number you add has to be tried with all the ones already there.",
      ],
      predict: {
        question: "For a list of 1,000 numbers, about how many pairs would trying every pair check?",
        options: ["About 1,000", "About 10,000", "About 500,000", "About 1,000,000,000"],
        answer: 2,
        why: "1,000 × 999 ÷ 2 is 499,500. Two pointers do the same job in at most 999 steps.",
      },
      code: run.whole,
    },
    {
      short: "Both ends",
      kind: "technique",
      title: "One pointer at each end",
      body: [
        "`left` starts on the smallest number and `right` on the largest. Together they name one pair: 1 and 11.",
        "Every step from here moves one of them one cell inward. They can only meet in the middle, so the walk is short.",
      ],
      changes: [{ sign: "+", text: "left at position 0 (1)" }, { sign: "+", text: "right at position 5 (11)" }],
      code: run.at("init"),
    },
    {
      short: "Add them",
      kind: "technique",
      title: "Add the two and compare",
      body: [
        "1 + 11 is 12. The target is 10, so this pair is too big.",
        "Now the question that matters: which pointer should move? Moving `left` up would make the sum bigger still. Only one move can help.",
      ],
      changes: [{ sign: "+", text: "sum = 12" }],
      code: run.at("sum"),
    },
    {
      short: "Too big",
      kind: "technique",
      title: "Too big: bring right down",
      body: [
        "11 is too big even with the smallest number there is, 1. So 11 cannot be in any pair that works. It is ruled out for good.",
        "`right` steps down to 8. One comparison, one number gone.",
      ],
      callout: { kind: "key", text: "Too big: move `right` down. Too small: move `left` up. Each step rules out one number for good." },
      changes: [{ sign: "~", text: "right: 5 → 4" }, { sign: "-", text: "11 ruled out" }],
      code: run.at("less"),
    },
    {
      short: "Too small",
      kind: "technique",
      title: "Too small: bring left up",
      body: [
        "1 + 8 is 9, which is too small. 1 is too small even with the biggest number still in play, so 1 is ruled out.",
        "`left` steps up to 3. The pointers keep closing in, one of them each time.",
      ],
      changes: [{ sign: "~", text: "left: 0 → 1" }, { sign: "-", text: "1 ruled out" }],
      code: run.at("more"),
    },
    {
      short: "Found",
      kind: "solution",
      title: "4 + 6 = 10",
      body: [
        "Two more moves, and the pointers rest on 4 and 6. The sum is the target, so the function returns their positions.",
        "Five sums were worked out in all. Trying every pair could have taken fifteen.",
      ],
      code: run.at("found"),
    },
    {
      short: "Nothing lost",
      kind: "technique",
      title: "Why no pair is missed",
      body: [
        "It can look as if skipping cells might skip the answer. It cannot. A number is only passed when it failed with the best partner it could have had.",
        "11 was too big with the smallest number left, so it is too big with any. 1 was too small with the biggest left, so it is too small with any.",
      ],
      callout: { kind: "watch", text: "This needs a sorted list. If yours is not sorted, sort it first, or use a hash map, which a later lesson covers." },
      code: run.at("found"),
    },
    {
      short: "Watch it",
      kind: "try",
      title: "Watch the pointers close in",
      body: [
        "Play it, then try a sum that no two cells make and watch the pointers meet with nothing found.",
        "Before each step, say out loud which pointer will move. When you are right every time, you have it.",
      ],
      simulation: "algo_pair_sum",
      code: run.whole,
    },
    {
      short: "Your turn",
      kind: "try",
      title: "Your turn: the same both ways",
      body: [
        "Two pointers solve more than sums. Write `isPalindrome`: true when a word reads the same forwards and backwards, like \"level\".",
        "Put one pointer on the first letter and one on the last. Compare, step both inward, and stop at the first pair that differs. Capitals should not matter.",
      ],
      exercise: {
        task: ["Finish isPalindrome(text): true when the text reads the same in both directions, ignoring capitals. Use a pointer at each end, not reverse()."],
        starter: `function isPalindrome(text) {
  let left = 0;
  let right = text.length - 1;
  // compare the two ends and step inward
  return false;
}`,
        tests: [
          { name: '"level" is one', expr: 'isPalindrome("level")', expected: true },
          { name: '"Noon" is one: capitals do not matter', expr: 'isPalindrome("Noon")', expected: true },
          { name: '"abca" is not', expr: 'isPalindrome("abca")', expected: false },
          { name: '"ab" is not', expr: 'isPalindrome("ab")', expected: false },
          { name: "One letter is one", expr: 'isPalindrome("a")', expected: true },
          { name: "Empty text is one", expr: 'isPalindrome("")', expected: true },
        ],
        solution: `function isPalindrome(text) {
  const t = text.toLowerCase();
  let left = 0;
  let right = t.length - 1;
  while (left < right) {
    if (t[left] !== t[right]) return false;
    left++;
    right--;
  }
  return true;
}`,
      },
      code: run.whole,
    },
    {
      short: "Recap",
      kind: "recap",
      title: "Two pointers, one walk",
      body: [
        "Start a pointer at each end of a sorted list. Look at the pair they name, and move the one pointer that could make things better.",
        "Each step rules out one number for good, so a list of n numbers takes at most n - 1 steps where trying every pair takes about n² ÷ 2.",
      ],
      code: run.at("found"),
    },
  ],
  quiz: [
    {
      question: "The two pointers name a pair whose sum is bigger than the target. What moves?",
      options: ["left moves up", "right moves down", "Both move inward", "Neither: the search fails"],
      answer: 1,
      why: "The sum has to get smaller, and the only way is a smaller big number. Moving left up would make the sum bigger.",
    },
    {
      question: "Why is it safe to pass a number without trying it with every other one?",
      options: [
        "The list has no repeats",
        "The target is always in the list",
        "It failed with the best partner it could have had",
        "The pointers will come back to it later",
      ],
      answer: 2,
      why: "A number too big with the smallest one left is too big with all of them, and the other way round.",
    },
    {
      question: "About how many steps does the two-pointer walk take on 1,000 sorted numbers, at most?",
      options: ["About 1,000", "About 10", "About 500,000", "About 1,000,000"],
      answer: 0,
      why: "Each step moves one pointer one cell inward, and they start 999 cells apart.",
    },
  ],
};
