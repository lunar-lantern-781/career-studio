import type { StepLesson } from "../course";
import { awsHighAvailability } from "../lessons/awsHighAvailability";
import { link, node, stat } from "./build";

const users = node("users", "Users", "people", 0);
const alb = (state?: "new") => node("alb", "Load balancer", "balancer", 1, state, "ALB");

export const survivingFailure: StepLesson = {
  slug: "surviving-a-failure-on-aws",
  module: "cloud",
  title: "Surviving a failure on AWS",
  summary: "Availability zones, health checks and Auto Scaling: how an application keeps running when a server, or a whole data center, stops.",
  minutes: 10,
  level: "Beginner",
  learn: [
    { text: "What an availability zone is", atStep: 2 },
    { text: "What the load balancer does when a server fails", atStep: 4 },
    { text: "What Auto Scaling does, and how it differs", atStep: 5 },
    { text: "Why the database needs a standby too", atStep: 6 },
  ],
  steps: [
    {
      short: "One building",
      kind: "problem",
      title: "Everything in one building",
      body: [
        "The shop runs on two servers on AWS (EC2 instances), both in the same data center. One night that building loses power.",
        "Both servers go at once. Having two did not help, because they shared the thing that failed.",
      ],
      callout: { kind: "watch", text: "Two copies only protect you if they do not fail together." },
      scene: {
        stats: [stat("Servers running", "0 of 2", "bad"), stat("Errors", "100%", "bad")],
        nodes: [users, node("a", "Server 1", "server", 3, "down", "zone A"), node("b", "Server 2", "server", 3, "down", "zone A")],
        links: [link("users", "a", "blocked"), link("users", "b", "blocked")],
      },
    },
    {
      short: "Two zones",
      kind: "solution",
      title: "Spread across availability zones",
      body: [
        "An AWS region, such as Ohio, is made of several availability zones: separate data centers with their own power and network, a few miles apart.",
        "Put one server in zone A and one in zone B. Now a failure in one building leaves the other running.",
      ],
      callout: { kind: "key", text: "Availability zone: an independent data center within a region. Use at least two." },
      changes: [{ sign: "~", text: "Server 2 moved to zone B" }, { sign: "+", text: "Load balancer across both zones" }],
      scene: {
        stats: [stat("Zones in use", "2", "good"), stat("Servers running", "2 of 2", "good")],
        nodes: [users, alb("new"), node("a", "Server 1", "server", 3, "ok", "zone A"), node("b", "Server 2", "server", 3, "new", "zone B")],
        links: [link("users", "alb", "request"), link("alb", "a", "request"), link("alb", "b", "request")],
      },
    },
    {
      short: "Normal day",
      kind: "technique",
      title: "A normal day",
      body: [
        "The load balancer (an Application Load Balancer, ALB) splits requests between the two servers and keeps checking that each one answers.",
        "At 100 requests a second, each server handles 50. There is plenty of room.",
      ],
      scene: {
        stats: [stat("Requests a second", "100"), stat("Each server", "50", "good"), stat("Healthy servers", "2")],
        nodes: [users, alb(), node("a", "Server 1", "server", 3, "ok", "50 a second"), node("b", "Server 2", "server", 3, "ok", "50 a second")],
        links: [link("users", "alb", "request"), link("alb", "a", "request"), link("alb", "b", "request")],
      },
    },
    {
      short: "A failure",
      kind: "problem",
      title: "A server fails",
      body: [
        "Server 1 stops answering. The load balancer's health checks notice within seconds and stop sending it requests. Server 2 takes everything.",
        "Users are still served. But there is now one server and no spare: one more failure and the shop is down.",
      ],
      callout: { kind: "know", text: "The load balancer only routes around a failed server. It does not repair or replace it." },
      changes: [{ sign: "-", text: "Server 1 down" }, { sign: "~", text: "Server 2: 50 → 100 a second" }],
      scene: {
        stats: [stat("Requests a second", "100"), stat("Healthy servers", "1", "bad"), stat("Errors", "0%", "good")],
        nodes: [users, alb(), node("a", "Server 1", "server", 3, "down", "zone A"), node("b", "Server 2", "server", 3, "ok", "100 a second")],
        links: [link("users", "alb", "request"), link("alb", "a", "probe", "no answer"), link("alb", "b", "request")],
      },
    },
    {
      short: "Replace it",
      kind: "solution",
      title: "Auto Scaling replaces it",
      body: [
        "An Auto Scaling group is told how many healthy servers you want: here, two. It sees only one, so it starts a new one from a saved template.",
        "A few minutes later the new server passes its health check and joins the pool. Nobody was woken up.",
      ],
      callout: { kind: "key", text: "Load balancer: sends traffic only to healthy servers. Auto Scaling: keeps the number of healthy servers where you set it." },
      changes: [{ sign: "+", text: "Replacement server started" }, { sign: "~", text: "Back to 50 a second each" }],
      scene: {
        stats: [stat("Wanted", "2 servers"), stat("Healthy servers", "2", "good"), stat("Each server", "50", "good")],
        nodes: [users, alb(), node("a", "Server 1", "server", 3, "down", "being removed"), node("b", "Server 2", "server", 3, "ok", "50 a second"), node("c", "Server 3", "server", 3, "new", "replacement")],
        links: [link("users", "alb", "request"), link("alb", "b", "request"), link("alb", "c", "request")],
      },
    },
    {
      short: "The database",
      kind: "technique",
      title: "The database needs a standby too",
      body: [
        "Servers are easy to replace because they hold no data. The database is different: lose it and you lose the orders.",
        "So the database (RDS) runs as a primary in one zone with a standby in the other, which receives every write as it happens. If the primary is lost, the standby takes over.",
      ],
      callout: { kind: "know", text: "The standby is for taking over, not for sharing the reading work. That is a read replica, a different feature." },
      changes: [{ sign: "+", text: "Database primary and standby" }],
      scene: {
        stats: [stat("Zones in use", "2", "good"), stat("Copies of the data", "2", "good")],
        nodes: [users, alb(), node("b", "Server 2", "server", 2, "ok", "zone B"), node("c", "Server 3", "server", 2, "ok", "zone A"), node("db", "RDS primary", "database", 4, "ok", "zone A"), node("sb", "RDS standby", "database", 4, "idle", "zone B")],
        links: [link("users", "alb", "request"), link("alb", "b", "request"), link("alb", "c", "request"), link("b", "db", "request"), link("c", "db", "request"), link("db", "sb", "copy", "every write")],
      },
    },
    {
      short: "Try it",
      kind: "try",
      title: "Your turn: break it",
      body: [
        "Raise the traffic, fail the server in zone A, and switch Auto Scaling on and off.",
        "Try this: 600 requests a second with a failed server, first with Auto Scaling on and then with it off. One server serves about 300 well.",
      ],
      simulation: "ha_architecture",
      scene: { stats: [], nodes: [users, alb()], links: [link("users", "alb")] },
    },
    {
      short: "Recap",
      kind: "recap",
      title: "Recap",
      body: [
        "Run copies in at least two availability zones. The load balancer sends traffic only to healthy servers; Auto Scaling replaces the ones that fail; the database keeps a standby in the other zone.",
        "It costs about twice as much as one of everything. That is the price of staying up when something breaks.",
      ],
      scene: {
        stats: [stat("Zones in use", "2", "good"), stat("Healthy servers", "2", "good")],
        nodes: [users, alb(), node("b", "Server 2", "server", 2, "ok", "zone B"), node("c", "Server 3", "server", 2, "ok", "zone A"), node("db", "RDS primary", "database", 4), node("sb", "RDS standby", "database", 4, "idle")],
        links: [link("users", "alb", "request"), link("alb", "b", "request"), link("alb", "c", "request"), link("b", "db", "request"), link("c", "db", "request"), link("db", "sb", "copy")],
      },
    },
  ],
  quiz: awsHighAvailability.quiz.slice(0, 3),
  deeper: awsHighAvailability,
};
