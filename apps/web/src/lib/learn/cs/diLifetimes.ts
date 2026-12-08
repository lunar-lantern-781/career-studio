import type { CodeScene, StepLesson } from "../course";

/** The programs here use the standard dependency injection package, which a web project already has. */
const SETUP = `#:package Microsoft.Extensions.DependencyInjection@10.0.0
using Microsoft.Extensions.DependencyInjection;`;
const cs = (code: string, rest: Omit<CodeScene, "code" | "language" | "setup"> = {}): CodeScene => ({ code, language: "C#", setup: SETUP, ...rest });

const program = (register: string) => `var services = new ServiceCollection();
services.${register}<Counter>();
var provider = services.BuildServiceProvider();

var a = provider.GetRequiredService<Counter>();
var b = provider.GetRequiredService<Counter>();
a.Count++;
Console.WriteLine(b.Count);

class Counter { public int Count { get; set; } }`;

const SINGLETON = program("AddSingleton");
const TRANSIENT = program("AddTransient");

const SCOPED = `var services = new ServiceCollection();
services.AddScoped<Counter>();
var provider = services.BuildServiceProvider();

using var r1 = provider.CreateScope();
using var r2 = provider.CreateScope();
var a = r1.ServiceProvider.GetRequiredService<Counter>();
var b = r1.ServiceProvider.GetRequiredService<Counter>();
var c = r2.ServiceProvider.GetRequiredService<Counter>();
a.Count++;
Console.WriteLine($"{b.Count} {c.Count}");

class Counter { public int Count { get; set; } }`;

const CAPTIVE = `var services = new ServiceCollection();
services.AddSingleton<Report>();
services.AddScoped<Counter>();
var provider = services.BuildServiceProvider(true);

using var scope = provider.CreateScope();
var sp = scope.ServiceProvider;
var report = sp.GetRequiredService<Report>();

class Counter { public int Count { get; set; } }
class Report(Counter c) { public Counter Counter => c; }`;

export const diLifetimes: StepLesson = {
  slug: "cs-di-lifetimes",
  module: "cs-app",
  title: "Dependency injection lifetimes",
  summary: "Singleton, scoped and transient: how many copies of a service exist, who shares them, and the mistake that makes one user see another's data.",
  minutes: 10,
  level: "Intermediate",
  learn: [
    { text: "What registering and resolving a service mean", atStep: 2 },
    { text: "Singleton, transient and scoped, by how many objects each makes", atStep: 5 },
    { text: "Which lifetime to choose for what", atStep: 6 },
    { text: "Why a singleton must not hold a scoped service", atStep: 7 },
  ],
  steps: [
    {
      short: "How many?",
      kind: "problem",
      title: "Two requests for the same service",
      body: [
        "Line 2 registers `Counter` as a singleton. Lines 5 and 6 each ask the container for a `Counter`. Line 7 adds one to `a`.",
        "What does `b` show?",
      ],
      predict: {
        question: "What does line 8 print?",
        options: ["0", "1", "2", "It throws"],
        answer: 1,
        why: "A singleton is created once. Both requests returned the same object, so the count added through a is the count seen through b.",
      },
      code: cs(SINGLETON),
    },
    {
      short: "The container",
      kind: "technique",
      title: "You register; the container creates",
      body: [
        "With dependency injection you do not write `new Counter()`. You register the type once (line 2) and ask for it where it is needed (lines 5 and 6). The container builds it, and anything it needs in turn.",
        "The method you register with decides the lifetime: how many objects are made and who shares them. That one word is the subject of this lesson.",
      ],
      callout: { kind: "key", text: "Lifetime: how long one object is reused before the container makes another." },
      code: cs(SINGLETON, { line: [2, 5, 6], variables: [{ name: "a", value: "→ #1" }, { name: "b", value: "→ #1" }], objects: [{ id: "#1", value: "Counter (the only one)" }] }),
    },
    {
      short: "Singleton",
      kind: "technique",
      title: "Singleton: one for the whole application",
      body: [
        "`AddSingleton` makes one object the first time it is asked for and gives that same object to everyone, for as long as the application runs.",
        "So `a` and `b` are the same counter, and it prints 1. In a web application every request and every user shares it, at the same time.",
      ],
      callout: { kind: "watch", text: "A singleton is shared by all requests at once. It must hold no per-user data and must be safe to use from several threads." },
      code: cs(SINGLETON, { line: [7, 8], variables: [{ name: "a", value: "→ #1" }, { name: "b", value: "→ #1" }], objects: [{ id: "#1", value: "Counter { Count = 1 }", changed: true }], output: ["1"] }),
    },
    {
      short: "Transient",
      kind: "technique",
      title: "Transient: a new one every time",
      body: [
        "Change one word: `AddTransient`. Now every request to the container builds a fresh object.",
        "`a` and `b` are two different counters. Adding to `a` leaves `b` at 0. Nothing is shared, so nothing can leak between users, at the cost of creating more objects.",
      ],
      changes: [{ sign: "~", text: "AddSingleton → AddTransient" }, { sign: "~", text: "Printed: 1 → 0" }],
      code: cs(TRANSIENT, {
        line: [2, 7, 8],
        variables: [{ name: "a", value: "→ #1" }, { name: "b", value: "→ #2", changed: true }],
        objects: [{ id: "#1", value: "Counter { Count = 1 }", changed: true }, { id: "#2", value: "Counter { Count = 0 }", changed: true }],
        output: ["0"],
      }),
    },
    {
      short: "Scoped",
      kind: "technique",
      title: "Scoped: one per request",
      body: [
        "A scope is a unit of work. In ASP.NET Core each web request is a scope, created for you. Here `r1` and `r2` stand for two requests.",
        "Within `r1`, `a` and `b` are the same counter. `r2` gets its own. So it prints 1 and 0: shared inside a request, separate between requests.",
      ],
      callout: { kind: "key", text: "Scoped: everything handling one request sees the same object; the next request gets a new one." },
      changes: [{ sign: "~", text: "AddScoped, two scopes" }],
      code: cs(SCOPED, {
        line: [7, 8, 9],
        variables: [{ name: "a", value: "→ #1", scope: "request 1" }, { name: "b", value: "→ #1", scope: "request 1" }, { name: "c", value: "→ #2", scope: "request 2" }],
        objects: [{ id: "#1", value: "Counter { Count = 1 }", changed: true }, { id: "#2", value: "Counter { Count = 0 }" }],
        output: ["1 0"],
      }),
    },
    {
      short: "Choosing",
      kind: "technique",
      title: "Which lifetime for what",
      body: [
        "Scoped is the default for anything that works on behalf of a request: a database context, the current user, a unit of work. Singleton is for things that are costly to make and safe to share: configuration, a cache, an HTTP client factory.",
        "Transient suits small, stateless helpers. When unsure, choose scoped: it is the hardest to get wrong.",
      ],
      callout: { kind: "know", text: "Entity Framework's DbContext is registered as scoped: one per request, never shared between requests." },
      code: cs(SCOPED, { variables: [{ name: "a", value: "→ #1", scope: "request 1" }, { name: "c", value: "→ #2", scope: "request 2" }], objects: [{ id: "#1", value: "Counter { Count = 1 }" }, { id: "#2", value: "Counter { Count = 0 }" }], output: ["1 0"] }),
    },
    {
      short: "The trap",
      kind: "problem",
      title: "A singleton that holds a scoped service",
      body: [
        "`Report` is a singleton and its constructor asks for `Counter`, which is scoped. The singleton lives for ever, so the one `Counter` it was given would live for ever too, shared by every later request.",
        "With scope checking on, the container refuses to build it. Without that check it works silently, and one user's data appears in another's request.",
      ],
      callout: { kind: "watch", text: "A service may depend only on services that live at least as long as it does. Singleton → singleton only." },
      code: cs(CAPTIVE, { line: [2, 3, 8], output: ["System.InvalidOperationException: Cannot consume scoped service 'Counter' from singleton 'Report'."] }),
    },
    {
      short: "Recap",
      kind: "recap",
      title: "Recap",
      body: [
        "Singleton: one object for the whole application. Scoped: one per request. Transient: a new one each time it is asked for. The registration decides, not the class.",
        "A longer-lived service must never hold a shorter-lived one. In ASP.NET Core this check is on in development; keep it on.",
      ],
      code: cs(SCOPED, { output: ["1 0"] }),
    },
  ],
  quiz: [
    {
      question: "A service is registered with AddScoped. Two classes handling the same web request both ask for it. What do they get?",
      options: ["Two different objects", "The same object", "null for the second one", "It depends on which asks first"],
      answer: 1,
      why: "Scoped means one object per scope, and a web request is one scope, so everything in that request shares it.",
    },
    {
      question: "Which lifetime should a database context (DbContext) have in a web application?",
      options: ["Singleton, so connections are reused", "Transient, so it is always fresh", "Scoped: one per request", "It does not matter"],
      answer: 2,
      why: "A context tracks the changes of one unit of work and is not safe to share between requests. One per request is the standard registration.",
    },
    {
      question: "Why must a singleton not take a scoped service in its constructor?",
      options: ["It would be kept for the life of the application and shared by every request", "It makes startup slower", "Scoped services cannot be constructed twice", "The compiler forbids it"],
      answer: 0,
      why: "The singleton holds on to that one instance for ever, so a per-request object ends up shared between requests. The container can detect this at run time.",
    },
  ],
};
