import type { StepLesson } from "../course";
import { pictures } from "./helper";

const run = pictures("linked-list");
const first = pictures("linked-list", { target: "8" });
const absent = pictures("linked-list", { target: "99" });

export const linkedLists: StepLesson = {
  slug: "dsa-linked-lists",
  module: "dsa-stacks",
  title: "Linked lists: boxes joined by arrows",
  summary: "A list where each item only knows the next one. Watch a node be removed by redirecting a single arrow, with nothing shuffled along.",
  minutes: 11,
  level: "Beginner",
  learn: [
    { text: "What a node is: a value and an arrow to the next node", atStep: 2 },
    { text: "Why you can only walk a linked list forward from the head", atStep: 3 },
    { text: "How removing a node is one arrow changed", atStep: 5 },
    { text: "When a linked list beats an array, and when it does not", atStep: 8 },
  ],
  steps: [
    {
      short: "The problem",
      kind: "problem",
      title: "Take one item out without moving the rest",
      body: [
        "Remove an item from the middle of an array and every item after it must move up one place to close the gap. In a list of a million, that is a lot of moving.",
        "A linked list stores the same items a different way. Each sits in its own box, anywhere in memory, and holds an arrow to the box that comes next.",
      ],
      predict: {
        question: "To remove 10 from the chain 8 → 3 → 10 → 6, how many arrows have to change?",
        options: ["One", "Two", "Three", "All of them"],
        answer: 0,
        why: "Only the arrow leaving 3. Point it at 6 and nothing leads to 10 any more.",
      },
      code: run.whole,
    },
    {
      short: "A node",
      kind: "technique",
      title: "A node is a value and an arrow",
      body: [
        "Each box is called a node. It has two parts: the value, and `next`, the arrow to the node after it. The last node's arrow points at nothing: `null`.",
        "One more arrow, `head`, points at the first node. It is the only way in. Lose the head and the whole list is lost.",
      ],
      callout: { kind: "key", text: "A linked list is not one block of memory. It is separate boxes, held together only by their arrows." },
      code: run.at("start"),
    },
    {
      short: "Walk",
      kind: "technique",
      title: "You can only walk forward",
      body: [
        "There is no jumping to the third node, as `list[2]` does in an array. You start at the head and follow arrows, one node at a time.",
        "The program keeps a pointer called `prev` and starts it on the head. It will walk along, always looking at the node one step ahead.",
      ],
      changes: [{ sign: "+", text: "prev on the head, 8" }],
      code: run.at("init"),
    },
    {
      short: "One before",
      kind: "technique",
      title: "Stop one node before the target",
      body: [
        "`prev` has moved to 3, and the node after it holds 10: the target.",
        "Why look one ahead and not stand on 10 itself? Because the arrow that has to change is the one that points at 10, and that arrow belongs to the node before it. Arrows only go forward, so from 10 you cannot get back to 3.",
      ],
      callout: { kind: "watch", text: "This is the classic linked-list mistake: walking onto the node you want to remove, and then having no way to reach the one before it." },
      code: run.at("look", 1),
    },
    {
      short: "Unlink",
      kind: "solution",
      title: "Point the arrow past it",
      body: [
        "One line does the removal: `prev.next = prev.next.next`. The arrow leaving 3 now points at 6.",
        "10 is still sitting in memory, but nothing leads to it. It is out of the list, and the language will clear it away. Nothing else moved.",
      ],
      changes: [{ sign: "~", text: "3's arrow: 10 → 6" }, { sign: "-", text: "10 is out of the chain" }],
      code: run.at("unlink"),
    },
    {
      short: "The first",
      kind: "technique",
      title: "The first node is a special case",
      body: [
        "Remove 8, the first node. No node comes before it, so there is no `prev` whose arrow could change.",
        "What points at the first node is `head`. So the function returns `head.next` as the new head, and the caller must use what comes back.",
      ],
      callout: { kind: "watch", text: "Forgetting the first node is the second classic mistake. Always test your list code on the first item, the last item, and a list of one." },
      code: first.at("first"),
    },
    {
      short: "Not there",
      kind: "technique",
      title: "Reaching null means it is not there",
      body: [
        "Look for 99. `prev` walks to the last node, whose arrow points at nothing. There is no node ahead to check, so the loop ends.",
        "The list is returned as it was. Finding a value means walking the chain, so it can take as many steps as there are nodes: O(n).",
      ],
      code: absent.at("missing"),
    },
    {
      short: "Or an array?",
      kind: "technique",
      title: "Linked list or array?",
      body: [
        "An array jumps to any position at once, but adding or removing in the middle moves everything after it. A linked list is the reverse: slow to reach a position, and one arrow to add or remove once you are there.",
        "In everyday code the array usually wins, because computers are very fast at walking memory that sits in one block.",
      ],
      callout: { kind: "know", text: "Linked lists earn their place inside other structures: queues, the chains in a hash table, undo history. And they are a favourite in interviews." },
      code: run.at("unlink"),
    },
    {
      short: "Watch it",
      kind: "try",
      title: "Watch an arrow jump over a node",
      body: [
        "Play it, then make your own list. Remove the first value, the last value, and one that is not there.",
        "Each time, say before the last step which single arrow is about to change.",
      ],
      simulation: "algo_linked_list",
      code: run.whole,
    },
    {
      short: "Your turn",
      kind: "try",
      title: "Your turn: the node at a position",
      body: [
        "Write `valueAt`. It returns the value at a position in the list, counting from 0, or `null` when the list is shorter than that.",
        "There is no `list[n]` here. Start at the head and follow `next` the right number of times, stopping if you run off the end.",
      ],
      exercise: {
        task: ["Finish valueAt(head, position): the value of the node at that position (0 is the head), or null when there is no such node. Each node is { value, next }, and the last one's next is null."],
        starter: `function valueAt(head, position) {
  let node = head;
  // follow next, position times
  return null;
}

// Makes a linked list from values, for trying things out.
const chain = (...values) =>
  values.reduceRight((next, value) => ({ value, next }), null);`,
        tests: [
          { name: "Position 0 is the head: 8", expr: "valueAt(chain(8, 3, 10, 6), 0)", expected: 8 },
          { name: "Position 2 is 10", expr: "valueAt(chain(8, 3, 10, 6), 2)", expected: 10 },
          { name: "The last position, 3, is 6", expr: "valueAt(chain(8, 3, 10, 6), 3)", expected: 6 },
          { name: "Past the end gives null", expr: "valueAt(chain(8, 3, 10, 6), 4)", expected: null },
          { name: "Far past the end gives null, without an error", expr: "valueAt(chain(8), 50)", expected: null },
          { name: "An empty list gives null", expr: "valueAt(null, 0)", expected: null },
        ],
        solution: `function valueAt(head, position) {
  let node = head;
  for (let i = 0; i < position && node !== null; i++) {
    node = node.next; // one step along the chain
  }
  return node === null ? null : node.value;
}

// Makes a linked list from values, for trying things out.
const chain = (...values) =>
  values.reduceRight((next, value) => ({ value, next }), null);`,
      },
      code: run.whole,
    },
    {
      short: "Recap",
      kind: "recap",
      title: "A chain you can cut and rejoin",
      body: [
        "A linked list is nodes joined by arrows, entered through the head. You walk it forward one node at a time; there is no jumping to a position.",
        "To remove a node, stand on the one before it and point its arrow past. The first node is special: there the head itself moves.",
      ],
      code: run.at("unlink"),
    },
  ],
  quiz: [
    {
      question: "What does each node of a linked list hold?",
      options: ["Its position in the list", "Its value and an arrow to the next node", "A copy of the whole list", "Its value and the list's length"],
      answer: 1,
      why: "A value and `next`. Position is not stored anywhere: it is found by counting steps from the head.",
    },
    {
      question: "To remove a node from the middle, which node must you be standing on?",
      options: ["The node to remove", "The head", "The last node", "The node before the one to remove"],
      answer: 3,
      why: "The arrow that must change belongs to the node before, and arrows only go forward, so you cannot get back to it.",
    },
    {
      question: "What is slower in a linked list than in an array?",
      options: ["Reaching the item at position 500", "Removing the first item", "Adding an item at the front", "Nothing: it is always faster"],
      answer: 0,
      why: "An array jumps straight to any position. A linked list has to follow 500 arrows from the head.",
    },
  ],
};
