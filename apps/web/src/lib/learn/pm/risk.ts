import type { StepLesson } from "../course";
import { link, node, stat } from "../steps/build";

const risks = (a?: string, b?: string, c?: string) => [node("supplier", "Supplier late", "risk", 1, undefined, a), node("leaver", "Key dev leaves", "risk", 1, undefined, b), node("logo", "Logo changes", "risk", 1, undefined, c)];
const project = (state?: "late", note = "launch in 9 wks") => node("project", "Shop website", "goal", 4, state, note);

export const risk: StepLesson = {
  slug: "pm-risk",
  module: "pm-people",
  title: "Risks: decide before they happen",
  summary: "Things will go wrong. The difference between a problem and a crisis is whether anyone thought about it first. Build a small risk register, step by step.",
  minutes: 9,
  level: "Beginner",
  learn: [
    { text: "The difference between a risk and an issue", atStep: 2 },
    { text: "How to score a risk by likelihood and impact", atStep: 3 },
    { text: "The four things you can do about a risk", atStep: 4 },
    { text: "What a risk register is, and what keeps it useful", atStep: 6 },
  ],
  steps: [
    {
      short: "Surprise",
      kind: "problem",
      title: "The payment provider is three weeks late",
      body: [
        "In week five the company supplying the shop's card payments says its approval will take three more weeks. Payments are on the critical path. The launch moves by three weeks.",
        "Everyone is surprised. But this supplier is late for most of its customers. Nobody on the project had asked.",
      ],
      predict: {
        question: "When is the cheapest time to deal with a problem like this?",
        options: ["When it happens", "Before it happens, while there are still choices", "After the project, in the review"],
        answer: 1,
        why: "In week one you could have chosen another supplier or applied early. In week five the only choice left is to be late.",
      },
      scene: { stats: [stat("Launch", "3 weeks late", "bad")], nodes: [node("supplier", "Supplier late", "risk", 1, "late", "+3 weeks"), project("late", "launch slips")], links: [link("supplier", "project", "feeds")] },
    },
    {
      short: "Risk or issue",
      kind: "technique",
      title: "A risk has not happened yet",
      body: [
        "A risk is something that might happen and would matter if it did. An issue is something that has happened. The supplier being late was a risk in week one and an issue in week five.",
        "You manage them differently. A risk gives you time to choose. An issue only lets you react. Risk management is the habit of looking for issues while they are still risks.",
      ],
      callout: { kind: "key", text: "Write a risk as: because of a cause, an event might happen, leading to an effect. \"Because the supplier is slow, approval may be late, delaying launch.\"" },
      changes: [{ sign: "+", text: "Three risks, written down" }],
      scene: { stats: [stat("Risks listed", "3"), stat("Issues", "0", "good")], nodes: [...risks(), project()], links: [link("supplier", "project", "feeds"), link("leaver", "project", "feeds"), link("logo", "project", "feeds")] },
    },
    {
      short: "Score",
      kind: "technique",
      title: "Score each one: likelihood times impact",
      body: [
        "You cannot act on every risk, so rank them. Give each a likelihood from 1 (rare) to 5 (almost certain) and an impact from 1 (a nuisance) to 5 (the project fails). Multiply.",
        "Supplier late: likely 4, impact 4, score 16. Key developer leaves: 2 × 5 = 10. The client changes the logo: 3 × 1 = 3. The scores are rough, and that is fine. They are for ranking, not for accounting.",
      ],
      changes: [{ sign: "~", text: "Supplier late: 16" }, { sign: "~", text: "Key dev leaves: 10" }, { sign: "~", text: "Logo changes: 3" }],
      scene: { stats: [stat("Highest score", "16", "bad"), stat("Scale", "1 to 25")], nodes: [node("supplier", "Supplier late", "risk", 1, "key", "4 × 4 = 16"), node("leaver", "Key dev leaves", "risk", 1, undefined, "2 × 5 = 10"), node("logo", "Logo changes", "risk", 1, "idle", "3 × 1 = 3"), project()], links: [link("supplier", "project", "feeds"), link("leaver", "project", "feeds"), link("logo", "project", "feeds")] },
    },
    {
      short: "Four answers",
      kind: "technique",
      title: "Four things you can do about a risk",
      body: [
        "Avoid it: change the plan so it cannot happen, such as using a payment provider that approves in days. Reduce it: make it less likely or less harmful, such as applying in week one.",
        "Transfer it: make it someone else's cost, with insurance or a contract penalty. Accept it: decide it is not worth acting on, and say so. Accepting is a decision. Ignoring is not.",
      ],
      callout: { kind: "watch", text: "Transferring a risk moves the cost, not the consequence. A penalty clause pays you money. It does not open your shop on time." },
      changes: [{ sign: "+", text: "Avoid, Reduce, Transfer, Accept" }],
      scene: { stats: [stat("Responses", "4")], nodes: [node("risk", "A risk", "risk", 0), node("avoid", "Avoid", "task", 2, undefined, "change the plan"), node("reduce", "Reduce", "task", 2, undefined, "act early"), node("transfer", "Transfer", "doc", 2, undefined, "contract, insure"), node("accept", "Accept", "doc", 2, undefined, "live with it"), node("plan", "Plan", "goal", 4, undefined, "updated")], links: [link("risk", "avoid"), link("risk", "reduce"), link("risk", "transfer"), link("risk", "accept"), link("avoid", "plan", "feeds"), link("reduce", "plan", "feeds")] },
    },
    {
      short: "Respond",
      kind: "solution",
      title: "Give each risk a response and an owner",
      body: [
        "Supplier late, score 16: reduce it. Apply for approval in week one, and have a second provider ready. Its owner is the technical lead.",
        "Key developer leaves, 10: reduce it by having two people work on payments together. Logo changes, 3: accept it. Each response becomes real work in the plan, with time and a name.",
      ],
      changes: [{ sign: "~", text: "Supplier late: 16 → 6 after acting" }, { sign: "~", text: "Key dev leaves: 10 → 4" }],
      scene: { stats: [stat("Highest score", "6", "good"), stat("Owned", "3 of 3", "good")], nodes: [node("supplier", "Supplier late", "risk", 1, "done", "apply wk 1: now 6"), node("leaver", "Key dev leaves", "risk", 1, "done", "pair up: now 4"), node("logo", "Logo changes", "risk", 1, "idle", "accepted: 3"), project(undefined, "launch holds")], links: [link("supplier", "project", "feeds"), link("leaver", "project", "feeds"), link("logo", "project", "feeds")] },
    },
    {
      short: "Register",
      kind: "technique",
      title: "The risk register, and the review that keeps it alive",
      body: [
        "The list you have built is a risk register: each risk, its score, its response, its owner. It can be a spreadsheet with six columns.",
        "It is only useful if it is looked at. Review it every week or two with the team: what is new, what has gone, what has changed score. A register written once and filed is decoration.",
      ],
      callout: { kind: "know", text: "The best source of risks is the people doing the work. Ask them: what are you worried about? What went wrong last time?" },
      scene: { stats: [stat("Risks", "3"), stat("Reviewed", "weekly", "good")], nodes: [node("team", "Team", "people", 0, undefined, "what worries you?"), node("register", "Risk register", "doc", 2, "key", "score, owner, plan"), node("review", "Weekly review", "milestone", 4, undefined, "new, gone, changed")], links: [link("team", "register", "feeds"), link("register", "review", "feeds")] },
    },
    {
      short: "Recap",
      kind: "recap",
      title: "Look for trouble while there are still choices",
      body: [
        "A risk is something that might happen. List them, score each by likelihood times impact, and choose a response for the highest: avoid, reduce, transfer or accept.",
        "Give each an owner, put the response in the plan, and review the register regularly. The aim is not a project without problems. It is a project without surprises.",
      ],
      scene: { stats: [stat("Highest score", "6", "good"), stat("Owned", "3 of 3", "good"), stat("Reviewed", "weekly", "good")], nodes: [...risks("reduced: 6", "reduced: 4", "accepted: 3"), project(undefined, "launch holds")], links: [link("supplier", "project", "feeds"), link("leaver", "project", "feeds"), link("logo", "project", "feeds")] },
    },
  ],
  quiz: [
    {
      question: "What is the difference between a risk and an issue?",
      options: ["A risk is bigger", "An issue is a risk that has happened", "A risk belongs to the client", "There is none"],
      answer: 1,
      why: "A risk might happen; an issue has. The point of managing risks is to act while there are still choices.",
    },
    {
      question: "A risk is unlikely (2 of 5) but would end the project (5 of 5). What is its score, and should you act?",
      options: ["3, so ignore it", "7, so watch it", "10, high enough to plan a response", "25, so stop the project"],
      answer: 2,
      why: "Likelihood times impact is 10. A rare risk with a severe effect still deserves a response.",
    },
    {
      question: "You decide a small risk is not worth acting on, and record that decision. Which response is this?",
      options: ["Accept", "Avoid", "Transfer", "Reduce"],
      answer: 0,
      why: "Accepting is a deliberate choice, written down. It is different from never having thought about it.",
    },
  ],
};
