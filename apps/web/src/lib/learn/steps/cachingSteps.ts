import type { StepLesson } from "../course";
import { link, node, stat } from "./build";

const users = node("users", "Users", "people", 0);
const app = (note?: string) => node("app", "App server", "server", 1, "ok", note);

export const cachingSteps: StepLesson = {
  slug: "caching",
  module: "caching",
  title: "Caching: remember the answer",
  summary: "Keep the result of slow work close by, so the next person who asks does not wait for it again.",
  minutes: 9,
  level: "Beginner",
  learn: [
    { text: "What a cache is and why it is fast", atStep: 2 },
    { text: "A hit, a miss, and the cache-aside pattern", atStep: 4 },
    { text: "Why cached data can be out of date, and what a time to live is", atStep: 6 },
    { text: "What to cache and what not to", atStep: 7 },
  ],
  steps: [
    {
      short: "Same question",
      kind: "problem",
      title: "The same question, a thousand times",
      body: [
        "The shop's home page shows the ten best sellers. Working that out means the database reads through a year of orders: 400 ms each time.",
        "A thousand visitors a minute ask the same question and get the same answer, and the database does the full work for every one of them.",
      ],
      scene: {
        stats: [stat("Home page", "420 ms", "bad"), stat("Database CPU", "90%", "bad"), stat("Queries a minute", "1,000")],
        nodes: [users, app(), node("db", "Database", "database", 4, "busy", "CPU 90%")],
        links: [link("users", "app", "request"), link("app", "db", "heavy", "best sellers?")],
      },
    },
    {
      short: "Remember it",
      kind: "solution",
      title: "Remember the answer",
      body: [
        "A cache is a small, very fast store, usually in memory, for answers you have already worked out. Redis is the common choice.",
        "Reading from memory takes about a millisecond. The database only has to do the slow work once in a while.",
      ],
      callout: { kind: "key", text: "A cache trades a little memory, and a little freshness, for a lot of speed." },
      changes: [{ sign: "+", text: "Cache" }],
      scene: {
        stats: [stat("Home page", "420 ms"), stat("Database CPU", "90%")],
        nodes: [users, app(), node("cache", "Cache", "cache", 3, "new", "empty"), node("db", "Database", "database", 4, "busy", "CPU 90%")],
        links: [link("users", "app", "request"), link("app", "cache"), link("app", "db", "heavy")],
      },
    },
    {
      short: "A miss",
      kind: "technique",
      title: "First time: a miss",
      body: [
        "The app looks in the cache first. The first time, the answer is not there. That is a cache miss.",
        "So it asks the database as before, and then saves the answer in the cache on the way out. This visitor waits the full 400 ms.",
      ],
      changes: [{ sign: "~", text: "Cache miss: ask the database" }, { sign: "~", text: "Answer saved in the cache" }],
      scene: {
        stats: [stat("This request", "421 ms"), stat("Cache", "miss")],
        nodes: [users, app("1. not in cache"), node("cache", "Cache", "cache", 3, "ok", "saving answer"), node("db", "Database", "database", 4, "ok", "2. query")],
        links: [link("users", "app", "request"), link("app", "cache", "probe", "miss"), link("app", "db", "request")],
      },
    },
    {
      short: "A hit",
      kind: "technique",
      title: "After that: a hit",
      body: [
        "The next visitor's request finds the answer in the cache. That is a cache hit: it comes back in a millisecond and the database is not asked at all.",
        "This look-first, fill-on-miss routine is called cache-aside, and it is the pattern you will use most.",
      ],
      callout: { kind: "know", text: "The hit rate is the share of requests answered from the cache. For a home page it can be above 99%." },
      changes: [{ sign: "~", text: "Home page 420 ms → 25 ms" }, { sign: "~", text: "Database CPU 90% → 15%" }],
      scene: {
        stats: [stat("Home page", "25 ms", "good"), stat("Database CPU", "15%", "good"), stat("Hit rate", "99%", "good")],
        nodes: [users, app("found in cache"), node("cache", "Cache", "cache", 3, "ok", "best sellers"), node("db", "Database", "database", 4, "idle", "not asked")],
        links: [link("users", "app", "request"), link("app", "cache", "request", "hit")],
      },
    },
    {
      short: "Stale",
      kind: "problem",
      title: "The answer goes out of date",
      body: [
        "A new product starts selling fast and belongs in the top ten. The database knows. The cache does not: it still holds the list it was given an hour ago.",
        "Visitors see old data, and nothing is technically broken. This is the price of a cache.",
      ],
      callout: { kind: "watch", text: "A cache is a copy. The moment the real data changes, the copy is wrong until something replaces it." },
      changes: [{ sign: "~", text: "Database has a new best seller" }, { sign: "~", text: "Cache still shows the old list" }],
      scene: {
        stats: [stat("Home page", "25 ms", "good"), stat("Shown to users", "out of date", "bad")],
        nodes: [users, app(), node("cache", "Cache", "cache", 3, "busy", "old list"), node("db", "Database", "database", 4, "ok", "new list")],
        links: [link("users", "app", "request"), link("app", "cache", "request", "hit (old)")],
      },
    },
    {
      short: "Expiry",
      kind: "solution",
      title: "Give every answer an expiry",
      body: [
        "The simplest fix is a time to live (TTL): store the answer with a lifetime, say five minutes. After that it is removed, the next request misses, and a fresh answer is loaded.",
        "The list is then never more than five minutes old. When data must be right immediately, delete the cached entry at the moment the data changes.",
      ],
      callout: { kind: "key", text: "Choosing a TTL is choosing how out of date you can afford to be." },
      changes: [{ sign: "+", text: "TTL of 5 minutes" }, { sign: "~", text: "At most 5 minutes out of date" }],
      scene: {
        stats: [stat("Home page", "25 ms", "good"), stat("Out of date by", "5 min at most", "good")],
        nodes: [users, app(), node("cache", "Cache", "cache", 3, "ok", "expires in 5 min"), node("db", "Database", "database", 4, "ok", "asked every 5 min")],
        links: [link("users", "app", "request"), link("app", "cache", "request", "hit"), link("app", "db", "probe", "refill")],
      },
    },
    {
      short: "What to cache",
      kind: "technique",
      title: "What to cache, and what not to",
      body: [
        "Cache what is read often, changes rarely, and is costly to work out: product pages, lists, settings, the result of a slow report.",
        "Do not cache what must be exact right now (a bank balance, stock at checkout) or what is different for every request, and never let one user's cached page be served to another.",
      ],
      callout: { kind: "watch", text: "If the cache goes down, every request falls through to the database at once. Plan for that load." },
      scene: {
        stats: [stat("Good to cache", "read often, changes rarely"), stat("Do not cache", "must be exact now")],
        nodes: [users, app(), node("cache", "Cache", "cache", 3, "ok", "product lists"), node("db", "Database", "database", 4, "ok", "balances, stock")],
        links: [link("users", "app", "request"), link("app", "cache", "request"), link("app", "db", "request")],
      },
    },
    {
      short: "Recap",
      kind: "recap",
      title: "Recap",
      body: [
        "A cache keeps answers in memory so slow work is not repeated. Look in the cache first; on a miss, ask the database and save the result (cache-aside).",
        "Cached data is a copy and goes out of date, so give it a time to live, or remove it when the data changes.",
      ],
      scene: {
        stats: [stat("Home page", "25 ms", "good"), stat("Hit rate", "99%", "good")],
        nodes: [users, app(), node("cache", "Cache", "cache", 3), node("db", "Database", "database", 4)],
        links: [link("users", "app", "request"), link("app", "cache", "request"), link("app", "db", "probe")],
      },
    },
  ],
  quiz: [
    {
      question: "What is a cache miss?",
      options: ["The cache server is down", "The answer was not in the cache, so it had to be fetched from the source", "The cache returned the wrong user's data", "The database refused the query"],
      answer: 1,
      why: "A miss just means the answer was not there yet (or had expired). The app then gets it from the database and usually stores it for next time.",
    },
    {
      question: "A product's price is cached with a TTL of one hour. The price changes. What do users see?",
      options: ["The new price at once", "An error until the cache is cleared", "Possibly the old price for up to an hour, unless the entry is removed when the price changes", "No price"],
      answer: 2,
      why: "The cache holds a copy and does not know the real data changed. It is replaced when the TTL runs out or when the application deletes it.",
    },
    {
      question: "Which is the best thing to cache?",
      options: ["A list of best sellers that is slow to work out and shown on every home page visit", "A customer's bank balance at the moment of payment", "A one-time password", "The remaining stock while someone is checking out"],
      answer: 0,
      why: "It is read constantly, changes slowly and is costly to compute. The others must be exact at that moment, so a slightly old copy is not acceptable.",
    },
  ],
};
