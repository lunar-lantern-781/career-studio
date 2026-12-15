import type { StepLesson } from "../course";
import { link, node, stat } from "../steps/build";

const project = (state?: "late" | "key", note = "the project") => node("project", "Shop website", "goal", 3, state, note);
const three = (scope: string, time: string, cost: string) => [node("scope", "Scope", "doc", 1, undefined, scope), node("time", "Time", "milestone", 1, undefined, time), node("cost", "Cost", "task", 1, undefined, cost)];
const pulls = [link("scope", "project"), link("time", "project"), link("cost", "project")];

export const tripleConstraint: StepLesson = {
  slug: "pm-scope-time-cost",
  module: "pm-plan",
  title: "Scope, time and cost: you cannot fix all three",
  summary: "Every project is a trade between what is built, when it is ready and what it costs. See what happens when a client asks for more and nothing else moves.",
  minutes: 8,
  level: "Beginner",
  learn: [
    { text: "The three things that pull on every project", atStep: 2 },
    { text: "Why adding scope always costs something", atStep: 3 },
    { text: "The three honest answers to \"can you add this?\"", atStep: 4 },
    { text: "The question to ask on day one", atStep: 6 },
  ],
  steps: [
    {
      short: "The ask",
      kind: "problem",
      title: "\"Can you just add six more features?\"",
      body: [
        "You are running a project to launch an online shop: 20 features, 12 weeks, a budget of $60,000. In week four the client asks for six more features.",
        "They also say the launch date cannot move, and there is no more money. It sounds like a small request. It is the most common way projects fail.",
      ],
      predict: {
        question: "Six features are added. The date and the budget stay the same. What is most likely to suffer?",
        options: ["Nothing, if the team works harder", "The quality of what is delivered", "Only the team's mood"],
        answer: 1,
        why: "The work has to come from somewhere. If time and money are fixed, it comes out of testing, polish and care.",
      },
      scene: { stats: [stat("Scope", "20 features"), stat("Time", "12 weeks"), stat("Budget", "$60,000")], nodes: [node("client", "Client", "people", 0, undefined, "wants 6 more"), project()], links: [link("client", "project", "feeds", "asks")] },
    },
    {
      short: "Three pulls",
      kind: "technique",
      title: "Three things pull on every project",
      body: [
        "Scope is what will be delivered. Time is when it will be ready. Cost is the money and people it takes. Together they are called the triple constraint.",
        "They are tied together. A plan is a statement that this much scope fits in this much time for this much cost. Change one, and at least one other has to change.",
      ],
      callout: { kind: "key", text: "Scope, time and cost are three ends of one rope. Pull one and the others move." },
      changes: [{ sign: "+", text: "Scope: 20 features" }, { sign: "+", text: "Time: 12 weeks" }, { sign: "+", text: "Cost: $60,000" }],
      scene: { stats: [stat("Scope", "20 features"), stat("Time", "12 weeks"), stat("Budget", "$60,000")], nodes: [...three("20 features", "12 weeks", "$60,000"), project()], links: pulls },
    },
    {
      short: "More scope",
      kind: "problem",
      title: "Add scope, and the plan no longer adds up",
      body: [
        "Twenty features took 12 weeks of the team's time. Twenty-six features take about 15 or 16. Nothing about the team changed, so the sum is simple.",
        "If you say yes and change nothing else, the plan is now a wish. The project is late from this moment; you just will not see it for a few weeks.",
      ],
      changes: [{ sign: "~", text: "Scope: 20 → 26 features" }, { sign: "~", text: "The project is now running late" }],
      scene: { stats: [stat("Scope", "26 features", "bad"), stat("Time", "12 weeks"), stat("Budget", "$60,000")], nodes: [node("scope", "Scope", "doc", 1, "late", "26 features"), node("time", "Time", "milestone", 1, undefined, "12 weeks"), node("cost", "Cost", "task", 1, undefined, "$60,000"), project("late", "does not fit")], links: pulls },
    },
    {
      short: "Three answers",
      kind: "solution",
      title: "The three honest answers",
      body: [
        "You can say yes, in three ways. Take more time: launch in week 15. Spend more: add people, at about $15,000. Or swap: add the six and drop six others of the same size.",
        "Each is a real yes. What you cannot honestly say is yes with none of the three. Your job is to put the choice in front of the client, with the numbers.",
      ],
      callout: { kind: "key", text: "Never answer a scope request with yes or no. Answer with the options and what each one costs." },
      changes: [{ sign: "+", text: "Option: 15 weeks" }, { sign: "+", text: "Option: $75,000" }, { sign: "+", text: "Option: swap six features" }],
      scene: { stats: [stat("Scope", "26 features"), stat("Options", "3", "good")], nodes: [node("client", "Client", "people", 0, undefined, "chooses"), node("t", "More time", "milestone", 2, "new", "15 weeks"), node("c", "More money", "task", 2, "new", "$75,000"), node("s", "Swap scope", "doc", 2, "new", "drop 6 others"), project(undefined, "fits again")], links: [link("client", "t"), link("client", "c"), link("client", "s"), link("t", "project", "feeds"), link("c", "project", "feeds"), link("s", "project", "feeds")] },
    },
    {
      short: "Quality",
      kind: "problem",
      title: "The hidden fourth: quality",
      body: [
        "When all three are held fixed and the work still grows, something gives anyway. It is quality: tests skipped, corners cut, bugs shipped.",
        "Quality is the one nobody agreed to reduce and nobody measures until after launch. That is why it is the one that pays.",
      ],
      callout: { kind: "watch", text: "\"We will just work harder\" is not a fourth option. It works for a week or two, and then mistakes and tiredness cost more than the hours gained." },
      changes: [{ sign: "~", text: "Quality drops, unplanned" }],
      scene: { stats: [stat("Scope", "26 features", "bad"), stat("Time", "12 weeks"), stat("Budget", "$60,000"), stat("Bugs at launch", "many", "bad")], nodes: [...three("26 features", "fixed", "fixed"), node("quality", "Quality", "risk", 3, "down", "tests skipped"), node("project", "Shop website", "goal", 4, "late", "launches broken")], links: [link("scope", "quality", "feeds"), link("time", "quality", "feeds"), link("cost", "quality", "feeds"), link("quality", "project", "feeds")] },
    },
    {
      short: "Day one",
      kind: "technique",
      title: "Ask on day one which one is fixed",
      body: [
        "On most projects one of the three truly cannot move. A shop that must open before Christmas has a fixed date. A grant has a fixed budget. A legal requirement has fixed scope.",
        "Ask the person paying, at the start: which one is fixed, and which may flex? Write the answer down. Then every later request already has its answer.",
      ],
      callout: { kind: "know", text: "Agile projects usually fix time and cost (the team, for a number of sprints) and let scope flex. Fixed-price contracts fix scope and cost, and time takes the strain." },
      changes: [{ sign: "~", text: "Time: fixed" }, { sign: "~", text: "Scope: may flex" }],
      scene: { stats: [stat("Fixed", "launch date", "good"), stat("May flex", "scope", "good")], nodes: [node("scope", "Scope", "doc", 1, "idle", "may flex"), node("time", "Time", "milestone", 1, "key", "fixed: Christmas"), node("cost", "Cost", "task", 1, undefined, "some room"), project(undefined, "everyone agrees")], links: pulls },
    },
    {
      short: "Recap",
      kind: "recap",
      title: "One rope, three ends",
      body: [
        "Scope, time and cost are tied together. A change to one must be paid for by another, or quality pays without anyone deciding it should.",
        "Meet every request with the options and their cost, and know from day one which of the three is fixed.",
      ],
      scene: { stats: [stat("Scope", "26 features"), stat("Time", "12 weeks", "good"), stat("Budget", "$60,000", "good")], nodes: [node("scope", "Scope", "doc", 1, "done", "6 swapped in"), node("time", "Time", "milestone", 1, "done", "12 weeks"), node("cost", "Cost", "task", 1, "done", "$60,000"), project(undefined, "fits")], links: pulls },
    },
  ],
  quiz: [
    {
      question: "A client adds work and says the date and budget cannot change. What should you do first?",
      options: ["Agree, and ask the team to work longer hours", "Refuse the request", "Show the options and what each costs", "Quietly reduce testing"],
      answer: 2,
      why: "More time, more money or less of something else: the client chooses. Agreeing with nothing changed only hides the cost.",
    },
    {
      question: "When scope grows and time and cost are both held fixed, what usually gives?",
      options: ["Quality", "Nothing", "The contract", "The number of meetings"],
      answer: 0,
      why: "The extra work comes out of testing and care, because those are the parts nobody is measuring until launch.",
    },
    {
      question: "Why ask at the start which of the three is fixed?",
      options: ["It is required by law", "So that later requests already have their answer", "To make the plan longer", "So the team can be blamed later"],
      answer: 1,
      why: "If the date is fixed, a new request is answered with scope or money. Knowing that in advance turns an argument into a choice.",
    },
  ],
};
