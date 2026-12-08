import type { StepLesson } from "../course";
import { cs } from "./helper";

const STUCK = `Console.WriteLine("Searching...");
await SlowSearchAsync();
Console.WriteLine("Done");

async Task SlowSearchAsync()
{
    await Task.Delay(300);
}`;

const TOKEN = `var cts = new CancellationTokenSource();
var search = SlowSearchAsync(cts.Token);
cts.Cancel();
try
{
    await search;
}
catch (OperationCanceledException)
{
    Console.WriteLine("Cancelled");
}

async Task SlowSearchAsync(CancellationToken token)
{
    await Task.Delay(300, token);
}`;

const IGNORED = `var cts = new CancellationTokenSource(50);
await SlowSearchAsync(cts.Token);
Console.WriteLine("Finished anyway");

async Task SlowSearchAsync(CancellationToken token)
{
    await Task.Delay(300);
}`;

const TIMEOUT = `var cts = new CancellationTokenSource(50);
try
{
    await SlowSearchAsync(cts.Token);
}
catch (OperationCanceledException)
{
    Console.WriteLine("Took too long");
}

async Task SlowSearchAsync(CancellationToken token)
{
    await Task.Delay(300, token);
}`;

const LOOP = `var cts = new CancellationTokenSource(50);
try
{
    Count(cts.Token);
}
catch (OperationCanceledException)
{
    Console.WriteLine("Stopped");
}

void Count(CancellationToken token)
{
    for (long i = 0; ; i++)
        token.ThrowIfCancellationRequested();
}`;

export const cancellation: StepLesson = {
  slug: "cs-cancellation",
  module: "cs-async",
  title: "Cancellation and timeouts",
  summary: "How to stop work nobody is waiting for any more: the token that carries the request, and why it only works if every method passes it on.",
  minutes: 9,
  level: "Intermediate",
  learn: [
    { text: "What a CancellationTokenSource and its token are", atStep: 2 },
    { text: "Cancellation is a request that the work must cooperate with", atStep: 4 },
    { text: "A timeout is a cancellation set to happen later", atStep: 5 },
    { text: "How a loop of your own checks the token", atStep: 6 },
  ],
  steps: [
    {
      short: "Nobody waits",
      kind: "problem",
      title: "Work that carries on after the user has gone",
      body: [
        "A user starts a slow search and then closes the page. This code has no way to hear about it: the search runs to the end and its result is thrown away.",
        "Multiply that by every impatient user and the server spends its time on work nobody wants.",
      ],
      code: cs(STUCK, { line: 2, stack: ["(program)", "SlowSearchAsync()"], output: ["Searching...", "Done"] }),
    },
    {
      short: "A token",
      kind: "solution",
      title: "A source to say stop, a token to hear it",
      body: [
        "A `CancellationTokenSource` is the switch. Its `Token` is handed to the work, and the work passes it to whatever it waits on: here `Task.Delay`.",
        "When line 3 calls `Cancel`, the delay ends at once by throwing `OperationCanceledException`. The `await` on line 6 brings that out, and we handle it.",
      ],
      callout: { kind: "key", text: "The caller holds the source and decides when to cancel. The work holds only the token and can only listen." },
      changes: [{ sign: "+", text: "CancellationTokenSource" }, { sign: "~", text: "The search stops early" }],
      code: cs(TOKEN, { line: [3, 6, 15], variables: [{ name: "cts", value: "cancelled", changed: true }, { name: "search", value: "Task (cancelled)", changed: true }], stack: ["(program)"], output: ["Cancelled"] }),
    },
    {
      short: "Not an error",
      kind: "technique",
      title: "Being cancelled is not a failure",
      body: [
        "`OperationCanceledException` is how cancellation travels up through the awaits. It means: stopped on request. Catch it where you can say so, and do not log it as an error.",
        "Everything in .NET that waits accepts a token: `HttpClient`, database queries, file and network calls. Passing it along is usually all you have to do.",
      ],
      callout: { kind: "know", text: "By convention the token is a method's last parameter, named cancellationToken or ct." },
      code: cs(TOKEN, { line: [8, 10], variables: [{ name: "cts", value: "cancelled" }], stack: ["(program)"], output: ["Cancelled"] }),
    },
    {
      short: "Ignored",
      kind: "problem",
      title: "A token that is accepted and not passed on",
      body: [
        "This source cancels itself after 50 ms. `SlowSearchAsync` takes the token. Look at what it does with it on line 7.",
        "What does the program print?",
      ],
      predict: {
        question: "What happens?",
        options: ["It stops after 50 ms with OperationCanceledException", "It prints Finished anyway after the full 300 ms", "It does not compile", "It prints nothing"],
        answer: 1,
        why: "The token was never given to Task.Delay, so nothing is listening. Cancelling the source has no effect on work that does not look at the token.",
      },
      code: cs(IGNORED),
    },
    {
      short: "Cooperative",
      kind: "technique",
      title: "Cancellation only works if the work cooperates",
      body: [
        "Cancelling a source does not stop anything by force. It raises a flag. Work stops only where something checks that flag, and `Task.Delay(300)` without the token never does.",
        "A token that reaches a method and goes no further is the most common cancellation bug. Pass it to every call that accepts one.",
      ],
      callout: { kind: "watch", text: "An unused cancellationToken parameter is a broken promise to the caller. Pass it on or do not accept it." },
      code: cs(IGNORED, { line: 7, variables: [{ name: "cts", value: "cancelled after 50 ms" }, { name: "token", value: "never looked at", scope: "in SlowSearchAsync" }], stack: ["(program)"], output: ["Finished anyway"] }),
    },
    {
      short: "Timeouts",
      kind: "solution",
      title: "A timeout is a cancellation that happens later",
      body: [
        "Give the source a time and it cancels itself: `new CancellationTokenSource(50)` means stop after 50 ms. With the token passed to `Task.Delay`, the search gives up on time.",
        "This is how to put a limit on a call to a slow service: the caller decides how long it is willing to wait.",
      ],
      changes: [{ sign: "~", text: "Task.Delay(300) → Task.Delay(300, token)" }, { sign: "~", text: "Stops at 50 ms" }],
      code: cs(TIMEOUT, { line: [1, 4, 13], variables: [{ name: "cts", value: "cancelled after 50 ms", changed: true }], stack: ["(program)"], output: ["Took too long"] }),
    },
    {
      short: "Your own loop",
      kind: "technique",
      title: "Checking the token in a loop of your own",
      body: [
        "Work that computes without awaiting anything has to check for itself. `ThrowIfCancellationRequested` throws if the flag is up and does nothing otherwise.",
        "This loop would run for ever. After 50 ms the check throws and it stops. In real code, check once per item or per batch, not millions of times a second.",
      ],
      callout: { kind: "know", text: "In ASP.NET Core, add a CancellationToken parameter to an endpoint and it is cancelled when the client disconnects." },
      code: cs(LOOP, { line: [13, 14], variables: [{ name: "cts", value: "cancelled after 50 ms" }], stack: ["(program)", "Count(token)"], output: ["Stopped"] }),
    },
    {
      short: "Recap",
      kind: "recap",
      title: "Recap",
      body: [
        "A `CancellationTokenSource` asks for work to stop; its token carries the request. Work stops only where the token is checked, so pass it to every call that takes one.",
        "A timeout is a source that cancels itself. Being cancelled arrives as `OperationCanceledException`, which is an outcome to handle, not an error to log.",
      ],
      code: cs(TIMEOUT, { stack: [], output: ["Took too long"] }),
    },
  ],
  quiz: [
    {
      question: "What does calling Cancel() on a CancellationTokenSource do to work that never looks at the token?",
      options: ["Stops it immediately", "Nothing: cancellation is a request the work must check for", "Throws in the caller", "Kills its thread"],
      answer: 1,
      why: "Cancellation is cooperative. The source only raises a flag; code stops where it observes the token.",
    },
    {
      question: "How do you give a call to a slow service a two-second limit?",
      options: ["Wrap it in Task.Run", "Call .Wait(2000) and ignore the result", "Use Thread.Sleep(2000) first", "Create a CancellationTokenSource with a two-second delay and pass its token to the call"],
      answer: 3,
      why: "A source created with a delay cancels itself after that time, and the call stops when it observes the token.",
    },
    {
      question: "A request was cancelled and OperationCanceledException reached your handler. How should it be treated?",
      options: ["As a normal outcome: the work was stopped on request", "As a bug to fix", "As an out-of-memory condition", "By retrying immediately"],
      answer: 0,
      why: "It reports that cancellation happened as asked. Logging it as an error fills the logs with noise.",
    },
  ],
};
