import type { StepLesson } from "../course";
import { cs } from "./helper";

const FAIL = `async Task FailAsync()
{
    await Task.Delay(10);
    throw new InvalidOperationException("no stock");
}`;

const LOST = `try
{
    FailAsync();
    Console.WriteLine("No error here");
}
catch (InvalidOperationException e)
{
    Console.WriteLine($"Caught: {e.Message}");
}
await Task.Delay(50);

${FAIL}`;

const CAUGHT = `try
{
    await FailAsync();
}
catch (InvalidOperationException e)
{
    Console.WriteLine($"Caught: {e.Message}");
}

${FAIL}`;

const VOID = `try
{
    Fail();
    await Task.Delay(50);
}
catch (Exception)
{
    Console.WriteLine("Caught");
}

async void Fail()
{
    await Task.Delay(10);
    throw new InvalidOperationException("no stock");
}`;

const SEVERAL = `var a = FailAsync("no stock", 10);
var b = FailAsync("no card", 40);
try
{
    await Task.WhenAll(a, b);
}
catch (Exception e)
{
    Console.WriteLine(e.Message);
    Console.WriteLine(b.Exception!.InnerException!.Message);
}
async Task FailAsync(string why, int ms)
{
    await Task.Delay(ms);
    throw new InvalidOperationException(why);
}`;

export const asyncExceptions: StepLesson = {
  slug: "cs-async-exceptions",
  module: "cs-async",
  title: "When async code fails",
  summary: "Where an exception goes when it is thrown inside an async method, why a try/catch can miss it, and the one kind of method that takes the whole program down.",
  minutes: 9,
  level: "Intermediate",
  learn: [
    { text: "An exception in an async method is kept in its Task", atStep: 2 },
    { text: "await is what brings it back to your try/catch", atStep: 3 },
    { text: "Why async void is dangerous", atStep: 4 },
    { text: "What you get when several tasks fail together", atStep: 6 },
  ],
  steps: [
    {
      short: "Missed",
      kind: "problem",
      title: "A try/catch around a method that throws",
      body: [
        "`FailAsync` waits a moment and then throws. The call on line 3 is inside a `try`, with a `catch` for exactly that kind of exception.",
        "Look closely at line 3 before you answer.",
      ],
      predict: {
        question: "What does the program print?",
        options: ["Caught: no stock", "No error here", "Both lines", "Nothing: it crashes"],
        answer: 1,
        why: "Line 3 is not awaited. FailAsync returns a Task at once, the try block finishes normally, and the exception thrown later has nobody waiting for it.",
      },
      code: cs(LOST),
    },
    {
      short: "In the Task",
      kind: "technique",
      title: "The exception is put inside the Task",
      body: [
        "An async method does not throw to its caller the way an ordinary method does. When something goes wrong inside it, the exception is caught and stored in the `Task` it returned, and the task is marked as failed.",
        "Line 3 threw that task away. The `try` block had already ended when the failure happened, so the `catch` never ran. The compiler warned about line 3.",
      ],
      callout: { kind: "key", text: "A failed async method does not throw at the call. It hands back a Task that holds the exception." },
      changes: [{ sign: "~", text: "The task failed, unobserved" }, { sign: "~", text: "The catch never ran" }],
      code: cs(LOST, {
        line: [3, 15],
        stack: ["(program)"],
        warnings: [{ line: 3, message: "Because this call is not awaited, execution of the current method continues before the call is completed." }],
        output: ["No error here"],
      }),
    },
    {
      short: "await it",
      kind: "solution",
      title: "await takes the exception out again",
      body: [
        "`await` waits for the task and, if it failed, throws the stored exception right there, on that line. Now it happens inside the `try`, and the `catch` handles it.",
        "So async code can use ordinary `try`/`catch`, as long as the call is awaited inside the `try`.",
      ],
      callout: { kind: "key", text: "No await, no exception. The await is what turns a failed task back into a thrown exception." },
      changes: [{ sign: "+", text: "await" }, { sign: "~", text: "The catch runs" }],
      code: cs(CAUGHT, { line: [3, 7], stack: ["(program)"], warnings: [], output: ["Caught: no stock"] }),
    },
    {
      short: "async void",
      kind: "problem",
      title: "async void has no Task to hold the failure",
      body: [
        "`Fail` is `async void`. It returns nothing, so there is no task to await and nowhere to keep the exception. When it throws, the exception has no caller to go to.",
        "The `try`/`catch` on line 1 cannot catch it, even with `catch (Exception)`. The whole program is brought down.",
      ],
      callout: { kind: "watch", text: "Never write async void, except for event handlers that require it. Return Task so the caller can await and catch." },
      changes: [{ sign: "~", text: "async Task → async void" }, { sign: "~", text: "The program crashes" }],
      code: cs(VOID, { line: [3, 11], stack: ["(program)"], output: ["System.InvalidOperationException: no stock"] }),
    },
    {
      short: "The rule",
      kind: "solution",
      title: "Return Task, and await it",
      body: [
        "The fix is the earlier program: `async Task`, awaited inside the `try`. The failure travels in the task to the `await`, becomes an exception there, and is caught.",
        "Two habits cover nearly every case: async methods return `Task` (or `Task<T>`), and whoever calls them awaits.",
      ],
      code: cs(CAUGHT, { line: 3, stack: ["(program)"], warnings: [], output: ["Caught: no stock"] }),
    },
    {
      short: "Several",
      kind: "technique",
      title: "When several tasks fail together",
      body: [
        "Both tasks fail, `a` after 10 ms and `b` after 40. `await Task.WhenAll(a, b)` waits for both to finish and then throws just one exception. Here it is the one that happened first, which line 9 prints.",
        "The other failure is not lost. Each task still holds its own exception, which line 10 reads from `b`. Do not rely on which one is thrown: look at the tasks when you need every error.",
      ],
      callout: { kind: "know", text: "WhenAll waits for all of them even when one has already failed, so nothing is left running unobserved." },
      code: cs(SEVERAL, { line: [5, 9, 10], variables: [{ name: "a", value: "Task (failed: no stock)" }, { name: "b", value: "Task (failed: no card)" }], stack: ["(program)"], output: ["no stock", "no card"] }),
    },
    {
      short: "Recap",
      kind: "recap",
      title: "Recap",
      body: [
        "An exception inside an async method is stored in its `Task`. `await` throws it again where you are waiting, so `try`/`catch` works only around an awaited call.",
        "An unawaited call loses the error, and `async void` cannot be caught at all. Return `Task`, and await it.",
      ],
      code: cs(CAUGHT, { stack: [], warnings: [], output: ["Caught: no stock"] }),
    },
  ],
  quiz: [
    {
      question: "try { SaveAsync(); } catch (Exception) { ... } SaveAsync throws after a delay. Is it caught?",
      options: ["Yes, always", "No: without await the try block has ended before the exception exists", "Only in debug builds", "Only if SaveAsync is async void"],
      answer: 1,
      why: "The call returns a task immediately and the try block completes. The exception is stored in a task nobody is awaiting.",
    },
    {
      question: "Why is async void dangerous?",
      options: ["It runs on the wrong thread", "It is slower than async Task", "It cannot use await", "It gives the caller no Task, so an exception in it cannot be awaited or caught and can crash the program"],
      answer: 3,
      why: "With no task to carry the failure, the exception is raised where no caller can handle it.",
    },
    {
      question: "await Task.WhenAll(a, b) where both tasks fail. What is thrown?",
      options: ["One exception; the other stays on its own task", "Both exceptions, one after the other", "Nothing", "A TimeoutException"],
      answer: 0,
      why: "await rethrows a single exception. The remaining ones are still available on each task's Exception property.",
    },
  ],
};
