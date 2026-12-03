import type { StepLesson } from "../course";
import { link, node, stat } from "./build";

const you = node("you", "Your browser", "browser", 0);

export const requestPath: StepLesson = {
  slug: "what-happens-when-you-open-a-page",
  module: "fundamentals",
  title: "What happens when you open a page",
  summary: "Follow one click from your browser to a server and a database and back, and see where the time goes.",
  minutes: 8,
  level: "Beginner",
  learn: [
    { text: "What DNS is for", atStep: 2 },
    { text: "Why a connection is set up before any data moves", atStep: 3 },
    { text: "The path a request takes: browser, server, database and back", atStep: 5 },
    { text: "Where the time usually goes when a page is slow", atStep: 7 },
  ],
  steps: [
    {
      short: "The click",
      kind: "problem",
      title: "You press Enter. Then what?",
      body: [
        "You type `shop.example` and press Enter. A fraction of a second later a page appears. It feels like one thing, but several machines talked to each other to make it happen.",
        "Knowing those steps is the base for everything else: when something is slow or broken, it is slow or broken at one of them.",
      ],
      callout: { kind: "key", text: "A page load is a short conversation between machines. Each part takes time, and the times add up." },
      scene: { stats: [stat("Total so far", "0 ms")], nodes: [you], links: [] },
    },
    {
      short: "Find it",
      kind: "technique",
      title: "First, find the address",
      body: [
        "Computers find each other by number (an IP address such as `203.0.113.10`), not by name. So the browser first asks a DNS server: what is the number for `shop.example`?",
        "The answer is remembered for a while, so the next visit skips this step.",
      ],
      callout: { kind: "know", text: "DNS is the internet's phone book: names in, numbers out." },
      changes: [{ sign: "+", text: "DNS server" }, { sign: "~", text: "About 20 ms the first time" }],
      scene: { stats: [stat("DNS lookup", "20 ms"), stat("Total so far", "20 ms")], nodes: [you, node("dns", "DNS server", "dns", 1, "new")], links: [link("you", "dns", "request", "shop.example?")] },
    },
    {
      short: "Connect",
      kind: "technique",
      title: "Then, open a connection",
      body: [
        "Now the browser knows where the server is. Before sending anything real, the two agree to talk: a few short messages back and forth set up a connection and switch on encryption (the `https` part).",
        "This costs a couple of round trips. The further away the server, the longer each one takes.",
      ],
      callout: { kind: "watch", text: "Distance matters. A server on another continent adds delay to every round trip." },
      changes: [{ sign: "+", text: "Web server" }, { sign: "~", text: "Connection set up: about 40 ms" }],
      scene: { stats: [stat("DNS lookup", "20 ms"), stat("Connect", "40 ms"), stat("Total so far", "60 ms")], nodes: [you, node("dns", "DNS server", "dns", 1, "idle"), node("web", "Web server", "server", 2, "new")], links: [link("you", "web", "probe", "hello")] },
    },
    {
      short: "Ask",
      kind: "technique",
      title: "Send the request",
      body: [
        "Over that connection the browser sends an HTTP request: `GET /products`. It is a small piece of text saying what it wants.",
        "The server reads it and works out what to do. For a list of products, it does not have the answer itself. It has to ask the database.",
      ],
      changes: [{ sign: "~", text: "Request arrives at the server" }],
      scene: { stats: [stat("DNS lookup", "20 ms"), stat("Connect", "40 ms"), stat("Total so far", "65 ms")], nodes: [you, node("web", "Web server", "server", 2)], links: [link("you", "web", "request", "GET /products")] },
    },
    {
      short: "Fetch data",
      kind: "technique",
      title: "The server asks the database",
      body: [
        "The server sends a query to the database, which finds the rows and sends them back. The server turns them into a page (or JSON) and sends that to the browser.",
        "So one request from you became two hops: browser to server, and server to database.",
      ],
      callout: { kind: "key", text: "Most web requests follow this shape: browser, then server, then database, then back the same way." },
      changes: [{ sign: "+", text: "Database" }, { sign: "~", text: "Query takes about 30 ms" }],
      scene: { stats: [stat("Connect", "40 ms"), stat("Server and database", "45 ms"), stat("Total so far", "110 ms")], nodes: [you, node("web", "Web server", "server", 2), node("db", "Database", "database", 4, "new")], links: [link("you", "web", "request"), link("web", "db", "request", "query")] },
    },
    {
      short: "More files",
      kind: "technique",
      title: "One page is many requests",
      body: [
        "The page that comes back mentions other files: styles, scripts, images. The browser asks for each of them too, reusing the connection it already has.",
        "That is why a page can make dozens of requests, and why the first visit is slower than the second, when many of those files are already saved on your device.",
      ],
      changes: [{ sign: "~", text: "Images and scripts download: about 60 ms" }],
      scene: { stats: [stat("Server and database", "45 ms"), stat("Download", "60 ms"), stat("Total", "170 ms", "good")], nodes: [you, node("web", "Web server", "server", 2), node("db", "Database", "database", 4, "idle")], links: [link("you", "web", "request", "styles, images")] },
    },
    {
      short: "Slow query",
      kind: "problem",
      title: "Now one part gets slow",
      body: [
        "The shop grows to a million products and the same query now takes two seconds. Nothing else changed, but the page takes more than two seconds to appear.",
        "The server is not slow and the network is not slow. One step is, and everything waits for it.",
      ],
      callout: { kind: "watch", text: "Before fixing a slow page, measure which step is slow. It is very often the database." },
      changes: [{ sign: "~", text: "Query 30 ms → 2,000 ms" }, { sign: "~", text: "Total 170 ms → 2,140 ms" }],
      scene: { stats: [stat("Server and database", "2,015 ms", "bad"), stat("Download", "60 ms"), stat("Total", "2,140 ms", "bad")], nodes: [you, node("web", "Web server", "server", 2, "ok", "waiting"), node("db", "Database", "database", 4, "busy", "slow query")], links: [link("you", "web", "request"), link("web", "db", "heavy", "query")] },
    },
    {
      short: "Recap",
      kind: "recap",
      title: "Recap",
      body: [
        "Opening a page is: find the address (DNS), connect, send a request, let the server ask the database, get the answer, then fetch the other files.",
        "Each later lesson improves one of these steps: more servers, a cache in front of the database, a copy of the files closer to the user.",
      ],
      scene: { stats: [stat("Total", "170 ms", "good")], nodes: [you, node("dns", "DNS server", "dns", 1, "idle"), node("web", "Web server", "server", 2), node("db", "Database", "database", 4)], links: [link("you", "web", "request"), link("web", "db", "request")] },
    },
  ],
  quiz: [
    {
      question: "What does DNS do?",
      options: ["Encrypts the connection", "Turns a name like shop.example into the number computers use to find the server", "Stores the page so it loads faster", "Runs the database query"],
      answer: 1,
      why: "DNS only answers one question: what is the address for this name? Encryption, storing and querying are other parts of the path.",
    },
    {
      question: "A page takes 2 seconds. DNS is 20 ms, connecting 40 ms, the database query 1,900 ms. What do you fix first?",
      options: ["The database query", "Buy a faster network", "The DNS lookup", "Add more web servers"],
      answer: 0,
      why: "Nearly all the time is in one step. Making the others faster would save a few milliseconds out of two thousand.",
    },
    {
      question: "Why is the second visit to a site usually faster than the first?",
      options: ["The server recognises you", "The database is warmed up by your first visit only", "The address and many files are already remembered on your device", "The connection is no longer encrypted"],
      answer: 2,
      why: "The browser keeps the DNS answer and files like images and scripts for a while, so it does not have to fetch them again.",
    },
  ],
};
