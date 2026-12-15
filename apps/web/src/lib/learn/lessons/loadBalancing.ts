import type { Lesson } from "../types";

export const loadBalancing: Lesson = {
  slug: "load-balancing",
  title: "Load balancing",
  category: "system-design",
  summary: "How requests are spread over several servers, what each algorithm does, and what happens when a server fails.",
  minutes: 35,
  problem: [
    "One server can only answer so many requests. When traffic grows past that, answers slow down and then fail, and if that one server stops, the whole application is down.",
    "A bigger server (vertical scaling) helps for a while, but it has a ceiling, it costs more per unit of capacity the higher you go, and it is still a single point of failure. Adding servers (horizontal scaling) removes the ceiling, but now something has to decide which server gets each request and notice when one stops answering. That something is a load balancer.",
  ],
  explanation: [
    "A load balancer sits in front of a group of servers that all run the same application. Clients talk to the load balancer's address and never to a server directly. For each request it picks a server by a rule (the algorithm), forwards the request, and passes the answer back.",
    "It also keeps asking each server whether it is well (a health check, usually a small HTTP request every few seconds). A server that fails several checks in a row is taken out of the rotation until it passes again, so users are not sent to a server that cannot answer.",
    "For this to work the servers must be interchangeable: anything that has to survive between requests (sessions, uploaded files, cached results) lives in a shared store such as a database or Redis, not in one server's memory.",
  ],
  components: [
    { name: "Client", role: "Sends requests to one address and does not know how many servers are behind it." },
    { name: "Load balancer", role: "Receives every request, picks a healthy server by the chosen algorithm, and forwards the request." },
    { name: "Servers", role: "Identical copies of the application. Any of them can answer any request." },
    { name: "Health check", role: "A regular probe from the load balancer to each server. Failing servers leave the rotation; recovered ones rejoin." },
    { name: "Shared state store", role: "Where sessions and cached data live so that it does not matter which server answers." },
  ],
  workflow: [
    "The client resolves the application's name in DNS and gets the load balancer's address.",
    "The request arrives at the load balancer.",
    "The load balancer leaves out any server that is failing its health checks.",
    "The algorithm picks one of the healthy servers: the next in turn, the next by weight, or the least busy.",
    "The request is forwarded; the server reads and writes shared state as needed and answers.",
    "The load balancer returns the answer to the client, which never learns which server it was.",
  ],
  simulation: "load_balancer",
  experiments: [
    { try: "With Round robin, send six requests.", notice: "Each server gets exactly two: the turns go 1, 2, 3, 1, 2, 3." },
    { try: "Mark Server 1 unhealthy and send two more.", notice: "Its turns pass to the next server. Server 1 keeps the two it already had; Servers 2 and 3 take one more each." },
    { try: "Reset, choose Weighted 3:2:1 and send six.", notice: "Server 1 takes three, Server 2 two, Server 3 one. This is how a larger machine is given a larger share." },
    { try: "Send six with Round robin, then mark Server 3 unhealthy, send three more, make it healthy again and switch to Least assigned.", notice: "The next requests go to Server 3 until it has caught up. A server coming back empty attracts traffic under this rule." },
    { try: "Mark all three unhealthy and send a request.", notice: "It is dropped. A load balancer with nothing healthy behind it answers 503; it cannot invent capacity." },
  ],
  simplifications: [
    "Weighted round robin here is a fixed 3:2:1 cycle. Real load balancers take the weights as configuration and usually interleave the turns more smoothly.",
    "Least assigned counts requests ever given to a server. Real least-connections routing counts requests still in progress, which is what actually measures how busy a server is.",
    "A server changes health the instant you click. Real health checks need several failed probes in a row, so a failing server keeps receiving requests for some seconds.",
  ],
  handsOn: {
    goal: "Put a load balancer in front of two copies of a small ASP.NET Core API on your own machine, using YARP (Microsoft's reverse proxy), and watch round robin and health checks work.",
    steps: [
      "Create an API that says which copy answered: `dotnet new web -n Api`, and map `/` to return the value of an `INSTANCE` environment variable. Add `/health` returning 200.",
      "Run two copies on different ports: `INSTANCE=one dotnet run --urls http://localhost:5001` and `INSTANCE=two dotnet run --urls http://localhost:5002` in two terminals.",
      "Create the proxy: `dotnet new web -n Proxy`, then `dotnet add package Yarp.ReverseProxy`. In Program.cs call `builder.Services.AddReverseProxy().LoadFromConfig(builder.Configuration.GetSection(\"ReverseProxy\"))` and `app.MapReverseProxy()`.",
      "Add the configuration below to the proxy's appsettings.json and run it on port 5000.",
      "Call `curl http://localhost:5000/` several times: the answers alternate between one and two.",
      "Stop the second API. Within a few health-check intervals every answer comes from one. Start it again and it rejoins.",
      "Change `LoadBalancingPolicy` to `LeastRequests` or `PowerOfTwoChoices` and read what YARP's documentation says each does.",
    ],
    code: {
      language: "json",
      caption: "appsettings.json for the YARP proxy: one route, one cluster of two destinations, round robin, active health checks",
      text: `{
  "ReverseProxy": {
    "Routes": {
      "all": { "ClusterId": "api", "Match": { "Path": "{**catch-all}" } }
    },
    "Clusters": {
      "api": {
        "LoadBalancingPolicy": "RoundRobin",
        "HealthCheck": {
          "Active": { "Enabled": true, "Interval": "00:00:05", "Timeout": "00:00:02", "Policy": "ConsecutiveFailures", "Path": "/health" }
        },
        "Destinations": {
          "one": { "Address": "http://localhost:5001/" },
          "two": { "Address": "http://localhost:5002/" }
        }
      }
    }
  }
}`,
    },
    cleanup: ["Stop the three processes with Ctrl+C. Nothing was created outside the two project folders, which you can delete."],
  },
  failures: [
    {
      scenario: "A server is failing but still passes its health check",
      symptom: "A share of requests (one in three, with three servers) return errors or time out while the dashboard shows every server healthy.",
      recovery: "Make the health check exercise what requests need (the database connection, a dependency), not just return 200. Take the server out by hand while you fix the check.",
    },
    {
      scenario: "Users are logged out or lose their basket at random",
      symptom: "It happens only with more than one server, and more often after a deployment or a scale-out.",
      recovery: "Session state is in server memory. Move it to a shared store (Redis, the database). Sticky sessions hide the problem but lose the session whenever that server goes.",
    },
    {
      scenario: "A server is removed and its in-flight requests fail",
      symptom: "A burst of errors at every deployment or scale-in.",
      recovery: "Turn on connection draining (deregistration delay): the server stops receiving new requests and is given time to finish the ones it has.",
    },
    {
      scenario: "The load balancer itself fails",
      symptom: "Everything is down although every server is healthy.",
      recovery: "The load balancer must not be a single machine. Managed ones (AWS ALB, Azure Load Balancer) run across zones; self-hosted ones need at least a pair with a floating address.",
    },
  ],
  tradeoffs: [
    { point: "Round robin is simple but blind", detail: "It assumes every request costs the same and every server is equally strong. A few slow requests can pile up on one server while others idle." },
    { point: "Least connections follows real load but needs state", detail: "The balancer must track what is in progress on each server. It suits long-lived or uneven requests, and it sends a rush to a server that has just come back." },
    { point: "IP hash and sticky sessions keep a user on one server", detail: "Useful for caches local to a server or legacy in-memory sessions, at the cost of uneven load and losing those users' state when that server fails." },
    { point: "Layer 4 or layer 7", detail: "Layer 4 (TCP) balancing is faster and protocol-agnostic but cannot route by path or header. Layer 7 (HTTP) can, and can terminate TLS, at more cost per request." },
    { point: "When you do not need one", detail: "A small internal tool on one server with an acceptable recovery time is simpler without. Add a load balancer when you need more capacity than one server or cannot afford its downtime." },
  ],
  quiz: [
    {
      question: "Three servers, round robin. Server 2 fails its health checks. Where do Server 2's turns go?",
      options: ["They are queued until Server 2 recovers", "To the next healthy server in the rotation", "They are returned to the client as errors", "All to Server 1"],
      answer: 1,
      why: "An unhealthy server is left out of the rotation, so the turn passes to the next healthy one. Requests are only refused when no server is healthy.",
    },
    {
      question: "Users lose their session at random after you go from one server to three. What is the proper fix?",
      options: ["Use weighted round robin", "Increase the health check interval", "Keep session state in a shared store such as Redis", "Add a fourth server"],
      answer: 2,
      why: "The session lives in one server's memory, so a request that lands elsewhere cannot find it. A shared store makes the servers interchangeable. Sticky sessions would only mask it.",
    },
    {
      question: "One server has twice the CPU and memory of the other two. Which algorithm gives it a proportionate share?",
      options: ["Round robin", "Weighted round robin", "IP hash", "Random"],
      answer: 1,
      why: "Weights let the balancer send the larger machine more of the turns. Plain round robin would overload the small ones or waste the large one.",
    },
    {
      question: "You need to send /api/* to one group of servers and /images/* to another. Which kind of load balancer can do that?",
      options: ["Layer 4, because it is faster", "Layer 7, because it reads the HTTP request", "Either; routing by path is a DNS feature", "Neither; that needs separate domain names"],
      answer: 1,
      why: "Only a layer 7 load balancer sees the path. Layer 4 forwards TCP connections without reading what is inside them.",
    },
  ],
  interview: [
    {
      question: "Your API runs on one server and is starting to time out at peak. Walk me through scaling it.",
      covers: [
        "Measure first: is it CPU, memory, the database, or a dependency? More servers do not fix a slow database.",
        "Make the application stateless: sessions and caches to a shared store.",
        "Add servers behind a load balancer across at least two zones, with a health check that tests real readiness.",
        "Choose the algorithm from the traffic: round robin for uniform requests, least connections for uneven ones.",
        "Add auto scaling on a signal that tracks load, and connection draining for deployments.",
      ],
    },
    {
      question: "What is the difference between sticky sessions and a distributed session store, and when would you accept sticky sessions?",
      covers: [
        "Sticky sessions pin a user to one server by cookie or IP; a distributed store lets any server serve any user.",
        "Sticky sessions cause uneven load and lose state when the server goes or scales in.",
        "Acceptable as a short-term step for a legacy application, or for a server-local cache that is only an optimization.",
      ],
    },
    {
      question: "A deployment causes a spike of 502 errors for a few seconds. What is happening and how do you stop it?",
      covers: [
        "Servers are being stopped while they still have requests in progress, or are receiving traffic before they are ready.",
        "Connection draining on the way out; a readiness check before joining on the way in.",
        "Rolling or blue-green deployment so capacity never drops below what the traffic needs.",
      ],
    },
  ],
};
