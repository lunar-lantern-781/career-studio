import type { Lesson } from "../types";

export const apiGateway: Lesson = {
  slug: "api-gateway",
  title: "API gateway and request routing",
  category: "api",
  summary: "One front door for many services: authentication, rate limiting and routing, and why a request is answered 200, 401 or 429.",
  minutes: 35,
  problem: [
    "An application split into services (users, orders, products) leaves every client with a list of addresses to call, and leaves every service to check tokens, count requests, log and handle versions on its own. Each team does it slightly differently, and one forgotten check is a hole.",
    "Clients also should not know how the system is divided inside. If the orders service is split in two next year, every mobile app in people's pockets would have to change.",
  ],
  explanation: [
    "An API gateway is a single entry point in front of the services. Every request comes to it first. It does the work that is the same for all of them, once: checks who is calling, checks they are not calling too often, and then forwards the request to the service that owns that path.",
    "The order matters. Authentication comes first: a caller the gateway cannot identify is refused with 401 before anything else is spent on them. Then the rate limit: a known caller sending too much is refused with 429. Only a request that passes both reaches a service.",
    "The same idea carries across products: AWS API Gateway, Azure API Management, Kong, NGINX, and YARP in .NET all do these jobs, with different amounts of management around them.",
  ],
  components: [
    { name: "Client application", role: "Calls one address for everything, with a token that says who it is." },
    { name: "API gateway", role: "Authenticates the caller, applies the rate limit, and routes by path to the right service." },
    { name: "Identity provider", role: "Issues the tokens the gateway validates (not drawn in the simulation)." },
    { name: "Services", role: "Users, Orders and Products. Each owns its paths and is not reachable from outside except through the gateway." },
  ],
  workflow: [
    "The client sends POST /api/orders with a token in the Authorization header.",
    "The gateway validates the token: signature, expiry, audience. Not valid: it answers 401 Unauthorized and stops.",
    "The gateway counts this caller's requests against the limit. Over it: it answers 429 Too Many Requests, usually with a Retry-After header, and stops.",
    "The gateway matches the path to a route (/api/orders belongs to the Orders service) and forwards the request, often adding the caller's identity as headers.",
    "The service does the work and answers; the gateway returns that answer to the client and records the call for monitoring.",
  ],
  simulation: "api_gateway",
  experiments: [
    { try: "Leave the token valid and the rate at 50. Change the endpoint.", notice: "The answer is 200 each time, and a different service lights up. Routing is by path; the client's address never changes." },
    { try: "Set the token to not valid.", notice: "401 Unauthorized, and no service is reached. The gateway answers on its own." },
    { try: "Keep the token not valid and raise the rate to 150.", notice: "Still 401, not 429. Authentication is checked first, so the limit is never looked at." },
    { try: "Make the token valid again with the rate at 150.", notice: "429 Too Many Requests. The caller is known, but over the limit of 100, and the services are spared the load." },
    { try: "Lower the rate to exactly 100.", notice: "200. The limit is the most that is allowed, so 100 passes and 110 does not." },
  ],
  simplifications: [
    "The limit is one fixed number. Real throttling is usually burst-aware (a token bucket): short spikes above the steady rate are allowed until the bucket is empty.",
    "A forwarded request always returns 200 here. A real service may answer 400, 404, 500, or time out, and the gateway passes that on or turns it into 502 or 504.",
    "Authentication is a yes or no switch. Real validation checks the token's signature, expiry, issuer and audience, and authorization (may this caller do this?) is a separate question.",
  ],
  handsOn: {
    goal: "Build a small gateway in ASP.NET Core with YARP that requires a valid JWT, limits each caller to a fixed number of requests, and routes two paths to two services.",
    steps: [
      "Create two minimal APIs, Orders on port 5101 and Products on port 5102, each returning its own name from `/`.",
      "Create the gateway: `dotnet new web -n Gateway`, add the `Yarp.ReverseProxy` and `Microsoft.AspNetCore.Authentication.JwtBearer` packages.",
      "Configure routes `/api/orders/{**rest}` and `/api/products/{**rest}` to two clusters in appsettings.json, and set `\"AuthorizationPolicy\": \"default\"` and `\"RateLimiterPolicy\": \"perCaller\"` on each route.",
      "Add the code below to Program.cs. Order matters: authentication and authorization run before the rate limiter, as in the simulation.",
      "Create a test token with `dotnet user-jwts create` and call the gateway with and without it: 401 without, 200 with.",
      "Call it in a loop faster than the limit and watch 429 appear, then stop and watch it recover in the next window.",
    ],
    code: {
      language: "csharp",
      caption: "Program.cs of the gateway: JWT authentication, a per-caller fixed-window limit, then the proxy",
      text: `using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddAuthentication().AddJwtBearer();
builder.Services.AddAuthorization();
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    // One window per caller: 100 requests every second, nothing queued.
    options.AddPolicy("perCaller", context => RateLimitPartition.GetFixedWindowLimiter(
        context.User.Identity?.Name ?? "anonymous",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 100, Window = TimeSpan.FromSeconds(1) }));
});
builder.Services.AddReverseProxy().LoadFromConfig(builder.Configuration.GetSection("ReverseProxy"));

var app = builder.Build();
app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();
app.MapReverseProxy();
app.Run();`,
    },
    cleanup: ["Stop the three processes with Ctrl+C. The test tokens live in your user-secrets; remove them with `dotnet user-jwts clear`."],
  },
  failures: [
    {
      scenario: "The gateway is down or misconfigured",
      symptom: "Every API fails at once although each service is healthy when called directly from inside.",
      recovery: "Run more than one gateway instance behind a load balancer, deploy its configuration like code (reviewed, with rollback), and alarm on its own error rate, not only the services'.",
    },
    {
      scenario: "A wave of 429s after a release",
      symptom: "Legitimate clients are throttled; often one shared key or one NAT address stands for many users.",
      recovery: "Limit per user or per API key rather than per IP, allow bursts, return Retry-After, and make clients back off and retry instead of hammering.",
    },
    {
      scenario: "502 or 504 from the gateway",
      symptom: "The gateway answers, but with Bad Gateway or Gateway Timeout.",
      recovery: "The service behind is failing or slower than the gateway's timeout. Check the service's health and logs with the request's correlation id; align timeouts so the gateway's is a little longer than the service's.",
    },
    {
      scenario: "Valid users get 401 at a certain time each day",
      symptom: "Tokens are rejected in bursts, then it clears.",
      recovery: "Clock difference between machines or signing keys being rotated. Allow a small clock skew, and make the gateway refresh the identity provider's keys rather than caching them forever.",
    },
  ],
  tradeoffs: [
    { point: "A single front door is also a single point of failure and a bottleneck", detail: "It needs the redundancy and capacity of the busiest thing behind it, and every request pays its extra hop." },
    { point: "Keep business rules out of it", detail: "A gateway that starts transforming and combining data becomes a service no team owns. Authentication, limits, routing and logging belong there; logic belongs in services." },
    { point: "Managed or self-hosted", detail: "AWS API Gateway and Azure API Management give keys, quotas and a developer portal with no servers to run, billed per call. YARP, Kong or NGINX cost less at volume and are yours to operate." },
    { point: "When you do not need one", detail: "One service with one kind of client can check tokens itself. A gateway earns its place when several services share the same cross-cutting rules or clients must be shielded from how the system is divided." },
    { point: "Gateway or backend-for-frontend", detail: "When web and mobile need very different shapes of data, a small backend per client behind (or instead of) the gateway is often cleaner than one gateway serving all." },
  ],
  quiz: [
    {
      question: "A request arrives with an expired token from a client that is also far over its rate limit. What does the gateway answer?",
      options: ["429 Too Many Requests", "401 Unauthorized", "403 Forbidden", "200 OK, but it logs a warning"],
      answer: 1,
      why: "Authentication is checked first. A caller the gateway cannot identify is refused with 401 before the limit is considered; a limit is counted per known caller.",
    },
    {
      question: "What is the main benefit of applying the rate limit at the gateway and not in each service?",
      options: ["Services can skip input validation", "Excess requests are refused before they consume any service's capacity", "It makes requests faster", "It removes the need for authentication"],
      answer: 1,
      why: "The point of a limit is protecting what is behind it. Refusing at the door means the services never spend time on the excess, and the rule is in one place.",
    },
    {
      question: "The orders service is split into orders and payments. With a gateway in place, what must mobile clients change?",
      options: ["Their base address", "Their tokens", "Nothing, if the gateway's routes keep the same public paths", "They must call both services directly"],
      answer: 2,
      why: "Clients know only the gateway's paths. The routes behind them can be redirected to new services without clients knowing.",
    },
    {
      question: "Clients receive 504 Gateway Timeout. Where do you look first?",
      options: ["The client's token", "The rate limit configuration", "The service the route points to, and its response time against the gateway's timeout", "DNS for the gateway"],
      answer: 2,
      why: "504 means the gateway reached out and did not get an answer in time. The gateway is working; the service behind is slow or stuck.",
    },
  ],
  interview: [
    {
      question: "Why put an API gateway in front of microservices, and what would you deliberately not put in it?",
      covers: [
        "One place for authentication, rate limiting, routing, TLS, logging and versioning.",
        "Clients are decoupled from how services are divided.",
        "No business logic or data stitching that belongs to a service; it becomes an unowned monolith.",
        "It must be redundant, because everything depends on it.",
      ],
    },
    {
      question: "Design rate limiting for a public API used by free and paid customers.",
      covers: [
        "Limit per API key or user, not per IP; different quotas per plan.",
        "Token bucket for bursts plus a longer quota (per day or month).",
        "Counters in a shared store such as Redis so every gateway instance agrees, with atomic increments.",
        "429 with Retry-After, and documented limits in response headers.",
        "What happens when the counter store is down: fail open or closed, and why.",
      ],
    },
    {
      question: "What is the difference between 401 and 403, and where is each decided?",
      covers: [
        "401: the caller is not identified (no token or not valid). 403: identified but not allowed to do this.",
        "Authentication is naturally the gateway's job; coarse authorization (scopes) can be too.",
        "Fine-grained authorization (may this user see this order?) needs the service's data and stays in the service.",
      ],
    },
  ],
};
