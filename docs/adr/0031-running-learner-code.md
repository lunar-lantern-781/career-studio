# ADR 0031: Running a learner's code: Judge0 behind an interface, never on our own servers

## Status
Accepted (2026-12-07). Built and tested with a stand-in; one real run made against Judge0's public demo
server. Not yet connected to a server of the owner's.

## Context
JavaScript and TypeScript exercises run in the learner's browser (ADR 0030). C#, Java, Python and the rest
cannot. To teach them by doing, a learner's program has to be compiled and run somewhere, and a learner's
program is untrusted: it may loop for ever, fill memory, or try to read what is around it.

## Decision
- **The program never runs on the Career Studio servers.** It is sent to Judge0, an open-source service made
  for this, which runs each program in a sandbox of its own with limits on time and memory.
- **Behind an interface** (`ICodeRunner`, as with job search). `Judge0Runner` is the one implementation.
  Where Judge0 is, is a setting: a server the owner hosts (the token goes in `X-Auth-Token`), or the same
  service rented through RapidAPI (its two headers). Nothing else changes between the two.
- **Two addresses**, `CodeRunner:MainUrl` and `CodeRunner:ExtraUrl`, because Judge0 comes in two flavours:
  CE has most languages but only an old C# (Mono); Extra CE has C# on .NET 8. Language numbers are settings.
- **Limits we set on every run**: 5 seconds of processor time, 256 MB, no network (`enable_network: false`;
  Judge0 allows it unless told otherwise), 20,000 characters of code, 20,000 of output kept.
- **Limits on use**: accounts only; 150 runs a day for an account and 1,500 for everyone (settings), counted
  in `CodeRunUses`; the endpoint shares the rate limit of the costlier operations. A run that fails because
  the service failed is not counted.
- **Nothing of the program is stored or logged**, by us. The page says, before anything is sent, that the
  code goes to a service outside Career Studio and to keep private things out of it.
- **Exercises are checked by a harness**: C# statements written by the lesson's author that call
  `Check(name, attempt, expected)`. The page puts namespaces, harness, helper and the learner's code into
  one program; each check prints a line starting with a marker made for that run. Compiler errors are shown
  with line numbers counted in the learner's own code.
- **Without a service** the page says running is not set up and still offers the solution; the server
  answers 503.

## What was checked for real
- One made-up program in the exact shape the page sends was run on `extra-ce.judge0.com` (language 30,
  C# on .NET SDK 8.0.302): it compiled, ran in 1.3 s, and both checks read back as passed.
- That run found a difference: the service's C# project does not bring in `System.Collections.Generic` and
  the like by itself, so the program names them.
- Every exercise's solution passes and every starting code compiles and fails, against the .NET 10 SDK
  (`CS_TRUTH=1`).

## Consequences and what is not done
- .NET 8, not the .NET 10 the lessons are written against. The four exercises use nothing newer; a future
  one that does (`LeftJoin`, for example) would fail to compile there and must be checked first.
- Judge0 needs Linux with Docker. On Windows that means WSL 2, and Judge0's sandbox has known trouble with
  newer Linux control-group settings there. Not tried here.
- The hosted app in Azure can only use a server it can reach over the internet. A machine on a home network
  works for this Mac; for the hosted app it needs a secure public address and a strong token.
- `wait=true` is used (one request, result in the answer). Judge0's documentation says it scales badly; at
  this size that is acceptable. A server must have `ENABLE_WAIT_RESULT=true`.
- Only C# exercises exist. The server accepts the other configured languages; the page has no exercises for them yet.
