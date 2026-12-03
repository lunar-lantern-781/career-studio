import type { StepLesson } from "../course";
import { apiGateway } from "../lessons/apiGateway";
import { link, node, stat } from "./build";

const app = node("app", "Mobile app", "browser", 0);
const services = (orders?: "busy" | "idle") => [node("users", "Users service", "service", 4, "idle"), node("orders", "Orders service", "service", 4, orders ?? "ok"), node("products", "Products service", "service", 4, "idle")];
const gw = (note: string, state?: "new") => node("gw", "API gateway", "gateway", 2, state, note);

export const apiGatewaySteps: StepLesson = {
  slug: "api-gateway",
  module: "apis",
  title: "API gateway",
  summary: "One front door for many services: it checks who is calling, how often, and where the request should go.",
  minutes: 9,
  level: "Beginner",
  learn: [
    { text: "Why several services need one entry point", atStep: 2 },
    { text: "Authentication at the door, and what 401 means", atStep: 4 },
    { text: "Rate limiting, and what 429 means", atStep: 5 },
    { text: "Why the order of the checks matters", atStep: 6 },
  ],
  steps: [
    {
      short: "Many doors",
      kind: "problem",
      title: "Three services, three front doors",
      body: [
        "The shop is split into three services: users, orders and products. The mobile app has to know all three addresses.",
        "Worse, each service checks logins and counts requests in its own way. Three teams, three versions of the same rules, and one forgotten check is a hole.",
      ],
      scene: {
        stats: [stat("Addresses the app must know", "3", "bad"), stat("Places a login is checked", "3", "bad")],
        nodes: [app, ...services()],
        links: [link("app", "users", "request"), link("app", "orders", "request"), link("app", "products", "request")],
      },
    },
    {
      short: "One door",
      kind: "solution",
      title: "One front door: the gateway",
      body: [
        "An API gateway sits in front of all the services. The app knows one address. Every request arrives at the gateway first.",
        "The work that is the same for every service is done here, once: who is calling, are they calling too often, and which service should get this.",
      ],
      callout: { kind: "key", text: "A gateway holds the rules every request must pass, so services can get on with their own job." },
      changes: [{ sign: "+", text: "API gateway" }, { sign: "~", text: "The app knows one address" }],
      scene: {
        stats: [stat("Addresses the app must know", "1", "good"), stat("Places a login is checked", "1", "good")],
        nodes: [app, gw("one address", "new"), ...services()],
        links: [link("app", "gw", "request"), link("gw", "users"), link("gw", "orders", "request"), link("gw", "products")],
      },
    },
    {
      short: "Routing",
      kind: "technique",
      title: "Routing: the path decides",
      body: [
        "The gateway reads the path of each request. `/api/orders` goes to the orders service, `/api/products` to products, `/api/users` to users.",
        "If orders is later split in two, only the gateway's routes change. The app in people's pockets keeps working.",
      ],
      changes: [{ sign: "~", text: "POST /api/orders → Orders service" }],
      scene: {
        stats: [stat("Request", "POST /api/orders"), stat("Answer", "200 OK", "good")],
        nodes: [app, gw("routes by path"), ...services()],
        links: [link("app", "gw", "request", "/api/orders"), link("gw", "orders", "request")],
      },
    },
    {
      short: "Who are you?",
      kind: "technique",
      title: "First check: who is calling?",
      body: [
        "Each request carries a token that proves who the caller is. The gateway checks it before anything else.",
        "No token, or one that has expired? The gateway answers `401 Unauthorized` itself. The orders service is never called.",
      ],
      callout: { kind: "know", text: "401 means: I do not know who you are. 403 means: I know you, and you may not do this." },
      changes: [{ sign: "~", text: "Token not valid" }, { sign: "~", text: "Answer: 401 Unauthorized" }],
      scene: {
        stats: [stat("Token", "not valid", "bad"), stat("Answer", "401 Unauthorized", "bad")],
        nodes: [app, gw("token refused"), ...services("idle")],
        links: [link("app", "gw", "request", "no token"), link("gw", "orders", "blocked")],
      },
    },
    {
      short: "Too fast",
      kind: "technique",
      title: "Second check: how often?",
      body: [
        "A caller with a valid token can still send too much, by a bug or on purpose. The gateway counts each caller's requests against a limit, say 100 a second.",
        "Over the limit, the gateway answers `429 Too Many Requests`. The services are protected from load they could not handle.",
      ],
      callout: { kind: "key", text: "A rate limit protects what is behind it. Refusing at the door costs almost nothing." },
      changes: [{ sign: "~", text: "150 requests a second, limit 100" }, { sign: "~", text: "Answer: 429 Too Many Requests" }],
      scene: {
        stats: [stat("Token", "valid", "good"), stat("Rate", "150 a second", "bad"), stat("Answer", "429 Too Many Requests", "bad")],
        nodes: [app, gw("limit 100 a second"), ...services("idle")],
        links: [link("app", "gw", "heavy", "150 a second"), link("gw", "orders", "blocked")],
      },
    },
    {
      short: "The order",
      kind: "technique",
      title: "The order of the checks matters",
      body: [
        "What if the token is not valid and the caller is also over the limit? The answer is 401, not 429.",
        "The gateway cannot count requests for someone it cannot identify, so it asks who you are first. Only a known caller reaches the rate limit, and only a request that passes both reaches a service.",
      ],
      callout: { kind: "watch", text: "The gateway is now something every request depends on. It needs more than one copy, like any front door." },
      scene: {
        stats: [stat("1. Token", "checked first"), stat("2. Rate limit", "then this"), stat("3. Route", "then forwarded")],
        nodes: [app, gw("check, then route"), ...services()],
        links: [link("app", "gw", "request"), link("gw", "orders", "request")],
      },
    },
    {
      short: "Try it",
      kind: "try",
      title: "Your turn: be the client",
      body: [
        "Change the endpoint, the token and how fast the client calls, and see whether the answer is 200, 401 or 429.",
        "Try this: make the token not valid, then raise the rate above 100. Which answer do you get, and why?",
      ],
      simulation: "api_gateway",
      scene: { stats: [], nodes: [app, gw("you choose")], links: [link("app", "gw")] },
    },
    {
      short: "Recap",
      kind: "recap",
      title: "Recap",
      body: [
        "An API gateway is one entry point in front of many services. It checks the token (401 if it fails), then the rate limit (429 if exceeded), then routes by path.",
        "Services behind it are spared the repeated work and the unwanted load, and clients are spared knowing how the system is divided.",
      ],
      scene: {
        stats: [stat("Answer", "200 OK", "good")],
        nodes: [app, gw("one address"), ...services()],
        links: [link("app", "gw", "request"), link("gw", "users", "request"), link("gw", "orders", "request"), link("gw", "products", "request")],
      },
    },
  ],
  quiz: apiGateway.quiz.slice(0, 3),
  deeper: apiGateway,
};
