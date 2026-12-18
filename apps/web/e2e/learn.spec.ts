import { expect, test, type Page } from "./fixtures";
import { binarySearch } from "../src/lib/learn/dsa/binarySearch";
import { closures } from "../src/lib/learn/js/closures";
import { expectNoA11yViolations } from "./helpers";
import { PATH, AT, placeLink, openPlace, BACK } from "./routes";

const SHOTS = process.env.LEARN_SHOTS;

/** The signed-in account's own profile, but saying this about what the person does (and listing no skills). */
const profileSays = (page: Page, title: string | null, target: string | null = null) =>
  page.route("**/api/v1/profile", async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    try {
      const response = await route.fetch();
      await route.fulfill({ response, json: { ...(await response.json()), currentTitle: title, targetRole: target, skills: [] } });
    } catch {
      // The test ended while the page was still asking: nothing is waiting for the answer.
    }
  });

test.describe("Learning Studio", () => {
  // Progress is saved with the account, so each test starts the course from the beginning. One at a time: they share the account.
  test.describe.configure({ mode: "serial" });
  test.beforeEach(async ({ page }) => {
    expect((await page.request.delete("/api/v1/learning/progress", { headers: { "X-CareerStudio-Client": "web" } })).status()).toBe(204);
  });

  test("Learn lists the courses; a course opens to its lessons by module; a lesson opens from there", async ({ page }) => {
    // A profile that does not say what the person does (other tests change this account's profile): every course alike.
    await profileSays(page, null);
    await page.goto(PATH.resumes);
    await openPlace(page, "learn");
    await expect(page.getByRole("heading", { level: 1, name: "Learn" })).toBeVisible();

    // Six courses can be taken; the other says what it will cover and is not a link.
    const courses = page.getByRole("list", { name: "Courses", exact: true }).getByRole("listitem");
    await expect(courses.getByRole("heading")).toHaveText(["System design", "JavaScript", "TypeScript", "C# and .NET", "Data structures and algorithms", "Project management"]);
    await expect(courses.first()).toContainText("6 lessons");
    await expect(courses.first()).toContainText("0 of 6 finished");
    await expect(courses.nth(1)).toContainText("0 of 3 finished");
    await expect(courses.nth(1).getByRole("link", { name: "Start: Copies that are not copies" })).toBeVisible();
    // A course with no lessons yet (Angular) is not listed until it has some.
    await expect(page.getByRole("list", { name: "Coming courses" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Angular" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Start again" })).toHaveCount(0); // nothing to forget yet
    await expectNoA11yViolations(page);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/learn-courses.png`, fullPage: true });

    // The course: its lessons, grouped by module, titles without a lesson yet are not listed.
    await courses.first().getByRole("link", { name: "System design", exact: true }).click();
    await expect(page).toHaveURL(/\/prepare\/learn\/system-design$/);
    await expect(page.getByRole("heading", { level: 1, name: "System design" })).toBeVisible();
    await expect(page.getByRole("list", { name: "Scalability lessons" }).getByRole("link")).toHaveText(["One server is not enough", "Load balancing"]);
    await expect(page.getByRole("region", { name: "Your progress" })).toContainText("0 of 6 lessons finished. Saved to your account.");
    await expect(page.getByText(/Coming:/)).toHaveCount(0); // titles without a lesson are not listed (trust pack, hide until ready)
    await expectNoA11yViolations(page);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/learn-course.png`, fullPage: true });

    await page.getByRole("link", { name: "Start: What happens when you open a page" }).click();
    await expect(page).toHaveURL(/\/prepare\/learn\/system-design\/what-happens-when-you-open-a-page$/);
    await expect(page.getByRole("heading", { level: 1, name: "What happens when you open a page" })).toBeVisible();
    await expect(page.getByRole("list", { name: "About this lesson" }).getByRole("listitem")).toHaveText(["8 min", "Beginner", "8 steps"]);
    // The back arrow leads up a level each time: lesson, course, Learn, and from there Home.
    await page.getByRole("link", { name: "Back to System design" }).click();
    await expect(page).toHaveURL(/\/prepare\/learn\/system-design$/);
    await page.getByRole("link", { name: "Back to Learn" }).click();
    await expect(page).toHaveURL(AT.learn);
    await page.getByRole("link", { name: `Back to ${BACK.today}` }).click();
    await expect(page).toHaveURL(AT.today);
  });

  test("a lesson is taken a step at a time: the picture, what changed, and progress", async ({ page }) => {
    await page.goto(PATH.learnAt("system-design/load-balancing"));
    const panel = page.getByRole("region", { name: "Three servers, one doing the work" });
    await expect(panel).toContainText("Step 1 of 8");
    await expect(panel).toContainText("Problem");
    const picture = page.getByRole("region", { name: "Picture for this step" });
    // The picture is also there in words, for someone who cannot see it.
    await expect(picture.getByRole("img")).toHaveAccessibleName(/Server A \(overloaded\), CPU 100%.*Users sends heavy requests to Server A/);
    await expect(picture).toContainText("Server A CPU100%");
    await expect(page.getByRole("button", { name: "Back" })).toBeDisabled();
    // The questions come at the end of the lesson, not alongside its first steps.
    await expect(page.getByRole("region", { name: "Check what you learned" })).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Go deeper" })).toHaveCount(0);
    await expectNoA11yViolations(page);

    // Next names where it goes, and the step says what changed.
    await page.getByRole("button", { name: "Next: Front door" }).click();
    const second = page.getByRole("region", { name: "Put a load balancer in front" });
    await expect(second).toContainText("Step 2 of 8");
    await expect(second).toContainText("Key idea");
    await expect(second.getByRole("heading", { name: "What changed" })).toBeVisible();
    await expect(second).toContainText("Added: Load balancer");
    await expect(page).toHaveURL(/\?step=2$/);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/learn-step.png` });

    // Back and Next stay exactly where they are from step to step, however long the words are.
    // Measured from the corner of the step's own panel, not of the window: a notice arriving or leaving at the
    // top of the page (other tests share this account and can cause one) moves the whole panel, which is not
    // what this is about.
    const panelOf = page.getByRole("region", { name: /./ }).filter({ has: page.getByRole("button", { name: "Back" }) }).last();
    const place = async (name: RegExp | string) => {
      const [box, panel] = [(await page.getByRole("button", { name }).boundingBox())!, (await panelOf.boundingBox())!];
      return [Math.round(box.x - panel.x), Math.round(box.y - panel.y)];
    };
    const [backAt, nextAt] = [await place("Back"), await place(/^Next: /)];
    for (let i = 0; i < 3; i++) {
      await page.getByRole("button", { name: /^Next: / }).click();
      expect(await place("Back")).toEqual(backAt);
      expect(await place(/^Next: /)).toEqual(nextAt);
    }
    for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Back" }).click();
    await expect(second).toBeVisible();

    // Arrow keys step too; the timeline jumps; what is covered gets ticked.
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("region", { name: "Round robin: take turns" })).toBeVisible();
    await page.keyboard.press("ArrowLeft");
    await expect(second).toBeVisible();
    const goals = page.getByRole("region", { name: "You will learn" }).getByRole("listitem");
    await expect(goals.nth(0)).toContainText("(covered)");
    await expect(goals.nth(3)).toContainText("(not yet)");
    await page.getByRole("navigation", { name: "Steps in this lesson" }).getByRole("button", { name: /Health checks/ }).click();
    await expect(page.getByRole("region", { name: "Health checks route around failure" })).toContainText("Removed: Server C down");
    await expect(goals.nth(3)).toContainText("(covered)");
    await expect(page.getByRole("navigation", { name: "Steps in this lesson" }).getByRole("button", { name: /Health checks/ })).toHaveAttribute("aria-current", "step");

    // Motion can be paused and replayed.
    await picture.getByRole("button", { name: "Pause" }).click();
    await expect(picture.getByRole("button", { name: "Play", exact: true })).toHaveAttribute("aria-pressed", "true");
    await picture.getByRole("button", { name: "Replay" }).click();
    await expectNoA11yViolations(page);

    // A reload opens the same step, and the course page remembers how far I got.
    await page.reload();
    await expect(page.getByRole("region", { name: "Health checks route around failure" })).toBeVisible();
    await page.goto(PATH.learnAt("system-design"));
    await expect(page.getByRole("list", { name: "Scalability lessons" })).toContainText("Step 6 of 8");

    // It is saved with the account, not only here: with this browser's copy gone (another device), it is still there.
    const saved = await (await page.request.get("/api/v1/learning/progress")).json();
    expect(saved.items).toEqual([expect.objectContaining({ lesson: "load-balancing", step: 6, done: false })]);
    await page.evaluate(() => window.localStorage.clear());
    await page.reload();
    await expect(page.getByRole("list", { name: "Scalability lessons" })).toContainText("Step 6 of 8");
    await expect(page.getByRole("link", { name: "Continue: Load balancing" })).toBeVisible();

    // If the server cannot be reached the lesson still works, and what was reached is sent later.
    await page.route("**/api/v1/learning/progress/**", (route) => route.abort());
    await page.goto(PATH.learnAt("system-design/caching?step=3"));
    await expect(page.getByRole("region", { name: "First time: a miss" })).toBeVisible();
    // A step is recorded once it is known who is reading; the account button appears at that moment.
    await expect(page.getByRole("banner").getByRole("button", { name: "Your account" })).toBeVisible();
    await page.unroute("**/api/v1/learning/progress/**");
    await page.goto(PATH.learnAt("system-design"));
    await expect(page.getByRole("list", { name: "Caching lessons" })).toContainText("Step 3 of 8");
    await expect.poll(async () => (await (await page.request.get("/api/v1/learning/progress")).json()).items.map((i: { lesson: string }) => i.lesson)).toEqual(["caching", "load-balancing"]);

    // The Learn page shows the course's progress; starting again asks first, then forgets it everywhere.
    await page.goto(PATH.learn);
    await expect(page.getByRole("link", { name: "Continue: Load balancing" })).toBeVisible();
    await page.getByRole("button", { name: "Start again" }).click();
    const dialog = page.getByRole("dialog", { name: "Start again?" });
    await expect(dialog).toContainText("on this device and in your account");
    await dialog.getByRole("button", { name: "Start again" }).click();
    await expect(page.getByRole("list", { name: "Courses", exact: true }).getByRole("listitem").first()).toContainText("0 of 6 finished");
    await expect(page.getByRole("button", { name: "Start again" })).toHaveCount(0);
    expect((await (await page.request.get("/api/v1/learning/progress")).json()).items).toEqual([]);
  });

  test("the try step is a playground: turns, a failed server, weights and reset", async ({ page }) => {
    await page.goto(PATH.learnAt("system-design/load-balancing?step=7"));
    await expect(page.getByRole("region", { name: "Your turn: run the load balancer" })).toContainText("Try it");
    const sim = page.getByRole("group", { name: "Load balancing playground" });
    const servers = sim.getByRole("list", { name: "Servers" }).getByRole("listitem");
    const next = sim.getByRole("button", { name: "Send next request" });
    const said = sim.locator(".sim-said");

    for (let i = 0; i < 6; i++) await next.click();
    await expect(servers).toContainText(["2 assigned", "2 assigned", "2 assigned"]);
    await sim.getByRole("button", { name: "Mark unhealthy Server 1" }).click();
    await next.click();
    await next.click();
    await expect(servers).toContainText(["Unhealthy · 2 assigned", "3 assigned", "3 assigned"]);
    await expect(sim.locator(".sim-facts")).toContainText("Total requests8");
    await expectNoA11yViolations(page);

    await sim.getByRole("button", { name: "Reset" }).click();
    await sim.getByLabel("Weighted 3:2:1").check();
    for (let i = 0; i < 6; i++) await next.click();
    await expect(servers).toContainText(["3 assigned", "2 assigned", "1 assigned"]);
    for (const n of [1, 2, 3]) await sim.getByRole("button", { name: `Mark unhealthy Server ${n}` }).click();
    await next.click();
    await expect(said).toHaveText("Request 7 was dropped: no server is healthy.");

    // Finishing the lesson: the last step leads to the questions, and the lesson counts as done.
    await page.getByRole("button", { name: "Next: Recap" }).click();
    await page.getByRole("link", { name: "Check what you learned" }).click();
    const quiz = page.getByRole("region", { name: "Check what you learned" });
    await expect(quiz.getByRole("button", { name: "Check my answers" })).toBeDisabled();
    const questions = quiz.getByRole("group");
    for (let i = 0; i < (await questions.count()); i++) await questions.nth(i).getByRole("radio").nth(1).check();
    await quiz.getByRole("button", { name: "Check my answers" }).click();
    await expect(quiz.getByRole("status")).toHaveText("2 of 3 correct.");
    await expect(quiz).toContainText("Not quite. The answer is:");
    await page.getByRole("link", { name: "Next lesson: Caching: remember the answer" }).click();
    await expect(page).toHaveURL(/\/prepare\/learn\/system-design\/caching$/);
    await page.goto(PATH.learnAt("system-design"));
    await expect(page.getByRole("list", { name: "Scalability lessons" })).toContainText("Finished");
    await expect(page.getByRole("region", { name: "Your progress" })).toContainText("1 of 6 lessons finished.");
    await page.goto(PATH.learn);
    await expect(page.getByRole("list", { name: "Courses", exact: true })).toContainText("1 of 6 finished");
  });

  test("API gateway playground: 200, 401 and 429, with authentication checked first", async ({ page }) => {
    await page.goto(PATH.learnAt("system-design/api-gateway?step=7"));
    const sim = page.getByRole("group", { name: "API gateway simulation" });
    const result = sim.locator(".sim-result");
    await expect(result).toContainText("200 OK");
    await sim.getByLabel("Valid token").uncheck();
    await expect(result).toContainText("401 Unauthorized");
    await sim.getByLabel(/^Rate:/).fill("150");
    await expect(result).toContainText("401 Unauthorized"); // still: the limit is not looked at
    await sim.getByLabel("Valid token").check();
    await expect(result).toContainText("429 Too Many Requests");
    await sim.getByLabel(/^Rate:/).fill("100");
    await expect(result).toContainText("200 OK");
    // Arrow keys inside a slider move the slider, not the lesson.
    await sim.getByLabel(/^Rate:/).focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("region", { name: "Your turn: be the client" })).toBeVisible();
    await expectNoA11yViolations(page);
  });

  test("AWS failure playground, the optional deeper material, and a phone", async ({ page }) => {
    await page.goto(PATH.learnAt("system-design/surviving-a-failure-on-aws?step=7"));
    const sim = page.getByRole("group", { name: "AWS highly available web application simulation" });
    const instances = sim.getByRole("list", { name: "Instances" }).getByRole("listitem");
    await sim.getByLabel(/^Traffic:/).fill("600");
    await sim.getByLabel("Instance in zone A has failed").check();
    await expect(instances).toContainText(["Unhealthy", "Healthy · 300 requests a second", "Healthy · 300 requests a second"]);
    await sim.getByLabel("Auto Scaling on").uncheck();
    await expect(instances).toContainText(["Unhealthy", "Overloaded · 600 requests a second", "Standby"]);

    // The longer material comes with the last step, closed until asked for; a cloud exercise says how to clean up.
    await page.getByRole("button", { name: "Next: Recap" }).click();
    const deeper = page.getByRole("region", { name: "Go deeper" });
    await expect(deeper.getByRole("heading", { name: "Clean up afterwards" })).toBeHidden();
    await deeper.getByText("Build it yourself").click();
    await expect(deeper.getByRole("heading", { name: "Clean up afterwards" })).toBeVisible();
    await deeper.getByText("Interview practice").click();
    await expect(deeper).toContainText("RTO is how long you may be down");
    await expectNoA11yViolations(page);

    // On a phone nothing runs off the side; the picture scrolls inside its own box.
    await page.goto(PATH.learnAt("system-design/caching?step=4"));
    await page.setViewportSize({ width: 390, height: 800 });
    await expect(page.getByRole("region", { name: "After that: a hit" })).toBeVisible();
    await expectNoA11yViolations(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/learn-narrow.png`, fullPage: true });
  });

  test("a coding lesson: guess first, step through the program, then write and run code", async ({ page }) => {
    await page.goto(PATH.learnAt("javascript"));
    await expect(page.getByRole("heading", { level: 1, name: "JavaScript" })).toBeVisible();
    await expect(page.getByRole("list", { name: "Asynchronous JavaScript lessons" }).getByRole("link")).toHaveText(["The event loop"]);
    await page.getByRole("link", { name: "The event loop" }).click();
    await expect(page).toHaveURL(/\/prepare\/learn\/javascript\/js-event-loop$/);

    // Guess before being told; the answer says whether, and the reason comes when it is right.
    const panel = page.getByRole("region", { name: "Four lines, in what order?" });
    const guess = panel.getByRole("group", { name: "What is printed, in order?" });
    await guess.getByLabel("A B C D").check();
    await expect(guess.getByRole("status")).toContainText("Not this one.");
    await guess.getByLabel("A D C B").check();
    await expect(guess.getByRole("status")).toContainText("Right. The plain lines run first");
    await expectNoA11yViolations(page);

    // Stepping shows the running line, the call stack, what is waiting, and what has been printed.
    const picture = page.getByRole("region", { name: "Picture for this step" });
    await page.getByRole("navigation", { name: "Steps in this lesson" }).getByRole("button", { name: /The promise/ }).click();
    await expect(picture.getByRole("list", { name: "Program, line by line" }).locator("[aria-current=step]")).toContainText("Promise.resolve().then");
    await expect(picture.getByRole("region", { name: "Waiting to run" })).toContainText('() => log("C")');
    await expect(picture.getByRole("region", { name: "Waiting to run" })).toContainText('() => log("B")');
    await expect(picture.getByRole("region", { name: "Console" }).getByRole("listitem")).toHaveText(["A"]);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/learn-code.png` });
    await expectNoA11yViolations(page);
    await page.getByRole("navigation", { name: "Steps in this lesson" }).getByRole("button", { name: /Then a task/ }).click();
    await expect(picture.getByRole("region", { name: "Console" }).getByRole("listitem")).toHaveText(["A", "D", "C", "B"]);
    await expect(picture.getByRole("region", { name: "Call stack" })).toContainText('() => log("B")');

    // The exercise really runs the code: timers included, and the order is what is checked.
    await page.getByRole("navigation", { name: "Steps in this lesson" }).getByRole("button", { name: /Try it/ }).click();
    const exercise = page.getByRole("group", { name: "Exercise: write and run code" });
    await exercise.getByRole("button", { name: "Run" }).click();
    await expect(exercise.getByRole("status")).toContainText("Not yet.");
    await expect(exercise.getByRole("region", { name: "What your code printed" }).getByRole("listitem")).toHaveText(["1", "3", "2"]);
    await exercise.getByLabel("Your code", { exact: true }).fill("console.log(1);\nsetTimeout(() => {\n  console.log(2);\n  console.log(3);\n}, 0);");
    await exercise.getByRole("button", { name: "Run" }).click();
    await expect(exercise.getByRole("status")).toContainText("It works.");
    await expect(exercise.getByRole("region", { name: "What your code printed" }).getByRole("listitem")).toHaveText(["1", "2", "3"]);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/learn-exercise.png` });
    await expectNoA11yViolations(page);
  });

  test("an exercise checks what the code returns, survives broken code, and keeps it away from the app", async ({ page }) => {
    await page.goto(PATH.learnAt("javascript/js-values-and-references?step=8"));
    const exercise = page.getByRole("group", { name: "Exercise: write and run code" });
    const code = exercise.getByLabel("Your code", { exact: true });
    const run = exercise.getByRole("button", { name: "Run" });
    const checks = exercise.getByRole("list", { name: "Checks" }).getByRole("listitem");

    // As given, it changes the object it was handed: two checks say so, with what they got.
    await expect(exercise.getByRole("button", { name: "Show a solution" })).toHaveCount(0); // not before a try
    await run.click();
    await expect(exercise.getByRole("status")).toContainText("Not yet. 2 of 4 checks passed.");
    await expect(checks.nth(2)).toContainText("Failed: The original is not changed");
    await expect(checks.nth(2)).toContainText('Got "Bob"');

    // A solution is offered after a try; the fix passes every check.
    await exercise.getByRole("button", { name: "Show a solution" }).click();
    await expect(exercise.getByRole("figure")).toContainText("return { ...user, name };");
    await code.fill("function rename(user, name) {\n  return { ...user, name };\n}\nconsole.log(rename({ name: 'Ada', tags: ['a'] }, 'Bob'));");
    await run.click();
    await expect(exercise.getByRole("status")).toContainText("It works. Every check passed.");
    await expect(exercise.getByRole("region", { name: "What your code printed" })).toContainText('{ name: "Bob", tags: ["a"] }');

    // Code that does not parse, or throws, says so and breaks nothing.
    await code.fill("function rename(user, name) {");
    await run.click();
    await expect(exercise.getByRole("status")).toContainText("The code stopped with an error.");
    await expect(exercise.locator(".exercise-error")).toContainText("SyntaxError");

    // A loop that never ends is stopped, and the page still works afterwards.
    await code.fill("while (true) {}");
    await run.click();
    await expect(exercise.locator(".exercise-error")).toContainText("ran for too long and was stopped", { timeout: 10_000 });
    await exercise.getByRole("button", { name: "Start over" }).click();
    await expect(code).toHaveValue(/This changes the object it was given/);

    // The code runs shut away from the app: no page, no cookies, another origin, and it cannot call the API as me.
    await code.fill(
      [
        "function rename(u, n) { return { ...u, name: n }; }",
        "console.log(typeof document, typeof localStorage, self.origin);",
        `fetch("${new URL(page.url()).origin}/api/v1/auth/session", { credentials: "include" })`,
        "  .then((r) => r.json()).then((s) => console.log('signed in:', s.signedIn))",
        "  .catch(() => console.log('request refused'));",
      ].join("\n"),
    );
    await run.click();
    const printed = exercise.getByRole("region", { name: "What your code printed" }).getByRole("listitem");
    await expect(printed.first()).toHaveText("undefined undefined null");
    await expect(exercise.getByRole("region", { name: "What your code printed" })).not.toContainText("signed in: true");
  });

  test("a TypeScript lesson shows what the compiler knows and reports, and its exercise is judged by the real compiler", async ({ page }) => {
    test.slow(); // the first check downloads the compiler
    await page.goto(PATH.learnAt("typescript"));
    await expect(page.getByRole("heading", { level: 1, name: "TypeScript" })).toBeVisible();
    await page.getByRole("link", { name: "Types catch mistakes early", exact: true }).click();
    await expect(page).toHaveURL(/\/prepare\/learn\/typescript\/ts-types-catch-mistakes$/);

    // Step 2: the error is there before anything runs, on the line it belongs to, with what the compiler knows beside it.
    await page.getByRole("button", { name: "Next: Say the type" }).click();
    const picture = page.getByRole("region", { name: "Picture for this step" });
    const compiler = picture.getByRole("region", { name: "Compiler" });
    await expect(compiler).toContainText("Line 5");
    await expect(compiler).toContainText("Argument of type 'number' is not assignable to parameter of type 'string'.");
    await expect(picture.getByRole("list", { name: "Program, line by line" }).getByRole("listitem").nth(4)).toContainText("the compiler reports an error on this line");
    await expect(picture.getByRole("region", { name: "What TypeScript knows" })).toContainText("string");
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/learn-ts.png` });
    await expectNoA11yViolations(page);

    // Step 3: fixed, it compiles, and only then is there output.
    await page.getByRole("button", { name: "Next: It compiles" }).click();
    await expect(compiler).toContainText("No errors: it compiles.");
    await expect(picture.getByRole("region", { name: "Console" }).getByRole("listitem")).toHaveText(["ADA!"]);

    // The exercise: as given, the real compiler refuses it and the code is not run.
    await page.getByRole("navigation", { name: "Steps in this lesson" }).getByRole("button", { name: /Try it/ }).click();
    const exercise = page.getByRole("group", { name: "Exercise: write and run code" });
    await exercise.getByRole("button", { name: "Check and run" }).click();
    await expect(exercise.getByRole("status")).toContainText("The compiler found 3 problems, so the code was not run.", { timeout: 60_000 });
    const found = exercise.getByRole("list", { name: "What the compiler found" }).getByRole("listitem");
    await expect(found.first()).toContainText("Line 1");
    await expect(found.first()).toContainText("implicitly has an 'any' type");
    await expect(found.last()).toContainText("Unused '@ts-expect-error' directive");
    await expect(exercise.getByRole("region", { name: "What your code printed" })).toHaveCount(0);

    // With the types added, it compiles, runs, and passes its check.
    const code = exercise.getByLabel("Your code (TypeScript)");
    await code.fill((await code.inputValue()).replace("function total(price, quantity)", "function total(price: number, quantity: number)"));
    await exercise.getByRole("button", { name: "Check and run" }).click();
    await expect(exercise.getByRole("status")).toContainText("It works. It compiles, and every check passed.");
    await expect(exercise.getByRole("region", { name: "What your code printed" }).getByRole("listitem")).toHaveText(["15"]);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/learn-ts-exercise.png` });
    await expectNoA11yViolations(page);

    // Types that are right but code that is wrong: it compiles, runs, and the check fails.
    await code.fill((await code.inputValue()).replace("return price * quantity;", "return price + quantity;"));
    await exercise.getByRole("button", { name: "Check and run" }).click();
    await expect(exercise.getByRole("status")).toContainText("Not yet. 0 of 1 checks passed.");
  });

  test("a C# lesson steps through a program: memory, output, a compiler warning, and guesses along the way", async ({ page }) => {
    await page.goto(PATH.learnAt("csharp"));
    await expect(page.getByRole("heading", { level: 1, name: "C# and .NET" })).toBeVisible();
    await expect(page.getByRole("list", { name: "Types and memory lessons" }).getByRole("link")).toHaveText(["Value types and reference types", "null, and how the compiler helps", "Records: data that compares by value", "Pattern matching and switch expressions"]);
    await expect(page.getByRole("list", { name: "Building applications lessons" }).getByRole("link")).toHaveText(["Dependency injection lifetimes"]);
    await expect(page.getByRole("region", { name: "Your progress" })).toContainText("0 of 12 lessons finished.");
    await page.getByRole("link", { name: "Value types and reference types", exact: true }).click();
    await expect(page).toHaveURL(/\/prepare\/learn\/csharp\/cs-value-and-reference-types$/);

    // The program is labelled with its language, and the lesson opens with a guess.
    const picture = page.getByRole("region", { name: "Picture for this step" });
    await expect(picture.getByRole("heading", { name: "Program (C#)" })).toBeVisible();
    const guess = page.getByRole("group", { name: "What does line 4 print?" });
    await guess.getByLabel("9").check();
    await expect(guess.getByRole("status")).toContainText("Not this one.");
    await guess.getByLabel("1", { exact: true }).check();
    await expect(guess.getByRole("status")).toContainText("Right. A struct is a value type");

    // A class: two variables, one object in memory.
    const steps = page.getByRole("navigation", { name: "Steps in this lesson" });
    await steps.getByRole("button", { name: /^4 class$/ }).click();
    await expect(picture.getByRole("region", { name: "Variables" })).toContainText("→ #1");
    await expect(picture.getByRole("region", { name: "Objects in memory" })).toContainText("Point { X = 9 }");
    await expect(picture.getByRole("region", { name: "Console" }).getByRole("listitem")).toHaveText(["9"]);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/learn-cs.png` });

    // null: it compiles, with a warning on the line, and then stops when it runs.
    await steps.getByRole("button", { name: /^8 null$/ }).click();
    const compiler = picture.getByRole("region", { name: "Compiler" });
    await expect(compiler).toContainText("No errors: it compiles, with a warning.");
    await expect(compiler).toContainText("Warning, line 2");
    await expect(compiler).toContainText("Dereference of a possibly null reference.");
    await expect(picture.getByRole("list", { name: "Program, line by line" }).getByRole("listitem").nth(1)).toContainText("the compiler warns about this line");
    await expect(picture.getByRole("region", { name: "Console" })).toContainText("System.NullReferenceException");
    await expectNoA11yViolations(page);

    // C# does not run in the browser, so there is no code box here: the questions at the end are the check.
    await expect(steps.getByRole("button", { name: /Try it/ })).toHaveCount(0);
    await steps.getByRole("button", { name: /Recap/ }).click();
    await expect(page.getByRole("region", { name: "Check what you learned" })).toBeVisible();
    await expect(page.getByRole("group", { name: "Exercise: write and run code" })).toHaveCount(0);

    // A step can also be about code the C# compiler refuses: the line is marked and the compiler's words are shown.
    await page.goto(PATH.learnAt("csharp/cs-records?step=5"));
    await expect(page.getByRole("region", { name: "Once made, it does not change" })).toBeVisible();
    const refused = page.getByRole("region", { name: "Picture for this step" }).getByRole("region", { name: "Compiler" });
    await expect(refused).toContainText("Line 2");
    await expect(refused).toContainText("Init-only property or indexer 'Money.Amount' can only be assigned");
    await expectNoA11yViolations(page);

    // A program that needs a package says what goes at the top of the file, without cluttering the lesson's code.
    await page.goto(PATH.learnAt("csharp/cs-di-lifetimes?step=5"));
    const scoped = page.getByRole("region", { name: "Picture for this step" });
    await expect(scoped.getByText("Needs at the top of the file: using Microsoft.Extensions.DependencyInjection;")).toBeVisible();
    await expect(scoped.getByRole("list", { name: "Program, line by line" }).getByRole("listitem").first()).toContainText("var services = new ServiceCollection();");
    await expect(scoped.getByRole("region", { name: "Console" }).getByRole("listitem")).toHaveText(["1 0"]);
    await expectNoA11yViolations(page);
  });

  test("a C# exercise is compiled and run by the code-running service, and says so before anything is sent", async ({ page }) => {
    // Stand in for the service: the first run does not compile, the second passes every check.
    const sent: string[] = [];
    await page.route("**/api/v1/learning/run", async (route) => {
      if (route.request().method() === "GET") return route.fulfill({ json: { configured: true, languages: ["csharp", "python"], runsLeftToday: 20 } });
      const { language, code } = route.request().postDataJSON() as { language: string; code: string };
      expect(language).toBe("csharp");
      sent.push(code);
      const before = code.split("\n").indexOf("// ---- your code ----") + 1;
      if (sent.length === 1)
        return route.fulfill({ json: { outcome: "compile_error", stdout: "", stderr: "", compileOutput: `/box/Main.cs(${before + 3},5): error CS0103: The name 'oops' does not exist in the current context [/box/Main.csproj]`, timeMs: null, runsLeftToday: 19 } });
      const marker = /##check-[a-z0-9]+/.exec(code)![0];
      const names = ["Over 50 gives CHAIR then DESK", "Over 1000 gives nothing", "Exactly the limit is not over it", "The list given is not changed"];
      return route.fulfill({ json: { outcome: "ok", stdout: ["debug line", ...names.map((n) => `${marker}|${n}|True|ok`)].join("\n"), stderr: "", compileOutput: "", timeMs: 120, runsLeftToday: 18 } });
    });

    await page.goto(PATH.learnAt("csharp/cs-linq?step=9"));
    await expect(page.getByRole("region", { name: "Your turn: a query of your own" })).toBeVisible();
    const exercise = page.getByRole("group", { name: "Exercise: write and run code" });
    // Before anything is sent: where the code goes, what to keep out of it, and how many runs are left.
    await expect(exercise.getByText(/sent to a code-running service outside Career Studio/)).toBeVisible();
    await expect(exercise.getByText(/Keep names, passwords and anything private out of it\. 20 runs left today\./)).toBeVisible();
    await expect(exercise.getByLabel("Your code (C#)")).toHaveValue(/throw new NotImplementedException\(\);/);
    await expectNoA11yViolations(page);

    // The compiler's error is shown on the learner's own line, not the line of the whole program.
    await exercise.getByRole("button", { name: "Run", exact: true }).click();
    await expect(exercise.getByRole("status")).toContainText("The compiler found 1 problem, so the code was not run.");
    const found = exercise.getByRole("list", { name: "What the compiler found" }).getByRole("listitem");
    await expect(found).toHaveText(["Line 3The name 'oops' does not exist in the current context"]);
    await expect(exercise.getByText("19 runs left today.")).toBeVisible();
    // What was sent is the exercise's checks followed by the learner's code.
    expect(sent[0]).toContain('Check("Over 50 gives CHAIR then DESK"');
    expect(sent[0]!.trimEnd().endsWith("record Product(string Name, decimal Price);")).toBe(true);

    await exercise.getByRole("button", { name: "Run", exact: true }).click();
    await expect(exercise.getByRole("status")).toContainText("It works. It compiles, and every check passed.");
    await expect(exercise.getByRole("list", { name: "Checks" }).getByRole("listitem")).toHaveCount(4);
    await expect(exercise.getByRole("region", { name: "What your code printed" }).getByRole("listitem")).toHaveText(["debug line"]);
    await expectNoA11yViolations(page);
  });

  test("where running C# is not set up, the exercise says so and still offers the solution", async ({ page }) => {
    // The test copy has no key for the code-running service.
    await page.goto(PATH.learnAt("csharp/cs-dictionaries?step=9"));
    const exercise = page.getByRole("group", { name: "Exercise: write and run code" });
    await expect(exercise.getByText("Running C# is not set up on this copy of Career Studio.")).toBeVisible();
    await expect(exercise.getByRole("button", { name: "Run", exact: true })).toHaveCount(0);
    await exercise.getByRole("button", { name: "Show a solution" }).click();
    await expect(exercise.getByRole("figure")).toContainText("counts.GetValueOrDefault(name) + 1");
    // The server refuses a run too, whatever the page does.
    const refused = await page.request.post("/api/v1/learning/run", { headers: { "X-CareerStudio-Client": "web" }, data: { language: "csharp", code: "Console.WriteLine(1);" } });
    expect(refused.status()).toBe(503);
  });

  test("a DSA lesson shows the algorithm on real cells, plays it on the learner's own numbers, and has code to write", async ({ page }) => {
    await page.goto(PATH.learnAt("dsa"));
    await expect(page.getByRole("heading", { level: 1, name: "Data structures and algorithms" })).toBeVisible();
    await page.getByRole("link", { name: /Binary search: halve it every time/ }).first().click();
    await expect(page).toHaveURL(/\/prepare\/learn\/dsa\/dsa-binary-search$/);
    const picture = page.getByRole("region", { name: "Picture for this step" });
    const steps = page.getByRole("navigation", { name: "Steps in this lesson" });

    // A step's picture is a moment of the real run: the cells, what is ruled out, and where the pointers are.
    await steps.getByRole("button", { name: /Throw half/ }).click();
    await expect(picture.getByText("Cells: 3 (ruled out), 8 (ruled out), 12 (ruled out), 17 (ruled out), 21, 30, 42. Pointers: lo at position 4, hi at position 6.", { exact: false })).toBeAttached();
    await expect(picture.getByRole("region", { name: "Variables" })).toContainText("lo4");
    await expect(picture.locator(".code-lines li[aria-current=step]")).toContainText("if (list[mid] < target) lo = mid + 1;");
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/dsa-step.png` });
    await expectNoA11yViolations(page);

    // The player: stepping moves through the run, and the note says what happened.
    await steps.getByRole("button", { name: /Watch it/ }).click();
    const player = page.getByRole("group", { name: "Binary search: watch it run" });
    await expect(player.getByText("Moment 1 of 5")).toBeVisible();
    await player.getByRole("button", { name: "Step", exact: true }).click();
    await expect(player.getByText("Look at the middle of what is left: position 3, which holds 17.")).toBeVisible();
    await expect(player.locator(".algo-cell.is-active")).toHaveText("17");
    // The same moment in C#: the running line follows the language.
    await player.getByLabel("Language").selectOption("C#");
    await expect(player.locator(".code-lines li[aria-current=step]")).toContainText("int mid = lo + (hi - lo) / 2;");
    await player.getByLabel("Language").selectOption("JavaScript");

    // Playing runs to the end by itself and can be paused; it never starts unasked.
    await player.getByLabel("Speed").selectOption("Fast");
    await player.getByRole("button", { name: "Play", exact: true }).click();
    await expect(player.getByRole("button", { name: "Pause" })).toBeVisible();
    await expect(player.getByText("Moment 5 of 5")).toBeVisible();
    await expect(player.getByText("30 is the target. Found at position 5. Returns 5.")).toBeVisible();
    await expect(player.locator(".algo-cell.is-match")).toHaveText("30");
    await expect(player.getByRole("button", { name: "Play again" })).toBeVisible();

    // Input that cannot be shown is refused with a reason, and what was playing stays.
    await player.getByLabel("Numbers").fill("9, x, 3");
    await player.getByRole("button", { name: "Use my values" }).click();
    await expect(player.getByRole("alert")).toHaveText("Use whole numbers from -99 to 999.");
    await expect(player.getByText("Moment 5 of 5")).toBeVisible();
    // The learner's own numbers, given out of order, are sorted and searched; this one is not there.
    await player.getByLabel("Numbers").fill("40, 10, 30, 20");
    await player.getByLabel("Number to find").fill("25");
    await player.getByRole("button", { name: "Use my values" }).click();
    await expect(player.getByRole("alert")).toHaveCount(0);
    await expect(player.locator(".algo-cell")).toHaveText(["10", "20", "30", "40"]);
    for (let i = 0; i < 12 && (await player.getByRole("button", { name: "Step", exact: true }).isEnabled()); i++) await player.getByRole("button", { name: "Step", exact: true }).click();
    await expect(player.getByText(/25 is not in the list\. Returns -1\./)).toBeVisible();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/dsa-player.png`, fullPage: true });
    await expectNoA11yViolations(page);

    // Then they write it: the lesson's own solution passes every check, in the browser.
    await steps.getByRole("button", { name: /Your turn/ }).click();
    const exercise = page.getByRole("group", { name: "Exercise: write and run code" });
    await exercise.getByRole("button", { name: "Run" }).click();
    await expect(exercise.getByRole("status")).toContainText("Not yet.");
    await exercise.getByLabel("Your code", { exact: true }).fill(binarySearch.steps.find((s) => s.exercise)!.exercise!.solution);
    await exercise.getByRole("button", { name: "Run" }).click();
    await expect(exercise.getByRole("status")).toContainText("It works. Every check passed.");
  });

  test("sorting is drawn as bars that swap, and a stack is drawn beside the brackets", async ({ page }) => {
    await page.goto(PATH.learnAt("dsa/dsa-bubble-sort?step=9"));
    const sort = page.getByRole("group", { name: "Bubble sort: watch it run" });
    await expect(sort.locator(".algo-cells.is-bars .algo-cell")).toHaveText(["5", "2", "8", "1", "4"]);
    await sort.getByRole("button", { name: "Step", exact: true }).click();
    await sort.getByRole("button", { name: "Step", exact: true }).click();
    await expect(sort.getByText("Swap them. 5 moves one place to the right.")).toBeVisible();
    // The same two elements have changed places: 2 now stands at position 0 and 5 at position 1.
    await expect(sort.locator(".algo-cell.is-swap")).toHaveText(["5", "2"]);
    expect(await sort.locator(".algo-cell").evaluateAll((cells) => cells.map((c) => `${c.textContent}@${(c as HTMLElement).style.getPropertyValue("--at")}`).slice(0, 2))).toEqual(["5@1", "2@0"]);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/dsa-sort.png`, fullPage: true });
    await expectNoA11yViolations(page);

    await page.goto(PATH.learnAt("dsa/dsa-stacks?step=9"));
    const stack = page.getByRole("group", { name: "A stack: matching brackets: watch it run" });
    await stack.getByLabel("Text with brackets").fill("([)]");
    await stack.getByRole("button", { name: "Use my values" }).click();
    for (let i = 0; i < 3; i++) await stack.getByRole("button", { name: "Step", exact: true }).click();
    await expect(stack.getByText(/the last one opened was \[\. They do not match\. Not balanced\. Returns false\./)).toBeVisible();
    await expect(stack.locator(".algo-stack li")).toHaveText(["(◀ top"]);
    await page.waitForTimeout(600); // let the boxes settle before the picture is taken
    await expect(stack.getByRole("button", { name: "Step", exact: true })).toBeDisabled();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/dsa-stack.png`, fullPage: true });
    await expectNoA11yViolations(page);
  });

  test("a tree is drawn as boxes hanging from a root, and the player has a bar to drag like a video", async ({ page }) => {
    await page.goto(PATH.learnAt("dsa/dsa-binary-search-tree?step=3"));
    const picture = page.getByRole("region", { name: "Picture for this step" });
    // The step's picture is the tree at that moment, labelled, with the same content in words.
    await expect(picture.locator(".algo-label")).toHaveText(["Numbers to add, in this order", "Tree"]);
    await expect(picture.locator(".algo-node")).toHaveText(["8root", "3", "10"]);
    await expect(picture.getByText("Tree: 8 at the root; 3 left of 8; 10 right of 8 (finished).", { exact: false })).toBeAttached();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/dsa-tree-step.png` });
    await expectNoA11yViolations(page);

    await page.getByRole("navigation", { name: "Steps in this lesson" }).getByRole("button", { name: /Watch it/ }).click();
    const player = page.getByRole("group", { name: "Binary search tree: watch it run" });
    const seek = player.getByRole("slider", { name: "Position in the animation" });
    await expect(seek).toHaveAttribute("aria-valuetext", "Moment 1 of 19");
    await expect(player.locator(".algo-node")).toHaveCount(0);
    // Dragging the bar (here: End on the keyboard) goes straight to any moment, as in a video.
    await seek.press("End");
    await expect(player.getByText("Moment 19 of 19")).toBeVisible();
    await expect(player.locator(".algo-node")).toHaveCount(6);
    await expect(player.locator(".algo-node.is-match")).toHaveText("6");
    await expect(player.getByText("6 is the target. Found after looking at 3 of 6 boxes. Returns true.")).toBeVisible();
    await seek.press("Home");
    await expect(player.locator(".algo-node")).toHaveCount(0);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/dsa-tree-start.png`, fullPage: true });

    // Numbers in sorted order make one long line; one more and it is too tall to draw, which is said.
    await player.getByLabel("Numbers to add, in order").fill("1, 2, 3, 4, 5");
    await player.getByRole("button", { name: "Use my values" }).click();
    await expect(player.getByRole("alert")).toContainText("more than 4 levels deep");
    await player.getByLabel("Numbers to add, in order").fill("5, 2, 8, 1, 3, 9");
    await player.getByLabel("Number to look for").fill("3");
    await player.getByRole("button", { name: "Use my values" }).click();
    await seek.press("End");
    await expect(player.locator(".algo-node.is-match")).toHaveText("3");
    await page.waitForTimeout(600); // let the boxes finish arriving before the picture is taken
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/dsa-tree.png`, fullPage: true });
    await expectNoA11yViolations(page);
  });

  test("a queue is drawn with its front and back, and a linked list as boxes joined by arrows", async ({ page }) => {
    await page.goto(PATH.learnAt("dsa/dsa-queues?step=4"));
    const picture = page.getByRole("region", { name: "Picture for this step" });
    // The step's picture: 8 and 3 visited, and 10 waiting in front of 3's children.
    await expect(picture.locator(".algo-queue li")).toHaveText(["10", "1", "6"]);
    await expect(picture.locator(".algo-node.is-queued")).toHaveText(["10", "1", "6"]);
    await expect(picture.getByText("Queue, front first: 10, 1, 6.", { exact: false })).toBeAttached();
    await expectNoA11yViolations(page);

    await page.getByRole("navigation", { name: "Steps in this lesson" }).getByRole("button", { name: /Watch it/ }).click();
    const walk = page.getByRole("group", { name: "A queue: a tree, level by level: watch it run" });
    await expect(walk.locator(".algo-queue li")).toHaveText(["8"]);
    await walk.getByRole("slider", { name: "Position in the animation" }).press("End");
    await expect(walk.getByText(/every box has been visited.*Returns \[8, 3, 10, 1, 6, 14\]\./)).toBeVisible();
    await expect(walk.locator(".algo-queue li")).toHaveText(["empty"]);
    await expect(walk.locator(".algo-cell")).toHaveText(["8", "3", "10", "1", "6", "14"]);
    await walk.getByRole("slider", { name: "Position in the animation" }).press("Home");
    for (let i = 0; i < 4; i++) await walk.getByRole("button", { name: "Step", exact: true }).click();
    await page.waitForTimeout(600);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/dsa-queue.png`, fullPage: true });
    await expectNoA11yViolations(page);

    await page.goto(PATH.learnAt("dsa/dsa-linked-lists?step=9"));
    const list = page.getByRole("group", { name: "Linked list: removing a node: watch it run" });
    await expect(list.locator(".algo-link")).toHaveText(["8•", "3•", "10•", "6∅null"]);
    await expect(list.locator(".algo-head")).toHaveText("head ▼");
    await list.getByRole("slider", { name: "Position in the animation" }).press("End");
    await expect(list.getByText(/Point 3's arrow past it, at 6\..*Returns 8 → 3 → 6\./)).toBeVisible();
    await expect(list.locator(".algo-link.is-out")).toHaveText("10•");
    await expect(list.getByText("Linked list: head points at 8. 8 points at 3; 3 points at 6; 10 points at 6 (ruled out); 6 points at nothing. Pointers: prev on 3.")).toBeAttached();
    await page.waitForTimeout(600);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/dsa-list.png`, fullPage: true });
    // Removing the first node moves the head.
    await list.getByLabel("Value to remove").fill("8");
    await list.getByRole("button", { name: "Use my values" }).click();
    await list.getByRole("slider", { name: "Position in the animation" }).press("End");
    await expect(list.getByText(/head simply moves on to 3\..*Returns 3 → 10 → 6\./)).toBeVisible();
    await expectNoA11yViolations(page);
  });

  test("reversing a linked list turns each arrow round, with three pointers under the nodes", async ({ page }) => {
    await page.goto(PATH.learnAt("dsa/dsa-reverse-linked-list?step=4"));
    const picture = page.getByRole("region", { name: "Picture for this step" });
    // The moment the chain is cut: 1 points at nothing, and only next still reaches the rest.
    await expect(picture.getByText("Linked list: head points at 1. 1 points at nothing (being looked at); 2 points at 3; 3 points at 4; 4 points at nothing. Pointers: cur on 1, next on 2.", { exact: false })).toBeAttached();
    await expect(picture.locator(".algo-list .algo-pointer")).toHaveText(["▲cur", "▲next"]);
    await expectNoA11yViolations(page);

    await page.goto(PATH.learnAt("dsa/dsa-reverse-linked-list?step=9"));
    const player = page.getByRole("group", { name: "Linked list: reversing it: watch it run" });
    await expect(player.locator(".algo-head")).toHaveCSS("left", "0px");
    await player.getByRole("slider", { name: "Position in the animation" }).press("End");
    await expect(player.getByText(/it is returned as the new head\..*Returns 4 → 3 → 2 → 1\./)).toBeVisible();
    await expect(player.getByText("Linked list: head points at 4. 1 points at nothing (finished); 2 points at 1 (finished); 3 points at 2 (finished); 4 points at 3 (finished). Pointers: prev on 4.")).toBeAttached();
    await expect(player.locator(".algo-head")).not.toHaveCSS("left", "0px");
    await page.waitForTimeout(600);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/dsa-reverse.png`, fullPage: true });
    await player.getByRole("slider", { name: "Position in the animation" }).fill("7");
    await page.waitForTimeout(600);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/dsa-reverse-mid.png` });
    await expectNoA11yViolations(page);
  });

  test("recursion is shown as frames piling up on the call stack and coming off with their answers", async ({ page }) => {
    await page.goto(PATH.learnAt("dsa/dsa-recursion?step=4"));
    const picture = page.getByRole("region", { name: "Picture for this step" });
    // At the base case: three frames waiting and one answering. Only the stack is drawn; there is no row of cells.
    await expect(picture.locator(".algo-label")).toHaveText(["Call stack"]);
    await expect(picture.locator(".algo-stack li")).toHaveText(["factorial(1) returns 1◀ top", "2 × factorial(1) = ?", "3 × factorial(2) = ?", "4 × factorial(3) = ?"]);
    await expect(picture.locator(".algo-cells")).toHaveCount(0);
    await expectNoA11yViolations(page);

    await page.getByRole("navigation", { name: "Steps in this lesson" }).getByRole("button", { name: /Watch it/ }).click();
    const player = page.getByRole("group", { name: "Recursion: factorial on the call stack: watch it run" });
    const seek = player.getByRole("slider", { name: "Position in the animation" });
    await seek.fill("9");
    await expect(player.getByText(/factorial\(2\) wakes up with rest = 1, and returns 2 × 1 = 2\./)).toBeVisible();
    await expect(player.locator(".algo-stack li").first()).toHaveText("2 × 1 returns 2◀ top");
    await page.waitForTimeout(500);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/dsa-recursion.png` });
    await seek.press("End");
    await expect(player.getByText(/The call stack is empty again\. Returns 24\./)).toBeVisible();
    await expect(player.locator(".algo-stack li")).toHaveText(["empty"]);
    // A number too big to draw is refused; the smallest goes straight to the base case.
    await player.getByLabel("Number (n)").fill("40");
    await player.getByRole("button", { name: "Use my values" }).click();
    await expect(player.getByRole("alert")).toHaveText("Give a whole number from 1 to 6.");
    await player.getByLabel("Number (n)").fill("1");
    await player.getByRole("button", { name: "Use my values" }).click();
    await expect(player.getByText("Moment 1 of 3")).toBeVisible();
    await expectNoA11yViolations(page);
  });

  test("Learn and Home follow the profile: a project manager is shown the project course first, and its lessons draw plans and people", async ({ page }) => {
    // The same account, with its profile saying it belongs to a project manager.
    const as = (title: string | null, target: string | null = null) => profileSays(page, title, target);
    await as("Senior Project Manager");
    await page.goto(PATH.learn);
    await expect(page.getByText("Chosen for you from your profile (Senior Project Manager): courses for project and delivery management come first.")).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "For you" })).toBeVisible();
    await expect(page.getByRole("list", { name: "Courses", exact: true }).getByRole("heading")).toHaveText(["Project management"]);
    // Nothing is taken away: the other courses are still there, after it.
    await expect(page.getByRole("list", { name: "Other courses" }).getByRole("heading")).toHaveText(["System design", "JavaScript", "TypeScript", "C# and .NET", "Data structures and algorithms"]);
    await expect(page.getByRole("link", { name: "Change your role on your profile" })).toHaveAttribute("href", PATH.profile);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/learn-pm.png`, fullPage: true });
    await expectNoA11yViolations(page);

    // The start page suggests the first lesson of that course.
    await page.goto(PATH.today);
    const next = page.getByRole("region", { name: "Learn next" });
    await expect(next).toContainText("Project management");
    await expect(next).toContainText("For project and delivery management");
    await expect(next.getByRole("link", { name: "Start the lesson" })).toHaveAttribute("href", PATH.learnAt("project-management/pm-scope-time-cost"));
    // ...and says how far through the course they are.
    await expect(next.getByRole("progressbar", { name: "Lessons finished in Project management" })).toHaveAttribute("max", "5");
    await expect(next).toContainText("0 of 5 in this course");
    await expectNoA11yViolations(page);

    // A lesson of that course: a plan drawn as tasks in order, with the ones that set the date marked.
    await page.goto(PATH.learnAt("project-management/pm-critical-path?step=4"));
    await expect(page.getByRole("heading", { level: 1, name: "The critical path: which tasks set the date" })).toBeVisible();
    const picture = page.getByRole("region", { name: "Picture for this step" });
    await expect(picture.getByText("Design (one that matters most here), 2 weeks", { exact: false })).toBeAttached();
    await expect(picture.getByText("Design must finish before Build", { exact: false })).toBeAttached();
    await expect(picture.getByRole("term").filter({ hasText: "Project length" })).toBeVisible();
    // Nothing moves along these lines, so there is no key to moving dots and nothing to pause.
    await expect(picture.getByRole("button", { name: "Pause" })).toHaveCount(0);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/pm-lesson.png` });
    await expectNoA11yViolations(page);

    // Someone aiming at a developer role is shown the developer courses first, whatever they do now.
    await page.unroute("**/api/v1/profile");
    await as("Project Manager", "Software Developer");
    await page.goto(PATH.learn);
    await expect(page.getByRole("list", { name: "Courses", exact: true }).getByRole("heading")).toHaveText(["System design", "JavaScript", "TypeScript", "C# and .NET", "Data structures and algorithms"]);
    await expect(page.getByRole("list", { name: "Other courses" }).getByRole("heading")).toHaveText(["Project management"]);

    // A profile that does not say: one list of everything, and no claim about who they are.
    await page.unroute("**/api/v1/profile");
    await as("Nurse");
    await page.goto(PATH.learn);
    await expect(page.getByRole("list", { name: "Courses", exact: true }).getByRole("heading")).toHaveCount(6);
    await expect(page.getByText("Chosen for you")).toHaveCount(0);
    await expect(page.getByRole("list", { name: "Other courses" })).toHaveCount(0);
  });

  test("the lesson studio is the owner's alone", async ({ page }) => {
    // The test account is not the owner: no link, no page, and the server refuses whatever is sent.
    await page.goto(PATH.learn);
    await expect(page.getByRole("heading", { level: 1, name: "Learn" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Lesson studio" })).toHaveCount(0);
    await page.goto(PATH.learnStudio);
    await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
    const refused = await page.request.post("/api/v1/learning/lessons", {
      headers: { "X-CareerStudio-Client": "web" },
      data: { course: "javascript", courseTitle: "JavaScript", module: "js-values", moduleTitle: "Values", kind: "code", topic: "Something to teach, at some length." },
    });
    expect(refused.status()).toBe(404);
  });

  test("the owner has a lesson written, checks it by running its code, reads the draft, and publishes it", async ({ page }) => {
    // Stand in for the owner's session and for the AI: the lesson that "comes back" is a real one under a new name.
    const lesson = { ...closures, slug: "javascript-functions-that-remember", title: "Functions that remember" };
    const item = { id: "0198a000-0000-7000-8000-000000000001", slug: lesson.slug, course: "javascript", module: "js-functions", title: lesson.title, status: "draft", model: "test-model", createdAt: new Date().toISOString(), lesson };
    let items: (typeof item)[] = [];
    const asked: { topic: string; kind: string; existing: { slug: string }[] }[] = [];
    await page.route("**/api/v1/auth/session", async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, json: { ...(await response.json()), owner: true } });
    });
    await page.route("**/api/v1/learning/lessons", async (route) => {
      if (route.request().method() === "GET") return route.fulfill({ json: { items } });
      asked.push(route.request().postDataJSON());
      items = [item];
      return route.fulfill({ json: item });
    });
    await page.route("**/api/v1/learning/lessons/*/publish", (route) => {
      items = [{ ...item, status: "published" }];
      return route.fulfill({ json: items[0] });
    });
    await page.route(`**/api/v1/learning/lessons/${item.id}`, (route) => {
      items = [];
      return route.fulfill({ status: 204 });
    });

    await page.goto(PATH.learn);
    await page.getByRole("link", { name: "Lesson studio" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Lesson studio" })).toBeVisible();
    await expect(page.getByText("None yet. Lessons you have written appear here as drafts.")).toBeVisible();

    // Too little said is caught here, before anything is sent.
    const form = page.getByRole("form", { name: "Write a lesson" });
    await form.getByRole("button", { name: "Write the lesson" }).click();
    await expect(form.getByText("Say what the lesson should teach, in a sentence or two.")).toBeVisible();
    await expect(form.getByLabel("What should the lesson teach?")).toBeFocused();
    expect(asked).toHaveLength(0);

    // The writer knows systems and JavaScript programs; TypeScript lessons are written by hand for now.
    await expect(form.getByLabel("Course").getByRole("option")).toHaveText(["System design", "JavaScript"]);
    await form.getByLabel("Course").selectOption("javascript");
    await form.getByLabel("Module").selectOption("js-functions");
    await form.getByLabel("What should the lesson teach?").fill("Closures: how a function remembers variables, with a counter example.");
    await form.getByRole("button", { name: "Write the lesson" }).click();
    await expect(form.getByRole("status")).toContainText("“Functions that remember” is written and waiting below as a draft.");
    // The AI is told what kind of lesson, and which lessons the course already has.
    expect(asked[0]!.kind).toBe("code");
    expect(asked[0]!.existing.map((l) => l.slug)).toEqual(["js-values-and-references", "js-closures", "js-event-loop"]);

    const draft = page.getByRole("list", { name: "Written lessons" }).getByRole("listitem").filter({ hasText: "Functions that remember" });
    await expect(draft).toContainText("Draft");
    await expect(draft).toContainText("JavaScript · Functions and scope");
    await expectNoA11yViolations(page);

    // Running its code: what matches is said, and what could not be confirmed is pointed out rather than hidden.
    await draft.getByRole("button", { name: /Run its code to check it/ }).click();
    const checks = draft.getByRole("list", { name: "Checks for Functions that remember" }).getByRole("listitem");
    await expect(checks.filter({ hasText: "prints what the lesson says: 1, 2" })).toHaveCount(1, { timeout: 30_000 });
    await expect(checks.filter({ hasText: "prints what the lesson says: 3, 3, 3" })).toHaveCount(1);
    await expect(checks.filter({ hasText: "the exercise’s solution passes its checks" })).toHaveCount(1);
    await expect(checks.filter({ hasText: "the starting code does not pass yet" })).toHaveCount(1);
    await expect(checks.filter({ hasText: "Look at this:" }).filter({ hasText: "makeCounter is not defined" })).toHaveCount(1); // a snippet that leans on an earlier one
    await expect(checks.filter({ hasText: "Not checked by running" })).toHaveCount(1);

    // The draft reads in the real lesson page, marked as a draft, and is listed in its course for the owner.
    await draft.getByRole("link", { name: /Read it/ }).click();
    await expect(page).toHaveURL(/\/prepare\/learn\/javascript\/javascript-functions-that-remember$/);
    await expect(page.getByText("This is a draft written by AI. Only you can see it.")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "Functions that remember" })).toBeVisible();
    await page.getByRole("link", { name: "Back to JavaScript" }).click();
    await expect(page.getByRole("list", { name: "Functions and scope lessons" })).toContainText("Draft: only you see this");

    await page.goto(PATH.learnStudio);
    const again = page.getByRole("list", { name: "Written lessons" }).getByRole("listitem").filter({ hasText: "Functions that remember" });
    await again.getByRole("button", { name: /^Publish/ }).click();
    await expect(again).toContainText("Published");
    await expect(again.getByRole("button", { name: /Take back to draft/ })).toBeVisible();

    // Removing asks first.
    await again.getByRole("button", { name: /^Remove/ }).click();
    await page.getByRole("dialog", { name: "Remove this lesson?" }).getByRole("button", { name: "Remove" }).click();
    await expect(page.getByText("None yet. Lessons you have written appear here as drafts.")).toBeVisible();
  });

  test("an address with no lesson, no course, or a course that is not written yet says so", async ({ page }) => {
    await page.goto(PATH.learnAt("system-design/no-such-lesson"));
    await expect(page.getByRole("heading", { level: 1, name: "Lesson not found" })).toBeVisible();
    await page.getByRole("link", { name: "See the lessons in System design" }).click();
    await expect(page).toHaveURL(/\/prepare\/learn\/system-design$/);

    await page.goto(PATH.learnAt("no-such-course"));
    await expect(page.getByRole("heading", { level: 1, name: "Course not found" })).toBeVisible();
    await page.goto(PATH.learnAt("angular"));
    await expect(page.getByRole("heading", { level: 1, name: "Angular is not ready yet" })).toBeVisible();
    await page.getByRole("link", { name: "See all courses" }).click();
    await expect(page).toHaveURL(AT.learn);
  });
});
