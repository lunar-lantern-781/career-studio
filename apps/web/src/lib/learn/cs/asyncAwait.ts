import type { CodeScene, StepLesson } from "../course";

const cs = (code: string, rest: Omit<CodeScene, "code" | "language"> = {}): CodeScene => ({ code, language: "C#", ...rest });

const ORDER = `Console.WriteLine("A");
var task = SlowAsync();
Console.WriteLine("B");
await task;
Console.WriteLine("D");

async Task SlowAsync()
{
    await Task.Delay(100);
    Console.WriteLine("C");
}`;

const FORGOT = `Console.WriteLine("A");
SlowAsync();
Console.WriteLine("B");

async Task SlowAsync()
{
    await Task.Delay(100);
    Console.WriteLine("C");
}`;

const RESULT = `int total = await GetPriceAsync() + await GetPriceAsync();
Console.WriteLine(total);

async Task<int> GetPriceAsync()
{
    await Task.Delay(50);
    return 21;
}`;

const TOGETHER = `var first = GetPriceAsync();
var second = GetPriceAsync();
int[] prices = await Task.WhenAll(first, second);
Console.WriteLine(prices.Sum());

async Task<int> GetPriceAsync()
{
    await Task.Delay(50);
    return 21;
}`;

const BLOCKING = `int price = GetPriceAsync().Result;
Console.WriteLine(price);

async Task<int> GetPriceAsync()
{
    await Task.Delay(50);
    return 21;
}`;

export const asyncAwait: StepLesson = {
  slug: "cs-async-await",
  module: "cs-async",
  title: "async and await",
  summary: "How a method waits for something slow without holding up a thread, what a Task is, and the two mistakes everyone makes once.",
  minutes: 11,
  level: "Intermediate",
  learn: [
    { text: "A Task is work that is under way", atStep: 2 },
    { text: "What await does to the method it is in", atStep: 4 },
    { text: "What goes wrong when await is forgotten", atStep: 6 },
    { text: "Running two waits at the same time", atStep: 8 },
  ],
  steps: [
    {
      short: "What order?",
      kind: "problem",
      title: "Four letters, one slow method",
      body: [
        "`SlowAsync` waits a tenth of a second and then prints C. The main program calls it on line 2 but does not `await` it until line 4.",
        "Decide the order in which the four letters appear.",
      ],
      predict: {
        question: "What is printed, in order?",
        options: ["A C B D", "A B C D", "A B D C", "A C D B"],
        answer: 1,
        why: "Calling SlowAsync starts it and comes straight back, so B prints while it waits. Line 4 then waits for it to finish (C) before going on to D.",
      },
      code: cs(ORDER),
    },
    {
      short: "A Task",
      kind: "technique",
      title: "Calling it starts the work and returns a Task",
      body: [
        "Line 2 runs `SlowAsync` until its first `await`. There it has to wait for the delay, so instead of sitting idle it returns to the caller, handing back a `Task`.",
        "A `Task` stands for work that is under way. It is not the result; it is a promise that the work will finish.",
      ],
      callout: { kind: "key", text: "An async method returns to its caller at the first await that has to wait. What it hands back is a Task." },
      changes: [{ sign: "~", text: "SlowAsync started, now waiting" }, { sign: "+", text: "task: not finished" }],
      code: cs(ORDER, { line: [2, 9], variables: [{ name: "task", value: "Task (running)", changed: true }], stack: ["(program)"], output: ["A"] }),
    },
    {
      short: "Free to work",
      kind: "technique",
      title: "Meanwhile the caller carries on",
      body: [
        "The main program is not stuck. Line 3 runs and prints B while the delay is still counting down.",
        "No thread is sitting and waiting for those 100 milliseconds. That is the point: in a web server the thread goes off to serve another request.",
      ],
      changes: [{ sign: "~", text: "Printed: B" }],
      code: cs(ORDER, { line: 3, variables: [{ name: "task", value: "Task (running)" }], stack: ["(program)"], output: ["A", "B"] }),
    },
    {
      short: "await",
      kind: "technique",
      title: "await: come back here when it is done",
      body: [
        "Line 4 says: I need this finished before I go on. If the task is not done, the method pauses at this line and gives up its thread. Nothing is blocked.",
        "When the delay ends, `SlowAsync` continues and prints C. The task completes, and the main program picks up after line 4 and prints D.",
      ],
      callout: { kind: "key", text: "await does not block. It pauses this method and lets the thread do other work until the task completes." },
      changes: [{ sign: "~", text: "task: finished" }, { sign: "~", text: "Printed: C, then D" }],
      code: cs(ORDER, { line: [4, 5], variables: [{ name: "task", value: "Task (completed)", changed: true }], stack: ["(program)"], output: ["A", "B", "C", "D"] }),
    },
    {
      short: "Forgotten",
      kind: "problem",
      title: "The await that was left out",
      body: [
        "Here line 2 starts `SlowAsync` and nothing ever waits for it. The program prints B, reaches its end, and exits. C never appears.",
        "In a real application the work may be cut off, and any error inside it is silently lost. The compiler warns about exactly this line.",
      ],
      callout: { kind: "watch", text: "An async call without await is almost always a bug. Do not ignore the warning." },
      changes: [{ sign: "-", text: "await" }, { sign: "~", text: "C is never printed" }],
      code: cs(FORGOT, {
        line: 2,
        stack: ["(program)"],
        warnings: [{ line: 2, message: "Because this call is not awaited, execution of the current method continues before the call is completed." }],
        output: ["A", "B"],
      }),
    },
    {
      short: "Fix it",
      kind: "solution",
      title: "Await what you start",
      body: [
        "Put the `await` back and the program waits for C before it ends. An async method that calls another async method awaits it; that is how the waiting is passed up the chain.",
        "Because a method must be `async` to use `await`, it spreads upwards: controller, service, repository. That is normal. It is called async all the way.",
      ],
      code: cs(ORDER, { line: 4, variables: [{ name: "task", value: "Task (completed)" }], stack: ["(program)"], output: ["A", "B", "C", "D"] }),
    },
    {
      short: "A result",
      kind: "technique",
      title: "Task<int>: work that will give a number",
      body: [
        "A method that produces a value returns `Task<T>`. `await` waits for it and hands you the value inside: here an `int`.",
        "This line awaits one call, then the other. Each takes 50 ms, one after the other, so about 100 ms in all.",
      ],
      callout: { kind: "know", text: "Name async methods with the suffix Async. It tells every caller that there is something to await." },
      code: cs(RESULT, { line: 1, variables: [{ name: "total", value: "42", changed: true }], stack: ["(program)"], output: ["42"] }),
    },
    {
      short: "Together",
      kind: "technique",
      title: "Start both, then wait for both",
      body: [
        "The two calls do not depend on each other. Start both first (lines 1 and 2), and only then `await` them with `Task.WhenAll`.",
        "Both delays now run at the same time, so the whole thing takes about 50 ms, not 100. For two database or web calls that halves the wait.",
      ],
      callout: { kind: "key", text: "Awaiting one at a time is sequential. Starting several and awaiting WhenAll runs them concurrently." },
      changes: [{ sign: "~", text: "About 100 ms → about 50 ms" }],
      code: cs(TOGETHER, { line: [1, 2, 3], variables: [{ name: "first", value: "Task<int> (running)" }, { name: "second", value: "Task<int> (running)" }, { name: "prices", value: "21, 21", changed: true }], stack: ["(program)"], output: ["42"] }),
    },
    {
      short: "Blocking",
      kind: "problem",
      title: ".Result waits by blocking",
      body: [
        "`.Result` (and `.Wait()`) also give you the value, but by stopping the thread dead until the task finishes. Here in a small console program it prints 21 and seems fine.",
        "In an application with a user interface it can freeze the window or deadlock outright, and in a busy web server it wastes threads. Use `await`.",
      ],
      callout: { kind: "watch", text: "Never mix blocking (.Result, .Wait()) into async code. If you are tempted to, make the caller async." },
      code: cs(BLOCKING, { line: 1, variables: [{ name: "price", value: "21", changed: true }], stack: ["(program), blocked while waiting"], output: ["21"] }),
    },
    {
      short: "Recap",
      kind: "recap",
      title: "Recap",
      body: [
        "An async method runs until it must wait, then returns a `Task`. `await` pauses the method without blocking a thread and resumes when the task is done, giving you its result.",
        "Await everything you start, start independent work together with `Task.WhenAll`, and never block with `.Result`.",
      ],
      code: cs(ORDER, { variables: [{ name: "task", value: "Task (completed)" }], stack: [], output: ["A", "B", "C", "D"] }),
    },
  ],
  quiz: [
    {
      question: "What does await do when the task it is given has not finished?",
      options: ["Blocks the thread until it finishes", "Pauses the method and frees the thread until the task completes", "Cancels the task", "Starts the task on a new thread"],
      answer: 1,
      why: "await suspends the method and returns control, so the thread can do other work. The method resumes when the task is done.",
    },
    {
      question: "SaveAsync(order); is called without await. What is the risk?",
      options: ["It runs twice", "It will not compile", "It blocks the thread", "The method carries on before the save has finished, and an error in it goes unnoticed"],
      answer: 3,
      why: "Nothing waits for the task or looks at its outcome. The compiler warns, but it still compiles.",
    },
    {
      question: "Two independent calls take 1 second each. How do you finish in about 1 second?",
      options: ["Start both, then await Task.WhenAll on them", "await the first, then await the second", "Call .Result on each", "Wrap each in a lock"],
      answer: 0,
      why: "Awaiting one after the other is sequential: 2 seconds. Starting both first lets them run at the same time.",
    },
  ],
};
