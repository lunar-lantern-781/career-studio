import type { StepLesson } from "../course";
import { loadBalancing } from "../lessons/loadBalancing";
import { link, node, stat } from "./build";

const users = node("users", "Users", "people", 0);
const lb = (note: string, state?: "new" | "down") => node("lb", "Load balancer", "balancer", 2, state, note);

export const loadBalancingSteps: StepLesson = {
  slug: "load-balancing",
  module: "scalability",
  title: "Load balancing",
  summary: "One address in front of many servers, and the rules for which server gets each request.",
  minutes: 10,
  level: "Beginner",
  learn: [
    { text: "Why several servers need one front door", atStep: 2 },
    { text: "Round robin, and when it goes wrong", atStep: 4 },
    { text: "Least connections", atStep: 5 },
    { text: "How health checks hide a failed server from users", atStep: 6 },
  ],
  steps: [
    {
      short: "Idle servers",
      kind: "problem",
      title: "Three servers, one doing the work",
      body: [
        "We added two servers, but the shop's name still points at Server A. Every request goes there. B and C are switched on, paid for, and doing nothing.",
        "More servers only help if requests actually reach them.",
      ],
      scene: {
        stats: [stat("Requests a second", "600"), stat("Server A CPU", "100%", "bad"), stat("B and C CPU", "2%")],
        nodes: [users, node("a", "Server A", "server", 4, "busy", "CPU 100%"), node("b", "Server B", "server", 4, "idle", "CPU 2%"), node("c", "Server C", "server", 4, "idle", "CPU 2%")],
        links: [link("users", "a", "heavy")],
      },
    },
    {
      short: "Front door",
      kind: "solution",
      title: "Put a load balancer in front",
      body: [
        "A load balancer takes over the public address. Users connect to it; for each request it picks a server, passes the request on, and returns the answer.",
        "Users never learn which server answered, so servers can be added, removed or replaced without anyone outside noticing.",
      ],
      callout: { kind: "key", text: "The group of servers behind a load balancer is called its pool." },
      changes: [{ sign: "+", text: "Load balancer" }, { sign: "~", text: "CPU about 35% on each server" }],
      scene: {
        stats: [stat("Requests a second", "600"), stat("CPU each", "35%", "good"), stat("Healthy servers", "3 of 3")],
        nodes: [users, lb("one address", "new"), node("a", "Server A", "server", 4, "ok", "CPU 35%"), node("b", "Server B", "server", 4, "ok", "CPU 35%"), node("c", "Server C", "server", 4, "ok", "CPU 35%")],
        links: [link("users", "lb", "request"), link("lb", "a", "request"), link("lb", "b", "request"), link("lb", "c", "request")],
      },
    },
    {
      short: "Take turns",
      kind: "technique",
      title: "Round robin: take turns",
      body: [
        "How does it pick? The simplest rule is round robin: A, then B, then C, then A again.",
        "It needs no knowledge of the servers, and it is fair as long as the servers are the same size and every request is about the same amount of work.",
      ],
      callout: { kind: "know", text: "Weighted round robin gives a bigger server more turns, for example three for every one." },
      changes: [{ sign: "~", text: "Rule: round robin" }],
      scene: {
        stats: [stat("Rule", "Round robin"), stat("CPU each", "35%", "good")],
        nodes: [users, lb("round robin"), node("a", "Server A", "server", 4, "ok", "turn 1, 4, 7"), node("b", "Server B", "server", 4, "ok", "turn 2, 5, 8"), node("c", "Server C", "server", 4, "ok", "turn 3, 6, 9")],
        links: [link("users", "lb", "request"), link("lb", "a", "request"), link("lb", "b", "request"), link("lb", "c", "request")],
      },
    },
    {
      short: "Uneven work",
      kind: "problem",
      title: "Not all requests are equal",
      body: [
        "Showing a product takes a few milliseconds. Building a yearly report takes several seconds. Round robin counts requests, not work.",
        "If the heavy ones happen to land on Server B, it drowns while A and C have time to spare.",
      ],
      callout: { kind: "watch", text: "Round robin does not know how busy a server is." },
      changes: [{ sign: "+", text: "Heavy report requests" }, { sign: "~", text: "Server B CPU 35% → 97%" }],
      scene: {
        stats: [stat("Rule", "Round robin"), stat("Server B CPU", "97%", "bad"), stat("Slowest answers", "1.2 s", "bad")],
        nodes: [users, lb("round robin"), node("a", "Server A", "server", 4, "ok", "CPU 20%"), node("b", "Server B", "server", 4, "busy", "CPU 97%"), node("c", "Server C", "server", 4, "ok", "CPU 20%")],
        links: [link("users", "lb", "request"), link("lb", "a", "request"), link("lb", "b", "heavy"), link("lb", "c", "request")],
      },
    },
    {
      short: "Least busy",
      kind: "technique",
      title: "Least connections: ask who is free",
      body: [
        "With least connections the load balancer keeps count of the requests each server is still working on, and gives the next one to the server with the fewest.",
        "A server stuck on slow work has more in progress, so it is passed over until it catches up. The load evens out by itself.",
      ],
      changes: [{ sign: "~", text: "Rule: least connections" }, { sign: "~", text: "Server B CPU 97% → 50%" }],
      scene: {
        stats: [stat("Rule", "Least connections"), stat("CPU each", "about 50%", "good"), stat("Slowest answers", "140 ms", "good")],
        nodes: [users, lb("least connections"), node("a", "Server A", "server", 4, "ok", "4 in progress"), node("b", "Server B", "server", 4, "ok", "5 in progress"), node("c", "Server C", "server", 4, "ok", "4 in progress")],
        links: [link("users", "lb", "request"), link("lb", "a", "request"), link("lb", "b", "request"), link("lb", "c", "request")],
      },
    },
    {
      short: "Health checks",
      kind: "technique",
      title: "Health checks route around failure",
      body: [
        "Every few seconds the load balancer asks each server a small question, such as `GET /health`. A server that fails several in a row is taken out of the pool, and put back when it answers again.",
        "Server C has just crashed. Its share goes to A and B, and users see nothing.",
      ],
      callout: { kind: "key", text: "Health checks plus spare capacity mean no one server is a single point of failure." },
      changes: [{ sign: "-", text: "Server C down" }, { sign: "~", text: "C taken out of the pool" }, { sign: "~", text: "Errors stay at 0%" }],
      scene: {
        stats: [stat("Healthy servers", "2 of 3"), stat("Errors", "0%", "good")],
        nodes: [users, lb("health checks"), node("a", "Server A", "server", 4, "ok", "CPU 55%"), node("b", "Server B", "server", 4, "ok", "CPU 55%"), node("c", "Server C", "server", 4, "down", "out of the pool")],
        links: [link("users", "lb", "request"), link("lb", "a", "request"), link("lb", "b", "request"), link("lb", "c", "probe", "no answer")],
      },
    },
    {
      short: "Try it",
      kind: "try",
      title: "Your turn: run the load balancer",
      body: [
        "Send requests one at a time and watch where each goes. Change the rule. Mark a server unhealthy and see its turns pass to the others.",
        "Try this: six requests with round robin, then take Server 1 out and send two more.",
      ],
      simulation: "load_balancer",
      scene: { stats: [], nodes: [users, lb("you choose")], links: [link("users", "lb")] },
    },
    {
      short: "Recap",
      kind: "recap",
      title: "Recap",
      body: [
        "A load balancer gives a pool of servers one address. Round robin takes turns; least connections follows how busy each server is. Health checks remove a failed server without users noticing.",
        "One question is left: the load balancer is now the one thing everything passes through. Keeping that from being a single point of failure is its own lesson.",
      ],
      scene: {
        stats: [stat("Healthy servers", "3 of 3", "good"), stat("Errors", "0%", "good")],
        nodes: [users, lb("one address"), node("a", "Server A", "server", 4), node("b", "Server B", "server", 4), node("c", "Server C", "server", 4)],
        links: [link("users", "lb", "request"), link("lb", "a", "request"), link("lb", "b", "request"), link("lb", "c", "request")],
      },
    },
  ],
  quiz: loadBalancing.quiz.slice(0, 3),
  deeper: loadBalancing,
};
