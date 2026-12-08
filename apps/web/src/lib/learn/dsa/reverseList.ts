import type { StepLesson } from "../course";
import { pictures } from "./helper";

const run = pictures("reverse-list");

export const reverseList: StepLesson = {
  slug: "dsa-reverse-linked-list",
  module: "dsa-stacks",
  title: "Reversing a linked list",
  summary: "The classic interview question. Watch three pointers walk the chain and turn every arrow round, without making a single new node.",
  minutes: 12,
  level: "Intermediate",
  learn: [
    { text: "What prev, cur and next are each for", atStep: 2 },
    { text: "Why the next node must be saved before an arrow is turned", atStep: 4 },
    { text: "The four lines of the loop, and why their order matters", atStep: 6 },
    { text: "Why this costs no extra memory", atStep: 8 },
  ],
  steps: [
    {
      short: "The problem",
      kind: "problem",
      title: "Turn every arrow round",
      body: [
        "The list runs 1 → 2 → 3 → 4. You want 4 → 3 → 2 → 1. The easy way out is to copy the values into an array and build a new list backwards.",
        "The real answer makes nothing new. The same four nodes stay where they are; only their arrows are turned to point the other way.",
      ],
      predict: {
        question: "How many pointers does the loop need to keep hold of as it walks?",
        options: ["One", "Two", "Three", "One for every node"],
        answer: 2,
        why: "The node being turned, the one before it for the arrow to point at, and the one after it so the rest of the list is not lost.",
      },
      code: run.whole,
    },
    {
      short: "Two pointers",
      kind: "technique",
      title: "cur is the node being turned, prev is behind it",
      body: [
        "`cur` starts on the head: it is the node whose arrow will be turned next. `prev` is the node behind it, which the arrow will be turned to point at.",
        "Nothing is behind the head, so `prev` starts as `null`. That is exactly right: the old head becomes the new end, and the end of a list points at nothing.",
      ],
      changes: [{ sign: "+", text: "cur on 1" }, { sign: "+", text: "prev is null" }],
      code: run.at("init"),
    },
    {
      short: "Save next",
      kind: "technique",
      title: "First, remember where the arrow leads",
      body: [
        "The arrow leaving 1 is about to be pointed somewhere else. It is the only thing that knows where 2 is.",
        "So before anything changes, a third pointer, `next`, is put on 2. Now the rest of the list is safe.",
      ],
      changes: [{ sign: "+", text: "next on 2" }],
      code: run.at("save"),
    },
    {
      short: "Flip",
      kind: "technique",
      title: "Then turn the arrow round",
      body: [
        "`cur.next = prev`. The arrow leaving 1 now points at `prev`, which is nothing. Node 1 has become the end of the new list.",
        "Look at the gap between 1 and 2: the chain is cut. Only `next` still reaches 2, 3 and 4.",
      ],
      callout: { kind: "watch", text: "Turn the arrow before saving `next` and the rest of the list is gone: nothing points at it, and there is no way back. This is the mistake everyone makes once." },
      changes: [{ sign: "~", text: "1's arrow: 2 → null" }],
      code: run.at("flip"),
    },
    {
      short: "Step along",
      kind: "technique",
      title: "Move both pointers one node along",
      body: [
        "`prev` steps up onto 1, and then `cur` steps onto 2 using the saved `next`. The order matters here too: `prev` must take `cur`'s place before `cur` leaves it.",
        "The picture is now the same as at the start, one node along: `cur` on the node to turn, `prev` on the one behind it.",
      ],
      changes: [{ sign: "~", text: "prev: null → 1" }, { sign: "~", text: "cur: 1 → 2" }],
      code: run.at("moveCur"),
    },
    {
      short: "Again",
      kind: "technique",
      title: "The same four lines, for every node",
      body: [
        "Save `next` (3), then turn 2's arrow round to point at `prev`, which is 1. The reversed part now reads 2 → 1.",
        "Save, turn, step, step. Everything behind `cur` is reversed, everything from `cur` on is untouched, and the boundary moves one node each time round.",
      ],
      callout: { kind: "key", text: "The four lines in order: save next, turn the arrow, move prev up, move cur on. Learn the order, not just the lines." },
      changes: [{ sign: "~", text: "2's arrow: 3 → 1" }],
      code: run.at("flip", 1),
    },
    {
      short: "New head",
      kind: "solution",
      title: "prev ends on the new head",
      body: [
        "After the last node is turned, `cur` steps onto nothing and the loop ends. `prev` is standing on 4, which was the last node and is now the first.",
        "So the function returns `prev`, not `head`. The old head, 1, is now the end of the list.",
      ],
      code: run.last,
    },
    {
      short: "The cost",
      kind: "technique",
      title: "One walk, no extra memory",
      body: [
        "Each node is visited once, so the time grows in step with the length: O(n). And only three pointers are used however long the list is, so the extra memory is O(1).",
        "That is why this is asked in interviews. It is short, it cannot be done by pattern-matching on arrays, and one line out of order breaks it.",
      ],
      callout: { kind: "know", text: "When asked this, draw the boxes and arrows first and move three fingers along them. The code falls out of the picture." },
      code: run.last,
    },
    {
      short: "Watch it",
      kind: "try",
      title: "Watch the arrows turn, one by one",
      body: [
        "Step through it slowly the first time. At every \"turn the arrow\" moment, look at which pointer is the only thing still holding the rest of the list.",
        "Then try a list of two, and a longer one. The same four moves repeat whatever the length.",
      ],
      simulation: "algo_reverse_list",
      code: run.whole,
    },
    {
      short: "Your turn",
      kind: "try",
      title: "Your turn: write it without looking",
      body: [
        "Write `reverse` yourself. It takes the head of a list and returns the head of the same list reversed, reusing the same nodes.",
        "If you get stuck, draw four boxes on paper and move `prev`, `cur` and `next` by hand before you type the next line.",
      ],
      exercise: {
        task: ["Finish reverse(head): turn every arrow round and return the new head. Reuse the nodes you are given; do not make new ones. An empty list (null) stays null."],
        starter: `function reverse(head) {
  let prev = null;
  let cur = head;
  // save next, turn the arrow, move prev up, move cur on
  return head;
}

// For trying things out: a list from values, and a list back to an array.
const chain = (...values) =>
  values.reduceRight((next, value) => ({ value, next }), null);
const toArray = (node) => (node ? [node.value, ...toArray(node.next)] : []);`,
        tests: [
          { name: "1 → 2 → 3 → 4 becomes 4 → 3 → 2 → 1", expr: "toArray(reverse(chain(1, 2, 3, 4)))", expected: [4, 3, 2, 1] },
          { name: "Two nodes swap round", expr: "toArray(reverse(chain(7, 9)))", expected: [9, 7] },
          { name: "One node stays as it is", expr: "toArray(reverse(chain(5)))", expected: [5] },
          { name: "An empty list stays empty", expr: "reverse(null)", expected: null },
          { name: "The same nodes are reused: the old last node is the new head", expr: "(() => { const list = chain(1, 2, 3); const last = list.next.next; return reverse(list) === last; })()", expected: true },
          { name: "The old head is now the end", expr: "(() => { const list = chain(1, 2, 3); reverse(list); return list.next; })()", expected: null },
        ],
        solution: `function reverse(head) {
  let prev = null;
  let cur = head;
  while (cur !== null) {
    const next = cur.next; // save where the arrow leads
    cur.next = prev;       // turn the arrow round
    prev = cur;            // move prev up
    cur = next;            // move cur on
  }
  return prev;
}

// For trying things out: a list from values, and a list back to an array.
const chain = (...values) =>
  values.reduceRight((next, value) => ({ value, next }), null);
const toArray = (node) => (node ? [node.value, ...toArray(node.next)] : []);`,
      },
      code: run.whole,
    },
    {
      short: "Recap",
      kind: "recap",
      title: "Save, turn, step, step",
      body: [
        "To reverse a linked list, walk it once with three pointers. For each node: save the next one, turn the arrow to point at the one behind, then move both pointers along.",
        "Return `prev` at the end, because that is the old last node and the new head. No new nodes, one pass, three pointers.",
      ],
      code: run.last,
    },
  ],
  quiz: [
    {
      question: "Why is next saved before cur's arrow is turned?",
      options: ["To make the loop faster", "To count the nodes", "It is not needed", "The arrow is the only way to reach the rest of the list"],
      answer: 3,
      why: "Once cur's arrow points backwards, nothing else leads to the nodes ahead. Saving next first keeps hold of them.",
    },
    {
      question: "When the loop ends, what does the function return?",
      options: ["head", "prev", "cur", "next"],
      answer: 1,
      why: "cur has run off the end and is null. prev is on the last node visited, which is the first node of the reversed list.",
    },
    {
      question: "How much extra memory does this use for a list of a million nodes?",
      options: ["Three pointers, the same as for any length", "A million new nodes", "An array of a million values", "It depends on the values"],
      answer: 0,
      why: "Nothing is copied. The same nodes are relinked using prev, cur and next, however long the list is.",
    },
  ],
};
