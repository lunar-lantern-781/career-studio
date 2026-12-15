import type { StepLesson } from "../course";
import { pictures } from "./helper";

const run = pictures("level-order");

export const queues: StepLesson = {
  slug: "dsa-queues",
  module: "dsa-stacks",
  title: "Queues: first in, first out",
  summary: "A queue serves whoever has waited longest. Watch one walk a tree level by level: boxes join at the back and leave from the front.",
  minutes: 11,
  level: "Beginner",
  learn: [
    { text: "What a queue is: join at the back, leave from the front", atStep: 2 },
    { text: "Why a queue visits a tree level by level", atStep: 5 },
    { text: "How a queue and a stack differ, and what each is for", atStep: 7 },
    { text: "Where queues turn up in real systems", atStep: 8 },
  ],
  steps: [
    {
      short: "The problem",
      kind: "problem",
      title: "Visit a tree one level at a time",
      body: [
        "You have a tree and want its boxes level by level: the root, then its children, then their children. This is how you would print an organization chart, or find everyone two steps from you in a network.",
        "The trouble is that boxes on the same level are not joined to each other. From 3 there is no arrow to 10.",
      ],
      predict: {
        question: "Level by level, left to right, in what order are the boxes visited?",
        options: ["8, 3, 1, 6, 10, 14", "8, 3, 10, 1, 6, 14", "1, 3, 6, 8, 10, 14"],
        answer: 1,
        why: "The root 8 first, then its two children 3 and 10, then the bottom level: 1, 6, 14.",
      },
      code: run.whole,
    },
    {
      short: "A queue",
      kind: "technique",
      title: "A queue: in at the back, out at the front",
      body: [
        "A queue is a line of people waiting. New arrivals join the back. Whoever is at the front is served next. Nobody pushes in.",
        "The program starts by putting the root, 8, in the queue. The queue is the list of boxes we know about and have not visited yet.",
      ],
      callout: { kind: "key", text: "First in, first out: whoever has waited longest is next. A stack is the opposite: last in, first out." },
      changes: [{ sign: "+", text: "8 joins the queue" }],
      code: run.at("init"),
    },
    {
      short: "Front leaves",
      kind: "technique",
      title: "Take from the front, and visit it",
      body: [
        "8 is at the front, so it is taken out and visited: it is the first box in the answer.",
        "Then its children are noticed. 3 joins the back of the queue, and then 10 joins behind 3. The queue now holds the whole second level, in order.",
      ],
      changes: [{ sign: "-", text: "8 leaves the queue and is visited" }, { sign: "+", text: "3, then 10, join the back" }],
      code: run.at("right"),
    },
    {
      short: "Wait behind",
      kind: "technique",
      title: "Children wait behind everyone already there",
      body: [
        "Next out is 3. It is visited, and its children 1 and 6 join the queue.",
        "Look where they join: behind 10. 10 was already waiting, so it will be served before them. That is the whole reason the levels come out in order.",
      ],
      changes: [{ sign: "-", text: "3 leaves the queue and is visited" }, { sign: "+", text: "1 and 6 join behind 10" }],
      code: run.at("right", 1),
    },
    {
      short: "Level by level",
      kind: "technique",
      title: "A level is finished before the next begins",
      body: [
        "10 comes out next, not 1. Everything from the second level was in the queue before anything from the third could join.",
        "A queue never lets a newer arrival overtake an older one. So the tree is visited in the order it was discovered: closest to the root first.",
      ],
      callout: { kind: "key", text: "This walk is called breadth-first search. With a queue, you always finish everything at one distance before going one step further." },
      code: run.at("take", 2),
    },
    {
      short: "Done",
      kind: "solution",
      title: "An empty queue means everything was visited",
      body: [
        "1, 6 and 14 have no children, so they are visited and nothing new joins. The queue runs dry and the loop ends.",
        "The answer is 8, 3, 10, 1, 6, 14. Each box joined the queue once and left once, so the work grows in step with the number of boxes: O(n).",
      ],
      code: run.last,
    },
    {
      short: "Or a stack?",
      kind: "technique",
      title: "Swap the queue for a stack and the walk changes",
      body: [
        "Use a stack in the same loop and the newest box is always served first. The walk dives down one branch to the bottom before trying the next: depth-first.",
        "Same code, one structure swapped. A queue explores wide, a stack explores deep. Choosing the structure is choosing the order.",
      ],
      callout: { kind: "know", text: "Shortest route on a map, fewest moves in a game, friends of friends: when you want the nearest first, you want a queue." },
      code: run.last,
    },
    {
      short: "In real life",
      kind: "technique",
      title: "Where you meet queues",
      body: [
        "A printer's jobs, requests waiting for a busy server, messages between services: all queues. Work arrives faster than it can be done, and a queue keeps it fair and in order.",
        "Cloud services such as Azure Service Bus and Amazon SQS are queues with a network around them.",
      ],
      callout: { kind: "watch", text: "In JavaScript, `shift()` on a long array is slow: every other item moves up one. Real queue types, like `Queue<T>` in C#, take from the front in one step." },
      code: run.last,
    },
    {
      short: "Watch it",
      kind: "try",
      title: "Watch the queue fill and empty",
      body: [
        "Play it and watch the purple boxes: those are the ones waiting. Then build a tree of your own.",
        "Before each step, say which box will leave the queue next. It is always the one that has waited longest.",
      ],
      simulation: "algo_level_order",
      code: run.whole,
    },
    {
      short: "Your turn",
      kind: "try",
      title: "Your turn: taking turns",
      body: [
        "Write `takeTurns`. People stand in a queue. Each round, the person at the front has a turn and then goes to the back. Return the queue after a number of rounds.",
        "Two queue moves do all of it: take from the front, add to the back. Leave the list you were given as it was.",
      ],
      exercise: {
        task: ["Finish takeTurns(names, rounds): each round the first person moves to the back. Return the new order as a new array, without changing the one given."],
        starter: `function takeTurns(names, rounds) {
  const queue = [...names]; // a copy, so the original is safe
  // each round: the front person goes to the back
  return queue;
}`,
        tests: [
          { name: "One round: Ada goes to the back", expr: 'takeTurns(["Ada", "Bo", "Cy"], 1)', expected: ["Bo", "Cy", "Ada"] },
          { name: "Two rounds", expr: 'takeTurns(["Ada", "Bo", "Cy"], 2)', expected: ["Cy", "Ada", "Bo"] },
          { name: "Three rounds brings three people back to the start", expr: 'takeTurns(["Ada", "Bo", "Cy"], 3)', expected: ["Ada", "Bo", "Cy"] },
          { name: "No rounds changes nothing", expr: 'takeTurns(["Ada", "Bo"], 0)', expected: ["Ada", "Bo"] },
          { name: "An empty queue stays empty", expr: "takeTurns([], 5)", expected: [] },
          { name: "The list given is not changed", expr: '(() => { const a = ["Ada", "Bo"]; takeTurns(a, 1); return a; })()', expected: ["Ada", "Bo"] },
        ],
        solution: `function takeTurns(names, rounds) {
  const queue = [...names]; // a copy, so the original is safe
  for (let i = 0; i < rounds && queue.length > 0; i++) {
    const front = queue.shift(); // leave from the front
    queue.push(front);           // join at the back
  }
  return queue;
}`,
      },
      code: run.whole,
    },
    {
      short: "Recap",
      kind: "recap",
      title: "A queue keeps things in the order they arrived",
      body: [
        "A queue adds at the back and takes from the front: first in, first out. Used to walk a tree, it visits every box on one level before any on the next.",
        "Reach for a queue when order of arrival matters or you want the nearest things first, and for a stack when the most recent thing matters most.",
      ],
      code: run.last,
    },
  ],
  quiz: [
    {
      question: "A, then B, then C join a queue. Which leaves first?",
      options: ["A", "B", "C", "Whichever is smallest"],
      answer: 0,
      why: "First in, first out: A has waited longest.",
    },
    {
      question: "While walking a tree with a queue, where do a box's children go?",
      options: ["To the front of the queue", "They are visited at once", "To the back of the queue", "Onto a separate stack"],
      answer: 2,
      why: "They join behind everything already waiting, which is what keeps one level ahead of the next.",
    },
    {
      question: "The same loop is given a stack in place of the queue. How does the walk change?",
      options: ["It visits nothing", "It goes deep down one branch first", "It visits each box twice", "It does not change"],
      answer: 1,
      why: "A stack serves the newest arrival first, so the walk keeps following the latest child downward: depth-first.",
    },
  ],
};
