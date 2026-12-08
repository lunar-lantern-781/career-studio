import type { StepLesson } from "../course";
import { link, node, stat } from "../steps/build";

const project = (note = "the project") => node("project", "Shop website", "goal", 2, undefined, note);
const people = (o: { sponsor?: string; sales?: string; staff?: string; it?: string; salesState?: "late" | "key" | "done" } = {}) => [
  node("sponsor", "Sponsor", "people", 0, undefined, o.sponsor ?? "pays for it"),
  node("sales", "Head of Sales", "people", 0, o.salesState, o.sales ?? "owns the targets"),
  node("staff", "Shop staff", "people", 4, undefined, o.staff ?? "will use it daily"),
  node("it", "IT support", "people", 4, undefined, o.it ?? "will run it"),
];
const touches = [link("sponsor", "project"), link("sales", "project"), link("project", "staff"), link("project", "it")];

export const stakeholders: StepLesson = {
  slug: "pm-stakeholders",
  module: "pm-people",
  title: "Stakeholders: who needs what from you",
  summary: "A project can be on time and on budget and still be called a failure by someone who was never asked. Learn to find those people early and decide how to treat each.",
  minutes: 9,
  level: "Beginner",
  learn: [
    { text: "Who counts as a stakeholder", atStep: 2 },
    { text: "How to sort them by power and interest", atStep: 3 },
    { text: "What each group needs from you", atStep: 4 },
    { text: "RACI: who does, who decides, who is asked, who is told", atStep: 6 },
  ],
  steps: [
    {
      short: "The surprise",
      kind: "problem",
      title: "On time, on budget, and still a failure",
      body: [
        "The shop launches on the day planned, for the money planned. A week later the Head of Sales tells the board it is unusable: it cannot handle the discount codes her team relies on.",
        "She was never asked what she needed. She found out about the project from an email on launch day. She has the ear of the board, and she is right.",
      ],
      predict: {
        question: "Who should have been identified as a stakeholder at the start?",
        options: ["Only the person paying", "Only the project team", "Everyone the project affects or who can affect it"],
        answer: 2,
        why: "The Head of Sales neither paid for it nor built it. But it changed her team's work, and she could stop it. Both make her a stakeholder.",
      },
      scene: { stats: [stat("Delivered", "on time", "good"), stat("Judged", "a failure", "bad")], nodes: [node("sales", "Head of Sales", "people", 0, "late", "never asked"), project("launched"), node("board", "Board", "people", 4, undefined, "hears: unusable")], links: [link("project", "sales", "blocked"), link("sales", "board", "feeds", "complains")] },
    },
    {
      short: "Who",
      kind: "technique",
      title: "List everyone the project touches",
      body: [
        "A stakeholder is anyone who is affected by the project or can affect it. Start by asking: who pays, who uses it, who runs it afterwards, whose work changes, and who can say no?",
        "For the shop: the sponsor who pays, the Head of Sales whose targets depend on it, the shop staff who will use it every day, and IT support who will keep it running.",
      ],
      callout: { kind: "watch", text: "The people most often missed are those who inherit the result: support, operations, finance, legal. They rarely attend the kick-off and can always block the launch." },
      changes: [{ sign: "+", text: "Four stakeholders, found in week one" }],
      scene: { stats: [stat("Stakeholders", "4")], nodes: [...people(), project()], links: touches },
    },
    {
      short: "Sort",
      kind: "technique",
      title: "Sort them by power and interest",
      body: [
        "You cannot give everyone the same attention, so ask two questions of each. Power: how much can they change or stop the project? Interest: how much do they care how it turns out?",
        "The sponsor has high power and high interest. The Head of Sales has high power, and her interest is higher than anyone guessed. Shop staff have little power but a lot of interest. IT has some power and, so far, little interest.",
      ],
      changes: [{ sign: "~", text: "Each one placed by power and interest" }],
      scene: { stats: [stat("High power", "2"), stat("High interest", "3")], nodes: [...people({ sponsor: "power ↑ interest ↑", sales: "power ↑ interest ↑", staff: "power ↓ interest ↑", it: "power ↑ interest ↓", salesState: "key" }), project()], links: touches },
    },
    {
      short: "Four ways",
      kind: "solution",
      title: "Each group needs something different",
      body: [
        "High power, high interest: manage closely. Involve them in decisions. High power, low interest: keep satisfied. Do not flood them, and never surprise them.",
        "Low power, high interest: keep informed. They are your early warning and your future users. Low power, low interest: keep an eye on them, with little effort.",
      ],
      callout: { kind: "key", text: "Manage closely, keep satisfied, keep informed, monitor. Where someone sits decides how much of your time they get." },
      changes: [{ sign: "~", text: "Sponsor and Sales: manage closely" }, { sign: "~", text: "Staff: keep informed. IT: keep satisfied" }],
      scene: { stats: [stat("Manage closely", "2"), stat("Keep informed", "1"), stat("Keep satisfied", "1")], nodes: [...people({ sponsor: "manage closely", sales: "manage closely", staff: "keep informed", it: "keep satisfied", salesState: "key" }), project()], links: touches },
    },
    {
      short: "A plan",
      kind: "technique",
      title: "Turn it into a communication plan",
      body: [
        "For each stakeholder write three things: what they need to know, how they will hear it, and how often. The sponsor gets a one-page report every week. The Head of Sales joins a fortnightly demo and signs off the discount rules.",
        "Shop staff get a monthly update and a hands-on trial before launch. IT gets the hand-over plan a month ahead, not a day.",
      ],
      callout: { kind: "know", text: "Ask people how they want to hear from you. A director who never reads reports will read two lines in a message." },
      changes: [{ sign: "+", text: "What, how and how often, for each" }],
      scene: { stats: [stat("Planned contacts", "4 of 4", "good")], nodes: [...people({ sponsor: "weekly report", sales: "fortnightly demo", staff: "monthly + a trial", it: "hand-over plan", salesState: "done" }), project()], links: [link("project", "sponsor", "feeds"), link("project", "sales", "feeds"), link("project", "staff", "feeds"), link("project", "it", "feeds")] },
    },
    {
      short: "RACI",
      kind: "technique",
      title: "RACI: who does it, who decides, who is asked, who is told",
      body: [
        "For each important decision or deliverable, give people one of four letters. Responsible: does the work. Accountable: answers for it and signs it off. Consulted: asked before. Informed: told after.",
        "For the discount rules: the developer is Responsible, the Head of Sales is Accountable, shop staff are Consulted, the sponsor is Informed. Had this existed, launch day would have held no surprise.",
      ],
      callout: { kind: "watch", text: "Exactly one person is Accountable for each thing. Two means nobody is; none means it will not be decided." },
      changes: [{ sign: "+", text: "One Accountable person for discounts" }],
      scene: { stats: [stat("Accountable", "exactly 1", "good")], nodes: [node("dev", "Developer", "people", 0, undefined, "R: does it"), node("sales", "Head of Sales", "people", 0, "key", "A: signs it off"), node("rules", "Discount rules", "doc", 2, undefined, "one deliverable"), node("staff", "Shop staff", "people", 4, undefined, "C: asked before"), node("sponsor", "Sponsor", "people", 4, undefined, "I: told after")], links: [link("dev", "rules", "feeds"), link("sales", "rules", "feeds"), link("rules", "staff"), link("rules", "sponsor")] },
    },
    {
      short: "Recap",
      kind: "recap",
      title: "Find them early, and decide how to treat each",
      body: [
        "A stakeholder is anyone the project affects or who can affect it. List them at the start, sort them by power and interest, and give each what that position calls for.",
        "Write down how and how often each will hear from you, and for each key decision make exactly one person accountable.",
      ],
      scene: { stats: [stat("Stakeholders", "4"), stat("Surprised at launch", "0", "good")], nodes: [...people({ sponsor: "manage closely", sales: "manage closely", staff: "keep informed", it: "keep satisfied", salesState: "done" }), project("launched, accepted")], links: touches },
    },
  ],
  quiz: [
    {
      question: "Who is a stakeholder?",
      options: ["Only people who pay for the project", "Anyone the project affects or who can affect it", "Only the project team", "Only senior managers"],
      answer: 1,
      why: "That includes users, the people who will run the result, and anyone who can block it, whether or not they pay or build.",
    },
    {
      question: "A director can stop your project but has little interest in its details. How do you treat them?",
      options: ["Send them every report", "Ignore them", "Put them on the daily call", "Keep them satisfied, and never surprise them"],
      answer: 3,
      why: "High power and low interest: enough contact that they stay content, and no surprises, without taking their time.",
    },
    {
      question: "In a RACI chart, how many people should be Accountable for one deliverable?",
      options: ["Exactly one", "At least two", "The whole team", "It does not matter"],
      answer: 0,
      why: "One person answers for it. With two, each assumes the other will; with none, nobody decides.",
    },
  ],
};
