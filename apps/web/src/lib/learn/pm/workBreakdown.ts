import type { StepLesson } from "../course";
import { link, node, stat } from "../steps/build";

const top = (note = "how long?") => node("site", "Shop website", "goal", 0, undefined, note);
const second = (state?: "new") => [node("design", "Design", "doc", 1, state), node("build", "Build", "task", 1, state), node("content", "Content", "doc", 1, state), node("launch", "Launch", "milestone", 1, state)];
const toSecond = [link("site", "design"), link("site", "build"), link("site", "content"), link("site", "launch")];
const parts = (a?: string, b?: string, c?: string, state?: "new") => [node("catalogue", "Catalogue", "task", 3, state, a), node("basket", "Basket", "task", 3, state, b), node("payments", "Payments", "task", 3, state, c)];
const toParts = [link("build", "catalogue"), link("build", "basket"), link("build", "payments")];

export const workBreakdown: StepLesson = {
  slug: "pm-work-breakdown",
  module: "pm-plan",
  title: "Breaking the work down",
  summary: "Nobody can estimate \"build a website\". See one big job split into pieces small enough to estimate, give to someone and tick off.",
  minutes: 8,
  level: "Beginner",
  learn: [
    { text: "Why a big job cannot be planned as one piece", atStep: 1 },
    { text: "How to split work by what is delivered", atStep: 2 },
    { text: "When a piece is small enough", atStep: 4 },
    { text: "Why work that is not listed is not in the project", atStep: 5 },
  ],
  steps: [
    {
      short: "Too big",
      kind: "problem",
      title: "\"Build the website\" cannot be planned",
      body: [
        "Ask five people how long it takes to build an online shop and you get five answers between a month and a year. None of them is lying. The job is too big to see.",
        "You cannot estimate it, you cannot give it to one person, and you cannot tell when it is half done. So you cannot manage it.",
      ],
      predict: {
        question: "What is the best way to get a better estimate for a big job?",
        options: ["Ask a more senior person", "Add 50% to the first guess", "Split it into smaller pieces and estimate those", "Wait until the work has started"],
        answer: 2,
        why: "People estimate small, familiar pieces far better than large vague ones, and the errors on small pieces tend to cancel out.",
      },
      scene: { stats: [stat("Estimate", "1 to 12 months", "bad")], nodes: [top()], links: [] },
    },
    {
      short: "First split",
      kind: "technique",
      title: "Split it by what will be delivered",
      body: [
        "Ask: what things will exist when this is done? A design. A working site. The product pages and their words. A launch. These are deliverables.",
        "This picture is the start of a work breakdown structure, a WBS. It is a family tree of the work, with the whole project at the top.",
      ],
      callout: { kind: "key", text: "Split by things delivered, not by activities. \"Payments\" is a thing you can finish. \"Programming\" is not." },
      changes: [{ sign: "+", text: "Design, Build, Content, Launch" }],
      scene: { stats: [stat("Levels", "2"), stat("Pieces", "4")], nodes: [top("4 deliverables"), ...second("new")], links: toSecond },
    },
    {
      short: "Split again",
      kind: "technique",
      title: "Keep splitting what is still too big",
      body: [
        "\"Build\" is still too big to estimate. So split it the same way: the catalogue, the basket, the payments.",
        "The other three branches get the same treatment. Each level answers one question about the level above: what is this made of?",
      ],
      changes: [{ sign: "+", text: "Build → Catalogue, Basket, Payments" }],
      scene: { stats: [stat("Levels", "3"), stat("Pieces under Build", "3")], nodes: [top("4 deliverables"), ...second(), ...parts(undefined, undefined, undefined, "new")], links: [...toSecond, ...toParts] },
    },
    {
      short: "Small enough",
      kind: "technique",
      title: "Stop when a piece can be estimated and owned",
      body: [
        "A piece is small enough when one person or small team can own it, say how long it takes, and know when it is done. Pieces at that level are called work packages.",
        "A common rule of thumb is 8 to 80 hours: more than a day, less than two weeks. Smaller, and you are managing a to-do list. Bigger, and it is still hiding surprises.",
      ],
      callout: { kind: "know", text: "The 8/80 rule is a guide, not a law. On a two-year programme a work package may be a month. The test is whether it can be estimated and owned." },
      changes: [{ sign: "~", text: "Each piece now has an estimate" }],
      scene: { stats: [stat("Build", "132 hours", "good"), stat("Work packages", "3")], nodes: [top("4 deliverables"), ...second(), ...parts("40 hours", "32 hours", "60 hours")], links: [...toSecond, ...toParts] },
    },
    {
      short: "All of it",
      kind: "problem",
      title: "If it is not in the breakdown, it is not in the project",
      body: [
        "Look again. Nobody listed testing. Nobody listed training the shop's staff. Work that is missing from the breakdown has no estimate, no owner and no time in the plan.",
        "The 100% rule: the pieces under any box must add up to all of that box, and nothing more. Check each level by asking: if all of these were done, would the box above be done?",
      ],
      callout: { kind: "watch", text: "The work most often forgotten: testing, data migration, training, documentation, and the project management itself." },
      changes: [{ sign: "+", text: "Testing, which had been forgotten" }],
      scene: { stats: [stat("Build", "172 hours"), stat("Missing work found", "40 hours", "bad")], nodes: [top("4 deliverables"), ...second(), ...parts("40 hours", "32 hours", "60 hours"), node("testing", "Testing", "task", 3, "new", "40 hours")], links: [...toSecond, ...toParts, link("build", "testing")] },
    },
    {
      short: "Now usable",
      kind: "solution",
      title: "Now it can be estimated, owned and tracked",
      body: [
        "Add up the work packages and you have an estimate you can defend, piece by piece. Give each one an owner and you know who to ask. Tick them off and you know how far along you are.",
        "The breakdown is also where the schedule comes from. The next lesson puts these pieces in order and finds which ones set the date.",
      ],
      changes: [{ sign: "~", text: "Every work package has an owner" }],
      scene: { stats: [stat("Build", "172 hours", "good"), stat("Owned", "4 of 4", "good"), stat("Done", "1 of 4")], nodes: [top("4 deliverables"), ...second(), node("catalogue", "Catalogue", "task", 3, "done", "Asha, done"), node("basket", "Basket", "task", 3, undefined, "Ben, 32 h"), node("payments", "Payments", "task", 3, undefined, "Asha, 60 h"), node("testing", "Testing", "task", 3, undefined, "Chen, 40 h")], links: [...toSecond, ...toParts, link("build", "testing")] },
    },
    {
      short: "Recap",
      kind: "recap",
      title: "A family tree of the work",
      body: [
        "A work breakdown structure splits the project into deliverables, and those into smaller ones, until each piece can be estimated and owned.",
        "Everything in the project must be somewhere in it. What is left out will still have to be done, with no time planned for it.",
      ],
      scene: { stats: [stat("Levels", "3"), stat("Work packages", "4"), stat("Build", "172 hours", "good")], nodes: [top("4 deliverables"), ...second(), ...parts("40 hours", "32 hours", "60 hours"), node("testing", "Testing", "task", 3, undefined, "40 hours")], links: [...toSecond, ...toParts, link("build", "testing")] },
    },
  ],
  quiz: [
    {
      question: "What should the boxes in a work breakdown structure be?",
      options: ["Things that will be delivered", "The names of team members", "The days of the week", "Meetings to hold"],
      answer: 0,
      why: "Deliverables can be finished and checked. People and dates are added to them afterwards.",
    },
    {
      question: "When is a piece of work small enough to stop splitting?",
      options: ["When it fits on one line", "When there are exactly ten pieces", "When it takes under an hour", "When someone can own it and estimate it"],
      answer: 3,
      why: "That is the test of a work package. As a rule of thumb it is between about 8 and 80 hours of work.",
    },
    {
      question: "Testing was left out of the breakdown. What happens?",
      options: ["It will not need doing", "It still has to be done, with no time or owner planned", "The client does it", "It is added automatically"],
      answer: 1,
      why: "The work exists whether or not it is listed. Leaving it out only removes it from the estimate and the schedule.",
    },
  ],
};
