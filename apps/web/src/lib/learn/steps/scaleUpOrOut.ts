import type { StepLesson } from "../course";
import { link, node, stat } from "./build";

const users = (note: string) => node("users", "Users", "people", 0, "ok", note);

export const scaleUpOrOut: StepLesson = {
  slug: "one-server-is-not-enough",
  module: "scalability",
  title: "One server is not enough",
  summary: "What to do when traffic outgrows a server: make it bigger, or add more. And what each choice costs.",
  minutes: 7,
  level: "Beginner",
  learn: [
    { text: "What it looks like when a server is overloaded", atStep: 1 },
    { text: "Scaling up (vertical) and where it stops", atStep: 3 },
    { text: "Scaling out (horizontal) and what it needs", atStep: 5 },
    { text: "What a single point of failure is", atStep: 4 },
  ],
  steps: [
    {
      short: "Too busy",
      kind: "problem",
      title: "The shop gets popular",
      body: [
        "One server ran the shop comfortably for 1,000 users. A sale starts and 10,000 arrive. The server's processor is at 100% and requests queue up.",
        "Pages take seconds, then some fail. The code did not change. There is simply more work than one machine can do.",
      ],
      callout: { kind: "key", text: "Every server has a limit. Past it, requests wait, and waiting requests make things slower still." },
      scene: { stats: [stat("Users", "10,000"), stat("CPU", "100%", "bad"), stat("Errors", "12%", "bad")], nodes: [users("10,000"), node("s1", "Server", "server", 2, "busy", "CPU 100%")], links: [link("users", "s1", "heavy")] },
    },
    {
      short: "Scale up",
      kind: "solution",
      title: "Option one: a bigger server",
      body: [
        "The quickest fix is to move to a machine with more processors and memory. This is scaling up, or vertical scaling.",
        "Nothing about the application has to change, which is why it is usually the first thing to try.",
      ],
      changes: [{ sign: "~", text: "Server: 4 cores → 32 cores" }, { sign: "~", text: "CPU 100% → 40%" }],
      scene: { stats: [stat("Users", "10,000"), stat("CPU", "40%", "good"), stat("Errors", "0%", "good")], nodes: [users("10,000"), node("s1", "Bigger server", "server", 2, "new", "32 cores")], links: [link("users", "s1", "request")] },
    },
    {
      short: "The ceiling",
      kind: "problem",
      title: "Bigger has a ceiling",
      body: [
        "Traffic keeps growing. The next size up costs far more for each extra bit of power, and eventually there is no bigger machine to buy.",
        "You are back where you started, with one very expensive server at its limit.",
      ],
      callout: { kind: "watch", text: "Scaling up buys time. It does not remove the limit, it moves it." },
      changes: [{ sign: "~", text: "Users 10,000 → 100,000" }, { sign: "~", text: "CPU 40% → 100%" }],
      scene: { stats: [stat("Users", "100,000"), stat("CPU", "100%", "bad"), stat("Monthly cost", "very high", "bad")], nodes: [users("100,000"), node("s1", "Biggest server", "server", 2, "busy", "CPU 100%")], links: [link("users", "s1", "heavy")] },
    },
    {
      short: "One failure",
      kind: "problem",
      title: "And one server is one failure away",
      body: [
        "There is a second problem that size does not fix. When that one server stops, for a fault or just an update, the whole shop is gone.",
        "A part whose failure takes everything down is called a single point of failure.",
      ],
      callout: { kind: "key", text: "A single point of failure is any one thing that everything depends on." },
      changes: [{ sign: "-", text: "Server down" }, { sign: "~", text: "Errors 100%" }],
      scene: { stats: [stat("Users", "100,000"), stat("Errors", "100%", "bad")], nodes: [users("100,000"), node("s1", "Biggest server", "server", 2, "down")], links: [link("users", "s1", "blocked")] },
    },
    {
      short: "Scale out",
      kind: "solution",
      title: "Option two: more servers",
      body: [
        "The other way is to run several ordinary servers, each a copy of the application. This is scaling out, or horizontal scaling.",
        "Need more capacity? Add another. One fails? The others carry on. There is no ceiling in sight and no single machine to depend on.",
      ],
      changes: [{ sign: "+", text: "Three ordinary servers" }, { sign: "~", text: "CPU about 35% each" }],
      scene: {
        stats: [stat("Users", "100,000"), stat("Servers", "3"), stat("CPU each", "35%", "good")],
        nodes: [users("100,000"), node("a", "Server A", "server", 2, "new", "CPU 35%"), node("b", "Server B", "server", 2, "new", "CPU 35%"), node("c", "Server C", "server", 2, "new", "CPU 35%")],
        links: [link("users", "a", "request"), link("users", "b", "request"), link("users", "c", "request")],
      },
    },
    {
      short: "The catch",
      kind: "problem",
      title: "More servers bring new questions",
      body: [
        "Scaling out is not free. Something has to decide which server gets each request. And if a user's basket is kept in Server A's memory, their next request to Server B will not find it.",
        "Those two questions are the next lessons: load balancing, and keeping servers stateless.",
      ],
      callout: { kind: "know", text: "In practice teams do both: sensible server sizes, and several of them." },
      scene: {
        stats: [stat("Users", "100,000"), stat("Servers", "3")],
        nodes: [users("who goes where?"), node("a", "Server A", "server", 2, "ok", "has the basket"), node("b", "Server B", "server", 2, "ok", "no basket"), node("c", "Server C", "server", 2, "idle")],
        links: [link("users", "a"), link("users", "b"), link("users", "c")],
      },
    },
    {
      short: "Recap",
      kind: "recap",
      title: "Recap",
      body: [
        "Scaling up means a bigger machine: simple, quick, but with a ceiling and still one point of failure. Scaling out means more machines: no ceiling and it survives a failure, but it needs a way to share out requests and keep data in a shared place.",
        "Start simple, and scale out when you need capacity or cannot afford downtime.",
      ],
      scene: {
        stats: [stat("Servers", "3"), stat("CPU each", "35%", "good")],
        nodes: [users("100,000"), node("a", "Server A", "server", 2), node("b", "Server B", "server", 2), node("c", "Server C", "server", 2)],
        links: [link("users", "a", "request"), link("users", "b", "request"), link("users", "c", "request")],
      },
    },
  ],
  quiz: [
    {
      question: "What is scaling up (vertical scaling)?",
      options: ["Adding more servers", "Moving to a more powerful server", "Moving the database to another machine", "Adding a cache"],
      answer: 1,
      why: "Up means bigger: more processor and memory in one machine. Adding more machines is scaling out.",
    },
    {
      question: "Which problem does a bigger server NOT solve?",
      options: ["Slow pages under load", "Running out of memory", "The site going down when that server fails", "High CPU"],
      answer: 2,
      why: "However large, it is still one machine. If it stops, everything stops. Only having more than one fixes that.",
    },
    {
      question: "You scale out to three servers and users start losing their baskets. Why?",
      options: ["The basket is kept in one server's memory, and the next request went to a different server", "Three servers are too few", "The servers are too small", "The database is overloaded"],
      answer: 0,
      why: "Data kept inside one server is invisible to the others. It has to live somewhere all of them can reach.",
    },
  ],
};
