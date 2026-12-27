import { expect, test, type APIRequestContext, type Page } from "./fixtures";
import { standInEmailJobPage, standInSend } from "./journeys/audit";
import { DESKTOP, PHONE, expectFoldAndWords, expectNoA11yViolations, inFirstScreen, settled, unique } from "./helpers";
import { PATH, jobTab } from "./routes";

// Sprint 04b, story 2: send a job-email reply on the person's click. The real API has no Gmail in the test setup, so the send preview and the
// send are stood in for (page.route) with a fake sender that records every POST: nothing here can reach Gmail or send email. The job itself
// is a real job; its email, reply and tailoring are stood in for as in job-page.spec.ts.
const headers = { "X-CareerStudio-Client": "web" };
const created: string[] = [];
const json = (body: unknown, status = 200, extra: Record<string, string> = {}) => ({ status, contentType: status >= 400 ? "application/problem+json" : "application/json", headers: extra, body: JSON.stringify(body) });
const problem = (status: number, code: string, detail: string) => ({ status, code, title: detail, detail });
const TAILORED = { id: "00000000-0000-7000-8000-00000000f001", name: "Avery Example, tailored for Fabrikam" };
const EMAIL = {
  leadId: "00000000-0000-7000-8000-00000000e001", fromName: "Dana Lee", fromAddress: "dana@fabrikam.example", replyTo: null, subject: "Backend Engineer at Fabrikam",
  receivedAt: new Date().toISOString(), body: "Hi Avery, we have a Backend Engineer role. Are you available for a call this week?", hasDraft: false, preparedAt: new Date().toISOString(),
};
const REPLY = {
  subject: "Re: Backend Engineer at Fabrikam", body: "Hello Dana,\n\nThank you. I am available this week.\n\nBest regards,\nAvery", to: "dana@fabrikam.example",
  toFill: [], warnings: [], method: "basic", model: null, createdAt: new Date().toISOString(), resumeId: TAILORED.id, resumeName: TAILORED.name,
};
const PREVIEW = {
  to: "dana@fabrikam.example", from: "dana@fabrikam.example", subject: REPLY.subject, body: REPLY.body, attachmentName: "Avery-Example-Fabrikam.docx", warnings: [], replyToCheck: null, canSend: true,
  blocker: null, blockerMessage: null, previewToken: "tok-1", unresolved: null, replySent: null, earlierSends: [], draftMayRemain: false,
};
const SENT_AT = "2026-03-02T15:45:00Z";

type Posted = { subject: string; body: string; clientKey: string; previewToken: string } & Record<string, unknown>;
type Answer = { status?: number; body: unknown; headers?: Record<string, string> };

/** An email job with a written reply, the preview, and a fake sender that records each POST and answers from `answers` in turn. */
async function setup(
  page: Page,
  request: APIRequestContext,
  o: { title?: string; preview?: object; previews?: object[]; answers?: Answer[]; replySent?: object | null; delayMs?: number; email?: object; reply?: object; resolve?: Answer[]; live?: () => object | { fail: number }; onPost?: (n: number) => void; previewDelayMs?: number } = {},
) {
  const r = await request.post("/api/v1/positions", { headers, data: { title: o.title ?? unique("Email role"), clientName: "Fabrikam", description: "Senior Backend Engineer.\nRequirements: C# and SQL Server." } });
  expect(r.status()).toBe(201);
  const id = ((await r.json()) as { id: string }).id;
  created.push(id);
  const posts: Posted[] = [];
  const resolves: { sendId: string; outcome: string }[] = [];
  const state = { previewGets: 0 };
  const answers = [...(o.answers ?? [{ body: { status: "sent", to: "dana@fabrikam.example", subject: REPLY.subject, attachmentName: PREVIEW.attachmentName, sentAt: SENT_AT, clientKey: "x" } }])];
  await page.route(new RegExp(`/api/v1/positions/${id}$`), async (route) => {
    const real = await route.fetch();
    await route.fulfill({ response: real, json: { ...(await real.json()), sourceEmail: { ...EMAIL, ...(o.email ?? {}) } } });
  });
  await page.route(`**/api/v1/positions/${id}/tailoring`, (route) => (route.request().method() === "GET" ? route.fulfill(json({ tailoring: null, aiEnabled: false })) : route.continue()));
  await page.route(`**/api/v1/positions/${id}/reply`, (route) => (route.request().method() === "GET" ? route.fulfill(json({ recruiterEmail: null, reply: { ...REPLY, ...(o.reply ?? {}) }, sourceEmail: { ...EMAIL, ...(o.email ?? {}) }, replySent: o.replySent ?? null, earlierSends: [] })) : route.fallback()));
  await page.route(`**/api/v1/positions/${id}/reply/send-preview`, async (route) => {
    state.previewGets++;
    if (o.previewDelayMs) await new Promise((res) => setTimeout(res, o.previewDelayMs));
    const seq = o.previews ?? [o.preview ?? {}];
    const one = o.live ? o.live() : seq[Math.min(state.previewGets - 1, seq.length - 1)]!;
    if ("fail" in one) return route.fulfill(json({ title: "Server error", status: one.fail, code: "server_error" }, Number(one.fail)));
    return route.fulfill(json({ ...PREVIEW, replySent: o.replySent ?? null, ...one }));
  });
  const resolveAnswers = [...(o.resolve ?? [{ body: { ...PREVIEW } }])];
  await page.route(`**/api/v1/positions/${id}/reply/send-resolve`, (route) => {
    resolves.push(route.request().postDataJSON() as { sendId: string; outcome: string });
    const a = resolveAnswers.length > 1 ? resolveAnswers.shift()! : resolveAnswers[0]!;
    return route.fulfill(json(a.body, a.status ?? 200));
  });
  await page.route(`**/api/v1/positions/${id}/reply/send`, async (route) => {
    posts.push(route.request().postDataJSON() as Posted);
    o.onPost?.(posts.length);
    if (o.delayMs) await new Promise((res) => setTimeout(res, o.delayMs));
    const a = answers.length > 1 ? answers.shift()! : answers[0]!;
    const body = a.status && a.status < 400 ? { ...(a.body as object), clientKey: posts.at(-1)!.clientKey } : a.body;
    await route.fulfill(json(body, a.status ?? 200, a.headers));
  });
  return { id, posts, resolves, state };
}
test.afterEach(async ({ request }) => {
  for (const id of created.splice(0)) await request.delete(`/api/v1/positions/${id}`, { headers });
});

/** A deliberate press on the confirm Send: a moment after the confirm line opened (it ignores a press in its first 500 ms, which is a double tap). */
const pressConfirm = async (reply: import("@playwright/test").Locator) => {
  await reply.getByRole("group", { name: "Confirm sending" }).waitFor();
  await reply.page().waitForTimeout(600);
  await reply.getByTestId("send-confirm-yes").click();
};
const filled = (page: Page) => page.getByRole("main").locator(".btn-primary:visible");
const panel = (page: Page) => page.getByRole("tabpanel", { name: /Reply/ });

test.describe("Send a reply on the person's click", () => {
  test.beforeEach(() => test.slow());

  test("preview, edit, confirm, sent: nothing is posted before the confirm press, and the recipient is never in the request", async ({ page, request }) => {
    const { id, posts } = await setup(page, request);
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await expect(reply.getByTestId("reply-to-fixed")).toHaveText(/dana@fabrikam\.example/);
    await expect(reply.locator("#reply-to")).toHaveCount(0); // To is text, not a field
    await expect(reply.getByTestId("reply-send-attachment")).toContainText("Avery-Example-Fabrikam.docx");
    await expect(filled(page)).toHaveCount(1);
    await expectNoA11yViolations(page);

    await reply.getByLabel("Subject").fill("Re: Backend Engineer at Fabrikam (edited)");
    await reply.getByTestId("send-reply").click(); // click 1 (the Reply tab was opened by the address)
    const confirm = reply.getByRole("group", { name: "Confirm sending" });
    await expect(confirm).toContainText("Send to dana@fabrikam.example?");
    expect(posts).toHaveLength(0);
    await expect(filled(page)).toHaveCount(1);
    // The page as it is after the click, scrolled: the stage track has slid under the sticky top bar (that is any sticky bar over a scrolled page, and axe reports the
    // two rows of targets as overlapping), so it is left out of this scan only; the whole page is audited again from the top below, track included.
    await expectNoA11yViolations(page, { exclude: ".track-wrap" });
    await page.evaluate(() => window.scrollTo(0, 0));
    await expectNoA11yViolations(page);

    await page.waitForTimeout(600); // the confirm line ignores a press in its first 500 ms
    await confirm.getByRole("button", { name: "Send" }).click(); // click 2
    await expect(reply.getByTestId("reply-sent")).toContainText(/Sent from your Gmail at \d{1,2}:\d{2}/);
    await expect(reply.getByTestId("reply-sent")).toContainText("dana@fabrikam.example");
    await expect(reply.getByTestId("reply-sent-attachment")).toContainText("Avery-Example-Fabrikam.docx");
        await expect(reply.getByTestId("send-reply")).toHaveCount(0);
    await expect(page.getByTestId("stage-applied")).toHaveAttribute("aria-current", "step");
    expect(posts).toHaveLength(1);
    expect(posts[0]!.subject).toBe("Re: Backend Engineer at Fabrikam (edited)");
    // (Changed on purpose, review fixes: the request now carries the preview token the person looked at.)
    expect(Object.keys(posts[0]!).sort()).toEqual(["body", "clientKey", "previewToken", "subject"]);
    expect(posts[0]!.previewToken).toBe("tok-1");
    expect(posts[0]!.clientKey).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    await expectNoA11yViolations(page);
  });

  test("Cancel sends nothing and Send is still there", async ({ page, request }) => {
    const { id, posts } = await setup(page, request);
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await reply.getByTestId("send-reply").click();
    await reply.getByRole("button", { name: "Cancel" }).click();
    await expect(reply.getByRole("group", { name: "Confirm sending" })).toHaveCount(0);
    await expect(reply.getByTestId("send-reply")).toBeVisible();
    await reply.getByTestId("leave-draft").click();
    await expect(reply.getByTestId("draft-note")).toHaveText("Left as it is. Nothing was sent.");
    expect(posts).toHaveLength(0);
  });

  test("a double press on the confirm Send posts once", async ({ page, request }) => {
    const { id, posts } = await setup(page, request, { delayMs: 600 });
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await reply.getByTestId("send-reply").dblclick(); // the first press opens the confirm line; the second does nothing
    expect(posts).toHaveLength(0);
    await page.waitForTimeout(600); // the confirm line ignores a press in its first 500 ms
    await reply.getByTestId("send-confirm-yes").dblclick();
    await expect(reply.getByTestId("reply-sent")).toBeVisible();
    expect(posts).toHaveLength(1);
  });

  test("failed: the reason and the text are kept; trying again uses a new key; the draft stays an option", async ({ page, request }) => {
    const ok = { body: { status: "sent", to: "dana@fabrikam.example", subject: REPLY.subject, attachmentName: PREVIEW.attachmentName, sentAt: SENT_AT, clientKey: "x" } };
    const { id, posts } = await setup(page, request, { answers: [{ status: 502, body: problem(502, "send_failed", "Gmail refused the message.") }, ok] });
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await reply.getByLabel("Message").fill("My edited message, kept.");
    await reply.getByTestId("send-reply").click();
    await pressConfirm(reply);
    await expect(reply.getByTestId("send-failed")).toContainText("Gmail refused the message.");
    await expect(reply.getByLabel("Message")).toHaveValue("My edited message, kept.");
    await expect(reply.getByTestId("leave-draft")).toBeVisible();
    await expect(filled(page)).toHaveCount(1);
    await expectNoA11yViolations(page);
    await reply.getByRole("button", { name: "Try sending again" }).click();
    await pressConfirm(reply);
    await expect(reply.getByTestId("reply-sent")).toBeVisible();
    expect(posts).toHaveLength(2);
    expect(posts[1]!.clientKey).not.toBe(posts[0]!.clientKey);
    expect(posts[1]!.body).toBe("My edited message, kept.");
  });

  test("unconfirmed: check Sent in Gmail, and there is no Send to press again", async ({ page, request }) => {
    const { id, posts } = await setup(page, request, { answers: [{ status: 502, body: problem(502, "send_unconfirmed", "Gmail did not answer.") }] });
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await reply.getByTestId("send-reply").click();
    await pressConfirm(reply);
    await expect(reply.getByTestId("send-unconfirmed")).toContainText("Check Sent in Gmail");
    await expect(reply.getByRole("link", { name: /Open Sent in Gmail/ })).toBeVisible();
    await expect(reply.getByTestId("send-reply")).toHaveCount(0);
    await expect(reply.getByTestId("send-confirm-yes")).toHaveCount(0);
    expect(posts).toHaveLength(1);
    await expectNoA11yViolations(page);
  });

  test("over the limit: the wait comes from Retry-After", async ({ page, request }) => {
    const { id } = await setup(page, request, { answers: [{ status: 429, body: problem(429, "send_limit_reached", "Limit."), headers: { "Retry-After": "600" } }] });
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await reply.getByTestId("send-reply").click();
    await pressConfirm(reply);
    await expect(reply.getByTestId("send-limit")).toContainText("Try again in about 10 minutes.");
    await expectNoA11yViolations(page);
  });

  test("another send of this reply is running: said plainly", async ({ page, request }) => {
    const { id } = await setup(page, request, { answers: [{ status: 409, body: problem(409, "send_in_progress", "Running.") }] });
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await reply.getByTestId("send-reply").click();
    await pressConfirm(reply);
    await expect(reply.getByTestId("send-in-progress")).toBeVisible();
    await expectNoA11yViolations(page);
  });

  test("no tailored resume: Send is disabled, the words say what to do, and Tailor is the one action", async ({ page, request }) => {
    const { id, posts } = await setup(page, request, { preview: { canSend: false, blocker: "no_tailored_resume", blockerMessage: "Make the tailored resume first.", attachmentName: null } });
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await expect(reply.getByTestId("send-reply")).toBeDisabled();
    await expect(reply.getByTestId("send-blocked")).toHaveText("Make the tailored resume first.");
    await expect(filled(page)).toHaveCount(1);
    await expect(filled(page)).toHaveText("Tailor my resume");
    expect(posts).toHaveLength(0);
    await expectNoA11yViolations(page);
    await reply.getByTestId("send-tailor").click();
    await expect(jobTab(page, "resume")).toHaveAttribute("aria-selected", "true");
  });

  test("Gmail not connected: it says so with one action, to reconnect in Me > Email", async ({ page, request }) => {
    const { id } = await setup(page, request, { preview: { canSend: false, blocker: "gmail_not_connected", blockerMessage: "Gmail is not connected." } });
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await expect(reply.getByTestId("send-blocked")).toContainText("Gmail is not connected.");
    await expect(reply.getByTestId("send-reconnect")).toHaveAttribute("href", "/me/email");
    await expect(reply.getByTestId("send-reply")).toHaveCount(0);
    await expect(filled(page)).toHaveCount(1);
    await expectNoA11yViolations(page);
  });

  test("a reply already sent shows the record and no Send, after a reload too", async ({ page, request }) => {
    const { id } = await setup(page, request, { replySent: { sentAt: SENT_AT, to: "dana@fabrikam.example", attachmentName: "Avery-Example-Fabrikam.docx" } });
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await expect(reply.getByTestId("reply-sent")).toContainText(/Sent from your Gmail at \d{1,2}:\d{2}/);
    await expect(reply.getByTestId("reply-sent-attachment")).toContainText("Avery-Example-Fabrikam.docx");
    await expect(reply.getByTestId("send-reply")).toHaveCount(0);
    await expectNoA11yViolations(page);
  });

  test("on a phone: targets are 44px, the confirm line is in view, no sideways scroll", async ({ page, request }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const { id } = await setup(page, request);
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    const send = reply.getByTestId("send-reply");
    // (Changed on purpose: 43.5 is the tolerance expectTargets44 uses; a 44px button measures 43.99997 now and then because of sub-pixel layout.)
    expect((await send.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
    await send.click();
    await expect(reply.getByRole("group", { name: "Confirm sending" })).toBeInViewport();
    expect((await reply.getByTestId("send-confirm-yes").boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    await expectNoA11yViolations(page);
  });
});

// Review fixes: the contract after review (preview token, frozen attempts, unresolved sends, earlier sends, sending off, Reply-To warnings).
test.describe("Send a reply: after review", () => {
  test.beforeEach(() => test.slow());
  const SENT = { body: { status: "sent", to: "dana@fabrikam.example", subject: REPLY.subject, attachmentName: PREVIEW.attachmentName, sentAt: SENT_AT, clientKey: "x" } };
  const UNRESOLVED = { sendId: "00000000-0000-7000-8000-0000000000aa", state: "unconfirmed", at: "2026-03-02T15:40:00Z", to: "dana@fabrikam.example" };
  const blockedUnresolved = { canSend: false, blocker: "send_unconfirmed", blockerMessage: "Check Sent in Gmail.", previewToken: null, unresolved: UNRESOLVED };

  test("preview changed: nothing is resent by itself; the new preview is named; a fresh Send and confirm use the new token", async ({ page, request }) => {
    const { id, posts } = await setup(page, request, {
      previews: [{}, { previewToken: "tok-2", attachmentName: "Different-Resume.docx" }],
      answers: [{ status: 409, body: problem(409, "preview_changed", "Changed.") }, SENT],
    });
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await reply.getByTestId("send-reply").click();
    await pressConfirm(reply);
    await expect(reply.getByTestId("send-preview-changed")).toContainText("the attached resume is now Different-Resume.docx");
    await expect(reply.getByTestId("reply-send-attachment")).toContainText("Different-Resume.docx");
    await page.waitForTimeout(800);
    expect(posts, "nothing is sent again by itself").toHaveLength(1);
    expect(posts[0]!.previewToken).toBe("tok-1");
    await expect(reply.getByRole("group", { name: "Confirm sending" })).toHaveCount(0);
    await expect(filled(page)).toHaveCount(1);
    await expectNoA11yViolations(page);
    await reply.getByTestId("send-reply").click();
    await pressConfirm(reply);
    await expect(reply.getByTestId("reply-sent")).toBeVisible();
    expect(posts).toHaveLength(2);
    expect(posts[1]!.previewToken).toBe("tok-2");
    expect(posts[1]!.clientKey).not.toBe(posts[0]!.clientKey);
  });

  test("an attempt with no answer freezes the text: the fields are locked, a retry sends the same text and key, and the sent text is the frozen one", async ({ page, request }) => {
    const { id, posts } = await setup(page, request, { answers: [{ status: 500, body: problem(500, "server_error", "Something went wrong.") }, SENT] });
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await reply.getByLabel("Message").fill("The frozen message.");
    await reply.getByTestId("send-reply").click();
    await pressConfirm(reply);
    await expect(reply.getByTestId("send-no-answer")).toBeVisible();
    await expect(reply.getByLabel("Message")).toBeDisabled();
    await expect(reply.getByLabel("Subject")).toBeDisabled();
    await expect(reply.getByTestId("write-reply")).toBeDisabled();
    await expect(reply.getByTestId("fields-locked")).toBeVisible();
    await expect(filled(page)).toHaveCount(1);
    await expectNoA11yViolations(page);
    await reply.getByTestId("send-reply").click();
    await pressConfirm(reply);
    await expect(reply.getByTestId("reply-sent")).toContainText("The frozen message.");
    expect(posts).toHaveLength(2);
    expect(posts[1]!.clientKey).toBe(posts[0]!.clientKey);
    expect(posts[1]!.body).toBe("The frozen message.");
    expect(posts[1]!.previewToken).toBe(posts[0]!.previewToken);
  });

  test("a request the server refuses with a 4xx ends the attempt: the text is free again and the next press uses a new key", async ({ page, request }) => {
    const { id, posts } = await setup(page, request, { answers: [{ status: 409, body: problem(409, "key_reused", "Reused.") }, SENT] });
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await reply.getByTestId("send-reply").click();
    await pressConfirm(reply);
    await expect(reply.getByTestId("send-key-reused")).toBeVisible();
    await expect(reply.getByLabel("Message")).toBeEnabled();
    await reply.getByLabel("Message").fill("Changed after a refusal.");
    await reply.getByTestId("send-reply").click();
    await pressConfirm(reply);
    await expect(reply.getByTestId("reply-sent")).toContainText("Changed after a refusal.");
    expect(posts[1]!.clientKey).not.toBe(posts[0]!.clientKey);
    expect(posts[1]!.body).toBe("Changed after a refusal.");
  });

  test("a send Gmail did not confirm is shown after a reload: who and when, Check Sent in Gmail, no Send, and 'It was sent' records it", async ({ page, request }) => {
    const sentRecord = { sentAt: "2026-03-02T15:40:00Z", to: "dana@fabrikam.example", attachmentName: PREVIEW.attachmentName, confirmedByPerson: true };
    const { id, posts, resolves } = await setup(page, request, {
      preview: blockedUnresolved,
      resolve: [{ body: { ...PREVIEW, canSend: false, blocker: "already_sent", previewToken: null, replySent: sentRecord } }],
    });
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    const box = reply.getByTestId("send-unresolved");
    await expect(box).toContainText("Check Sent in Gmail.");
    await expect(box).toContainText("dana@fabrikam.example");
    await expect(box.getByRole("link", { name: /Open Sent in Gmail/ })).toBeVisible();
    await expect(reply.getByTestId("send-reply")).toHaveCount(0);
    await expect(filled(page)).toHaveCount(1);
    await expectNoA11yViolations(page);
    await box.getByTestId("resolve-sent").click();
    await expect(reply.getByTestId("reply-sent")).toContainText("You said it was sent to dana@fabrikam.example");
    expect(resolves).toEqual([{ sendId: UNRESOLVED.sendId, outcome: "sent" }]);
    expect(posts).toHaveLength(0);
    await expect(reply.getByTestId("send-reply")).toHaveCount(0);
  });

  test("'It was not sent' lets the person send again; a send still running says to wait", async ({ page, request }) => {
    const { id, resolves } = await setup(page, request, {
      preview: blockedUnresolved,
      resolve: [{ status: 409, body: problem(409, "send_in_progress", "Running.") }, { body: { ...PREVIEW } }],
    });
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await reply.getByTestId("resolve-not-sent").click();
    await expect(reply.getByTestId("resolve-problem")).toContainText("less than 2 minutes");
    await expect(reply.getByTestId("send-unresolved")).toBeVisible();
    await reply.getByTestId("resolve-not-sent").click();
    await expect(reply.getByTestId("send-unresolved")).toHaveCount(0);
    await expect(reply.getByTestId("send-reply")).toBeVisible();
    expect(resolves.map((r) => r.outcome)).toEqual(["not_sent", "not_sent"]);
  });

  test("a running send of this reply: no Send, and Check again reads the preview again", async ({ page, request }) => {
    const { id, state } = await setup(page, request, { previews: [{ canSend: false, blocker: "send_in_progress", blockerMessage: "A send of this reply is running.", previewToken: null }, {}] });
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await expect(reply.getByTestId("send-blocked")).toContainText("running");
    await expect(reply.getByTestId("send-reply")).toHaveCount(0);
    await reply.getByTestId("send-recheck").click();
    await expect(reply.getByTestId("send-reply")).toBeVisible();
    expect(state.previewGets).toBeGreaterThanOrEqual(2);
  });

  test("a rewritten reply can be previewed and sent: the earlier send is a short history, not 'already sent'", async ({ page, request }) => {
    const { id } = await setup(page, request, { preview: { earlierSends: [{ sentAt: "2026-03-01T15:45:00Z", to: "dana@fabrikam.example", attachmentName: "Old.docx", confirmedByPerson: false }] } });
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await expect(reply.getByTestId("send-reply")).toBeVisible();
    await expect(reply.getByTestId("reply-sent")).toHaveCount(0);
    await expect(reply.getByTestId("earlier-sends")).toContainText("dana@fabrikam.example");
    await expectNoA11yViolations(page);
  });

  test("the preview is read again when the Reply tab opens", async ({ page, request }) => {
    const { id, state } = await setup(page, request);
    await page.goto(PATH.job(id, "reply"));
    await expect(panel(page).getByTestId("send-reply")).toBeVisible();
    const before = state.previewGets;
    await jobTab(page, "job").click();
    await jobTab(page, "reply").click();
    await expect.poll(() => state.previewGets).toBeGreaterThan(before);
  });

  test("tailoring again on the same page: back on Reply the preview shows the new resume and token, with no reload", async ({ page, request }) => {
    const change = (n: number) => ({ id: `chg_${n}`, type: "rewrite_bullet", where: "Northwind", before: `Old ${n}`, after: `New ${n}`, reason: "The job asks for it.", decision: "accepted" });
    const made = (status: "applied" | "proposed", resume: { id: string; name: string } | null) => ({
      id: "00000000-0000-7000-8000-00000000f100", status, method: "basic", model: null, createdAt: new Date().toISOString(), changes: [change(1), change(2)], droppedCount: 0, tailoredResume: resume, warnings: [],
    });
    const OLD = { id: TAILORED.id, name: "Resume-A" };
    const NEW = { id: "00000000-0000-7000-8000-00000000f002", name: "Resume-B" };
    const { id, posts } = await setup(page, request);
    let current: "A" | "B" = "A";
    let tailoring = made("applied", OLD);
    await page.route(new RegExp(`/api/v1/positions/${id}/tailoring(\\?.*)?$`), (route) => {
      if (route.request().method() === "GET") return route.fulfill(json({ tailoring, aiEnabled: false }));
      tailoring = made("proposed", null);
      return route.fulfill(json(tailoring));
    });
    await page.route(`**/api/v1/positions/${id}/tailoring/*/apply`, (route) => {
      current = "B";
      tailoring = made("applied", NEW);
      return route.fulfill(json(tailoring));
    });
    await page.route(`**/api/v1/positions/${id}/reply/send-preview`, (route) =>
      route.fulfill(json({ ...PREVIEW, attachmentName: current === "A" ? "Resume-A.docx" : "Resume-B.docx", previewToken: current === "A" ? "tok-A" : "tok-B" })),
    );
    await page.goto(PATH.job(id, "reply"));
    await expect(panel(page).getByTestId("reply-send-attachment")).toContainText("Resume-A.docx");
    await jobTab(page, "resume").click();
    const tailor = page.getByRole("region", { name: "Tailored resume" });
    await tailor.getByRole("button", { name: "Propose again" }).click();
    await tailor.getByRole("button", { name: "Create and preview" }).click();
    await expect(tailor.getByText("Tailored resume created", { exact: false })).toBeVisible();
    await jobTab(page, "reply").click();
    await expect(panel(page).getByTestId("reply-send-attachment")).toContainText("Resume-B.docx");
    await panel(page).getByTestId("send-reply").click();
    await pressConfirm(panel(page));
    await expect(panel(page).getByTestId("reply-sent")).toBeVisible();
    expect(posts[0]!.previewToken).toBe("tok-B");
  });

  test("changing the text closes the confirm line; Send waits while a reply is being written", async ({ page, request }) => {
    const { id, posts } = await setup(page, request);
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await reply.getByTestId("send-reply").click();
    await expect(reply.getByRole("group", { name: "Confirm sending" })).toBeVisible();
    await reply.getByLabel("Message").fill("Edited with the confirm line open.");
    await expect(reply.getByRole("group", { name: "Confirm sending" })).toHaveCount(0);
    expect(posts).toHaveLength(0);
    // Writing the reply again: Send is disabled until it is written (the write answers slowly here).
    await page.route(`**/api/v1/positions/${id}/reply`, async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      await new Promise((r) => setTimeout(r, 1500));
      return route.fulfill(json({ ...REPLY, body: "Rewritten.", createdAt: new Date(Date.now() + 1000).toISOString() }));
    });
    await reply.getByTestId("write-reply").click();
    await expect(reply.getByTestId("send-reply")).toBeDisabled();
    await expect(reply.getByLabel("Message")).toHaveValue("Rewritten.", { timeout: 10_000 });
    await expect(reply.getByTestId("send-reply")).toBeEnabled();
  });

  test("while a send is in flight the reply cannot be written again", async ({ page, request }) => {
    const { id } = await setup(page, request, { delayMs: 1200 });
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await reply.getByTestId("send-reply").click();
    await pressConfirm(reply);
    await expect(reply.getByTestId("write-reply")).toBeDisabled();
    await expect(reply.getByLabel("Subject")).toBeDisabled();
    await expect(reply.getByTestId("reply-sent")).toBeVisible();
  });

  test("a draft left earlier may still be in Gmail: said that way, and not 'a draft is waiting'", async ({ page, request }) => {
    const { id } = await setup(page, request, { email: { hasDraft: false, draftMayRemain: true }, preview: { draftMayRemain: true } });
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await expect(reply.getByTestId("reply-draft-may-remain")).toContainText("An older draft may still be in your Gmail");
    await expect(reply.getByTestId("reply-draft")).toHaveCount(0);
    await expectNoA11yViolations(page);
  });

  for (const [check, text] of [["address", "Replies go to evil@other.example, not to dana@fabrikam.example, who wrote to you. Check it before you send."], ["domain", "Replies go to evil@other.example, a different domain from dana@fabrikam.example, who wrote to you. Check it carefully before you send."]] as const) {
    test(`Reply-To (${check}): the warning is beside the address and again in the confirm line, naming both addresses`, async ({ page, request }) => {
      const { id } = await setup(page, request, { preview: { to: "evil@other.example", replyToCheck: check, warnings: [text] } });
      await page.goto(PATH.job(id, "reply"));
      const reply = panel(page);
      await expect(reply.getByTestId("reply-to-fixed")).toContainText("evil@other.example");
      await expect(reply.getByTestId("send-warning")).toContainText(text);
      await expect(reply.getByTestId("reply-from")).toContainText("dana@fabrikam.example");
      await reply.getByTestId("send-reply").click();
      const line = reply.getByTestId("confirm-reply-to");
      await expect(line).toContainText("evil@other.example");
      await expect(line).toContainText("dana@fabrikam.example");
      if (check === "domain") await expect(line).toContainText("different domain");
      await expectNoA11yViolations(page);
    });
  }

  test("the confirm line names the [gaps] still in the text", async ({ page, request }) => {
    const { id } = await setup(page, request, { reply: { body: "Hello Dana,\n\nMy rate is [your expected rate].\n\nAvery" } });
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await reply.getByTestId("send-reply").click();
    await expect(reply.getByTestId("confirm-gaps")).toContainText("[your expected rate]");
  });

  test("the subject starts from the server's (it keeps the reply in the thread), unless the person has changed it", async ({ page, request }) => {
    const { id } = await setup(page, request, { preview: { subject: "Re: Backend Engineer at Fabrikam [thread]" } });
    await page.goto(PATH.job(id, "reply"));
    await expect(panel(page).getByLabel("Subject")).toHaveValue("Re: Backend Engineer at Fabrikam [thread]");
  });

  for (const [name, size] of [["desktop", { width: 1360, height: 900 }], ["phone", { width: 390, height: 844 }]] as const) {
    test(`sending is off (${name}): no Send, no error look, the page works as before: edit the To, copy, open in Gmail; one filled button`, async ({ page, request }) => {
      await page.setViewportSize(size);
      const { id, posts } = await setup(page, request, { preview: { canSend: false, blocker: "sending_off", blockerMessage: "Sending is not switched on.", previewToken: null } });
      await page.goto(PATH.job(id, "reply"));
      const reply = panel(page);
      await expect(reply.getByLabel("Subject")).toBeVisible();
      await expect(reply.locator("#reply-to")).toBeVisible(); // To is a field again, as before sending existed
      await expect(reply.getByRole("link", { name: /Open in Gmail/ })).toBeVisible();
      await expect(reply.getByRole("button", { name: "Copy reply" })).toBeVisible();
      for (const id of ["send-reply", "send-reconnect", "send-blocked", "send-tailor", "leave-draft", "send-failed"]) await expect(reply.getByTestId(id)).toHaveCount(0);
      await expect(reply.getByRole("alert")).toHaveCount(0);
      await expect(page.getByRole("button", { name: /^Send/ })).toHaveCount(0);
      await expect(filled(page)).toHaveCount(1);
      await expectNoA11yViolations(page);
      expect(posts).toHaveLength(0);
    });
  }

  test("phone: the unresolved send and the Reply-To confirm line fit, are 44px high and in view", async ({ page, request }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const { id } = await setup(page, request, { preview: blockedUnresolved });
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    for (const t of ["resolve-sent", "resolve-not-sent"]) expect((await reply.getByTestId(t).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    await expectNoA11yViolations(page);
  });

  test("real API answers: a send the server cannot place is a definite refusal, not a locked attempt", async ({ page, request }) => {
    // Only the preview is stood in; the POST goes to the real local API, which answers 404 not_found for a job with no email.
    const { id } = await setup(page, request, { answers: [] });
    await page.unroute(`**/api/v1/positions/${id}/reply/send`);
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await reply.getByTestId("send-reply").click();
    await pressConfirm(reply);
    await expect(reply.getByRole("alert").filter({ hasText: "The reply was not sent." })).toBeVisible();
    await expect(reply.getByLabel("Message")).toBeEnabled(); // the attempt ended: a 4xx is a refusal
    await expect(reply.getByTestId("send-no-answer")).toHaveCount(0);
    await expectNoA11yViolations(page);
    // The real send and resolve routes answer in the shapes the page reads.
    const bad = await request.post(`/api/v1/positions/${id}/reply/send`, { headers, data: { subject: "s", body: "b", clientKey: "abcdefgh1234" } });
    expect([404, 422]).toContain(bad.status());
    expect(((await bad.json()) as { code?: string }).code).toMatch(/^(not_found|validation_failed)$/);
    const res = await request.post(`/api/v1/positions/${id}/reply/send-resolve`, { headers, data: { sendId: "00000000-0000-7000-8000-000000000001", outcome: "sent" } });
    expect(res.status()).toBe(404);
    expect(((await res.json()) as { code?: string }).code).toBe("not_found");
  });
});

// Final round: Check again never sends; a failed read keeps the screen; a repeat after a lost answer is still unknown; a hold has no buttons.
test.describe("Send a reply: last review", () => {
  test.beforeEach(() => test.slow());
  const CLEAN = {};
  const RUNNING = { canSend: false, blocker: "send_in_progress", blockerMessage: "A send of this reply is running.", previewToken: null };
  const NO_ANSWER = { status: 500, body: problem(500, "server_error", "Something went wrong.") };
  const SENT = { body: { status: "sent", to: "dana@fabrikam.example", subject: REPLY.subject, attachmentName: PREVIEW.attachmentName, sentAt: SENT_AT, clientKey: "x" } };
  const confirmSend = async (page: Page) => {
    const reply = panel(page);
    await reply.getByTestId("send-reply").click();
    await pressConfirm(reply);
  };

  test("CR2 N2: after 'a send is running', Check again only reads the preview; it never posts, and the try ends when the preview is clean", async ({ page, request }) => {
    let view: object = CLEAN;
    const { id, posts, state } = await setup(page, request, { answers: [{ status: 409, body: problem(409, "send_in_progress", "Running.") }], live: () => view, onPost: () => (view = RUNNING) });
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await confirmSend(page);
    await expect(reply.getByTestId("send-in-progress")).toBeVisible();
    await expect(reply.getByLabel("Message")).toBeDisabled();
    await expectNoA11yViolations(page);
    const reads = state.previewGets;
    view = CLEAN; // the running send ended without a record
    await reply.getByTestId("send-recheck").click();
    await expect(reply.getByTestId("send-cleared")).toHaveText("No send is recorded for that try. You can send again.");
    await expect(reply.getByLabel("Message")).toBeEnabled();
    expect(state.previewGets).toBeGreaterThan(reads);
    expect(posts, "Check again is a read, not a send").toHaveLength(1);
    await expect(filled(page)).toHaveCount(1);
    await expectNoA11yViolations(page);
  });

  test("CR2 N2: a send that answered 'sending' is checked by reading the preview, which shows it sent; nothing is posted", async ({ page, request }) => {
    let view: object = CLEAN;
    const sentRecord = { sentAt: SENT_AT, to: "dana@fabrikam.example", attachmentName: PREVIEW.attachmentName, confirmedByPerson: false };
    const { id, posts } = await setup(page, request, { answers: [{ body: { status: "sending", to: "dana@fabrikam.example", subject: REPLY.subject, attachmentName: PREVIEW.attachmentName, sentAt: null, clientKey: "x" } }], live: () => view });
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await confirmSend(page);
    await expect(reply.getByTestId("send-waiting")).toBeVisible();
    view = { canSend: false, blocker: "already_sent", previewToken: null, replySent: sentRecord };
    await reply.getByTestId("send-waiting").getByRole("button", { name: "Check again" }).click();
    await expect(reply.getByTestId("reply-sent")).toContainText("dana@fabrikam.example");
    expect(posts).toHaveLength(1);
  });

  test("CR2 N2: only one Check again runs at a time", async ({ page, request }) => {
    let view: object = CLEAN;
    const { id, state } = await setup(page, request, { answers: [{ status: 409, body: problem(409, "send_in_progress", "Running.") }], live: () => view, onPost: () => (view = RUNNING) });
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await confirmSend(page);
    await expect(reply.getByTestId("send-recheck")).toBeEnabled();
    await page.route(`**/api/v1/positions/${id}/reply/send-preview`, async (route) => {
      await new Promise((r) => setTimeout(r, 1200));
      return route.fallback();
    });
    const reads = state.previewGets;
    await reply.getByTestId("send-recheck").click();
    await expect(reply.getByTestId("send-recheck")).toBeDisabled();
    await reply.getByTestId("send-recheck").click({ force: true, trial: false }).catch(() => undefined);
    await expect(reply.getByTestId("send-recheck")).toBeEnabled({ timeout: 10_000 });
    expect(state.previewGets - reads).toBe(1);
  });

  test("CR2 N3: a failed read keeps the last preview and the send area, says it could not check, and Try again reads it again", async ({ page, request }) => {
    let view: object | { fail: number } = CLEAN;
    const { id, posts } = await setup(page, request, { answers: [NO_ANSWER], live: () => view });
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await confirmSend(page);
    await expect(reply.getByTestId("send-no-answer")).toBeVisible();
    view = { fail: 500 };
    await reply.getByTestId("send-recheck").click();
    await expect(reply.getByTestId("preview-problem")).toContainText("Could not check. Try again");
    await expect(reply.getByTestId("reply-send")).toBeVisible();
    await expect(reply.getByTestId("reply-to-fixed")).toContainText("dana@fabrikam.example");
    await expect(reply.getByLabel("Message")).toBeDisabled();
    await expect(reply.getByTestId("send-no-answer")).toBeVisible();
    await expectNoA11yViolations(page);
    view = CLEAN;
    await reply.getByTestId("preview-retry").click();
    await expect(reply.getByTestId("preview-problem")).toHaveCount(0);
    await expect(reply.getByTestId("send-cleared")).toBeVisible();
    await expect(reply.getByLabel("Message")).toBeEnabled();
    expect(posts).toHaveLength(1);
  });

  for (const [name, answer] of [["404", { status: 404, body: problem(404, "not_found", "Not found.") }], ["429", { status: 429, body: problem(429, "send_limit_reached", "Limit."), headers: { "Retry-After": "600" } }]] as const) {
    test(`n1: a repeat after a lost answer that gets a ${name} keeps the attempt open and says the first try is still unknown`, async ({ page, request }) => {
      const { id, posts } = await setup(page, request, { answers: [NO_ANSWER, answer] });
      await page.goto(PATH.job(id, "reply"));
      const reply = panel(page);
      await confirmSend(page);
      await expect(reply.getByTestId("send-no-answer")).toBeVisible();
      await confirmSend(page);
      await expect(reply.getByTestId("send-still-unknown")).toContainText("still not known");
      await expect(reply.getByLabel("Message")).toBeDisabled();
      expect(posts).toHaveLength(2);
      expect(posts[1]!.clientKey).toBe(posts[0]!.clientKey);
      await expectNoA11yViolations(page);
    });
  }

  test("n2: a hold after deleting email data says when sending is possible again, with no answer buttons and no Send", async ({ page, request }) => {
    const hold = { canSend: false, blocker: "send_held", blockerMessage: "Held.", previewToken: null, unresolved: null, hold: { state: "cleared_by_deletion", until: "2026-03-03T15:45:00Z" } };
    const { id } = await setup(page, request, { preview: hold });
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await expect(reply.getByTestId("send-held")).toContainText("You can send again after");
    await expect(reply.getByTestId("send-held")).toContainText(/Mar 3/);
    for (const t of ["resolve-sent", "resolve-not-sent", "send-reply", "send-unresolved"]) await expect(reply.getByTestId(t)).toHaveCount(0);
    await expect(filled(page)).toHaveCount(1);
    await expectNoA11yViolations(page);
  });

  test("n2: a 409 send_held on the press is read as the hold", async ({ page, request }) => {
    let view: object = CLEAN;
    const hold = { canSend: false, blocker: "send_held", blockerMessage: "Held.", previewToken: null, hold: { state: "cleared_by_deletion", until: "2026-03-03T15:45:00Z" } };
    const { id } = await setup(page, request, { answers: [{ status: 409, body: problem(409, "send_held", "Held.") }], live: () => view, onPost: () => (view = hold) });
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await confirmSend(page);
    await expect(reply.getByTestId("send-held")).toContainText("You can send again after");
    await expect(reply.getByTestId("resolve-sent")).toHaveCount(0);
    await expect(reply.getByLabel("Message")).toBeEnabled();
  });

  test("n4: Send then Cancel while an attempt is open keeps the lock and the notice", async ({ page, request }) => {
    const { id } = await setup(page, request, { answers: [NO_ANSWER, SENT] });
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await confirmSend(page);
    await expect(reply.getByTestId("send-no-answer")).toBeVisible();
    await reply.getByTestId("send-reply").click();
    await reply.getByTestId("send-cancel").click();
    await expect(reply.getByLabel("Message")).toBeDisabled();
    await expect(reply.getByLabel("Subject")).toBeDisabled();
    await expect(reply.getByTestId("send-no-answer")).toBeVisible();
  });

  test("CR2 N1, page side: after the job is deleted and the email prepared again, both answers go to the new job and work", async ({ page, request }) => {
    const unresolved = { sendId: "00000000-0000-7000-8000-0000000000aa", state: "unconfirmed", at: "2026-03-02T15:40:00Z", to: "dana@fabrikam.example" };
    const blocked = { canSend: false, blocker: "send_unconfirmed", blockerMessage: "Check Sent in Gmail.", previewToken: null, unresolved };
    for (const outcome of ["sent", "not_sent"] as const) {
      const first = await setup(page, request, { preview: blocked });
      await request.delete(`/api/v1/positions/${first.id}`, { headers }); // the job is deleted; the same email is prepared again as a new job
      const again = await setup(page, request, { preview: blocked, resolve: [{ body: outcome === "sent" ? { ...PREVIEW, canSend: false, blocker: "already_sent", previewToken: null, replySent: { sentAt: "2026-03-02T15:40:00Z", to: "dana@fabrikam.example", attachmentName: "x.docx", confirmedByPerson: true } } : { ...PREVIEW } }] });
      await page.goto(PATH.job(again.id, "reply"));
      const reply = panel(page);
      await reply.getByTestId(outcome === "sent" ? "resolve-sent" : "resolve-not-sent").click();
      if (outcome === "sent") await expect(reply.getByTestId("reply-sent")).toContainText("You said it was sent");
      else await expect(reply.getByTestId("send-reply")).toBeVisible();
      expect(again.resolves).toEqual([{ sendId: unresolved.sendId, outcome }]);
      await page.unrouteAll({ behavior: "ignoreErrors" });
    }
  });
});

// Last review fixes (A2, B1 to B4, B6).
test.describe("Send a reply: last review fixes", () => {
  test.beforeEach(() => test.slow());
  const CLEAN = {};
  const NO_ANSWER = { status: 500, body: problem(500, "server_error", "Something went wrong.") };
  const SENDING = { body: { status: "sending", to: "dana@fabrikam.example", subject: REPLY.subject, attachmentName: PREVIEW.attachmentName, sentAt: null, clientKey: "x" } };
  const confirmSend = async (page: Page) => {
    const reply = panel(page);
    await reply.getByTestId("send-reply").click();
    await pressConfirm(reply);
  };
  const said = (page: Page) => page.locator('.sr-only[role="status"][aria-live="polite"]');

  const announcements: [string, Answer, string | RegExp][] = [
    ["Gmail refused", { status: 502, body: problem(502, "send_failed", "Gmail refused the message.") }, "The reply was not sent."],
    ["no answer", { status: 500, body: problem(500, "server_error", "Something went wrong.") }, "No answer came. It is not known whether the reply was sent."],
    ["over the limit", { status: 429, body: problem(429, "send_limit_reached", "Limit."), headers: { "Retry-After": "600" } }, "You have reached the limit on sending. The reply was not sent."],
    ["a send is running", { status: 409, body: problem(409, "send_in_progress", "Running.") }, "This reply is already being sent. Wait a moment, then check again."],
    ["sending is off", { status: 503, body: problem(503, "sending_off", "Off.") }, "Sending is not switched on here. Nothing was sent."],
    ["refused with a 404", { status: 404, body: problem(404, "not_found", "Not found.") }, "The reply was not sent."],
  ];
  for (const [name, answer, text] of announcements) {
    test(`A2: the announcement for "${name}" says only what is known`, async ({ page, request }) => {
      const { id } = await setup(page, request, { answers: [answer] });
      await page.goto(PATH.job(id, "reply"));
      await confirmSend(page);
      await expect(said(page)).toHaveText(text);
    });
  }

  test("B1: holding or repeating Enter on the first Send does not press the confirm Send, and a deliberate press does", async ({ page, request }) => {
    const { id, posts } = await setup(page, request, { delayMs: 300 });
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await reply.getByTestId("send-reply").focus();
    for (let i = 0; i < 8; i++) await page.keyboard.down("Enter"); // the same key held: the browser repeats it
    await page.keyboard.up("Enter");
    await page.waitForTimeout(500);
    await expect(reply.getByRole("group", { name: "Confirm sending" })).toBeVisible();
    expect(posts).toHaveLength(0);
    // Not on the confirm button, but beside it: a screen reader reads the question, and one Tab reaches the button.
    await expect(reply.getByTestId("send-confirm-yes")).not.toBeFocused();
    await expect(reply.getByTestId("send-confirm-question")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(reply.getByTestId("send-confirm-yes")).toBeFocused();
    await page.waitForTimeout(600); // the confirm line ignores a press in its first 500 ms
    await page.keyboard.press("Enter");
    await expect(reply.getByTestId("reply-sent")).toBeVisible();
    expect(posts).toHaveLength(1);
  });

  test("B2: sending switched off while a try is open: the text is not locked for good, and it still says that first try is not known", async ({ page, request }) => {
    let view: object = CLEAN;
    const off = { canSend: false, blocker: "sending_off", blockerMessage: "Off.", previewToken: null };
    const { id } = await setup(page, request, { answers: [NO_ANSWER], live: () => view });
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await confirmSend(page);
    await expect(reply.getByTestId("send-no-answer")).toBeVisible();
    await expect(reply.getByLabel("Message")).toBeDisabled();
    view = off;
    await reply.getByTestId("send-recheck").click();
    await expect(reply.getByLabel("Message")).toBeEnabled();
    await expect(reply.getByLabel("Subject")).toBeEnabled();
    await expect(reply.getByTestId("send-off-unknown")).toContainText("not known whether");
    await expect(reply.getByRole("link", { name: /Open Sent in Gmail/ })).toBeVisible();
    await expect(reply.getByTestId("send-reply")).toHaveCount(0);
  });

  test("B3: another tab said 'not sent': this tab's answer finds nothing to settle, reads again, and gets Send, no notice, unlocked text", async ({ page, request }) => {
    const unresolved = { sendId: "00000000-0000-7000-8000-0000000000aa", state: "unconfirmed", at: "2026-03-02T15:40:00Z", to: "dana@fabrikam.example" };
    const blocked = { canSend: false, blocker: "send_unconfirmed", blockerMessage: "Check Sent in Gmail.", previewToken: null, unresolved };
    let view: object = CLEAN;
    const { id } = await setup(page, request, {
      answers: [{ status: 502, body: problem(502, "send_unconfirmed", "Gmail did not answer.") }],
      live: () => view,
      onPost: () => (view = blocked),
      resolve: [{ status: 404, body: problem(404, "nothing_to_resolve", "Nothing to settle.") }],
    });
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await confirmSend(page);
    await expect(reply.getByTestId("send-unresolved")).toBeVisible();
    view = CLEAN; // the other tab settled it
    await reply.getByTestId("resolve-not-sent").click();
    await expect(reply.getByTestId("send-reply")).toBeVisible();
    await expect(reply.getByTestId("send-unconfirmed")).toHaveCount(0);
    await expect(reply.getByTestId("send-unresolved")).toHaveCount(0);
    await expect(reply.getByLabel("Message")).toBeEnabled();
  });

  test("B4: while 'Still sending' shows there is no Send, and Check again stays", async ({ page, request }) => {
    const { id, posts } = await setup(page, request, { answers: [SENDING] });
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await confirmSend(page);
    await expect(reply.getByTestId("send-waiting")).toContainText("Still sending");
    await expect(reply.getByTestId("send-reply")).toHaveCount(0);
    await expect(reply.getByTestId("send-recheck")).toBeVisible();
    expect(posts).toHaveLength(1);
  });

  test("B4: Send then Cancel after 'already being sent' keeps the notice and Check again", async ({ page, request }) => {
    const { id } = await setup(page, request, { answers: [{ status: 409, body: problem(409, "send_in_progress", "Running.") }] });
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await confirmSend(page);
    await expect(reply.getByTestId("send-in-progress")).toBeVisible();
    if ((await reply.getByTestId("send-reply").count()) > 0) {
      await reply.getByTestId("send-reply").click();
      await reply.getByTestId("send-cancel").click();
    }
    await expect(reply.getByTestId("send-in-progress")).toBeVisible();
    await expect(reply.getByTestId("send-recheck")).toBeVisible();
  });

  test("B6: the first read of the preview fails: it says it could not check, and Try again reads it", async ({ page, request }) => {
    const { id } = await setup(page, request, { previews: [{ fail: 500 }, {}] });
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await expect(reply.getByTestId("preview-problem")).toContainText("Could not check. Try again");
    await expectNoA11yViolations(page);
    await reply.getByTestId("preview-retry").click();
    await expect(reply.getByTestId("send-reply")).toBeVisible();
    await expect(reply.getByTestId("preview-problem")).toHaveCount(0);
  });
});

// Last UX round (A2, B4 to B6): the reply tab's action is in the first screen, and a sent reply says so and nothing else.
test.describe("Send a reply: last UX round", () => {
  test.beforeEach(() => test.slow());
  const GAPPY = { body: "Hello Dana,\n\nMy expected rate is [your expected rate].\n\nBest regards,\nAvery" };
  const SENT = { body: { status: "sent", to: "dana@fabrikam.example", subject: REPLY.subject, attachmentName: PREVIEW.attachmentName, sentAt: SENT_AT, clientKey: "x" } };
  const OFF = { canSend: false, blocker: "sending_off", blockerMessage: "Off.", previewToken: null };
  const confirmSend = async (page: Page) => {
    await panel(page).getByTestId("send-reply").click();
    await pressConfirm(panel(page));
  };

  for (const [name, size] of [["phone", PHONE], ["desktop", DESKTOP]] as const) {
    test(`A2 (${name}): Send, the address it goes to, the resume to download and the one filled button are in the first screen`, async ({ page, request }) => {
      await page.setViewportSize(size);
      const { id } = await setup(page, request);
      await page.goto(PATH.job(id, "reply"));
      const reply = panel(page);
      await expect(reply.getByTestId("send-reply")).toBeVisible();
      await expectFoldAndWords(page, "Reply tab, sending on", reply.getByTestId("send-reply"));
      expect(await inFirstScreen(page, reply.getByTestId("reply-download")), "Download resume in the first screen").toBe(true);
      // Send does not come before the person can see who it goes to.
      const to = await reply.getByTestId("reply-to-fixed").boundingBox();
      const send = await reply.getByTestId("send-reply").boundingBox();
      expect(to!.y, "the address is above Send").toBeLessThan(send!.y);
      await expect(filled(page)).toHaveCount(1);
    });
    test(`A2 (${name}): with sending off, Copy reply is in the first screen`, async ({ page, request }) => {
      await page.setViewportSize(size);
      const { id } = await setup(page, request, { preview: OFF });
      await page.goto(PATH.job(id, "reply"));
      const reply = panel(page);
      await expect(reply.getByRole("button", { name: "Copy reply" })).toBeVisible();
      await expectFoldAndWords(page, "Reply tab, sending off", reply.getByRole("button", { name: "Copy reply" }));
    });
  }

  test("B4: after a send the page says it was sent from Gmail and no longer talks about sending, in 120 words on a phone", async ({ page, request }) => {
    await page.setViewportSize(PHONE);
    const { id } = await setup(page, request, { reply: GAPPY, answers: [SENT] });
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await expect(reply.getByTestId("before-you-send")).toBeVisible(); // before the send it is there
    await expect(reply).toContainText("change anything before sending");
    await confirmSend(page);
    await expect(reply.getByTestId("reply-sent")).toBeVisible();
    await expect(reply.getByTestId("before-you-send")).toHaveCount(0);
    await expect(reply).not.toContainText("before sending");
    await expect(reply.getByTestId("reply-sent")).toContainText("Sent from your Gmail");
    await expect(page.getByTestId("next-card")).not.toContainText("You said you applied");
    await expect(page.getByTestId("next-card")).toContainText("Reply sent from your Gmail");
    await expectFoldAndWords(page, "Reply sent", filled(page).or(reply.getByTestId("reply-sent")));
  });

  test("Send confirm (phone): its Send and Cancel are in the first screen, and nothing that can be pressed appears under the finger that pressed Send", async ({ page, request }) => {
    // The same stand-ins the UX journey uses, so the page is the one the gate measures.
    await page.setViewportSize(PHONE);
    const made = await request.post("/api/v1/positions", { headers, data: { title: unique("Platform Engineer"), clientName: "Fabrikam Robotics", description: "Hi Avery, we have a Platform Engineer role. C#, Docker, SQL Server.", source: "Email" } });
    expect(made.status()).toBe(201);
    const id = ((await made.json()) as { id: string }).id;
    created.push(id);
    await standInEmailJobPage(page, id);
    await standInSend(page, id, true);
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await settled(page);
    const send = reply.getByTestId("send-reply");
    await expect(send).toBeVisible();
    const at = (await send.boundingBox())!;
    const finger = { x: at.x + at.width / 2, y: at.y + at.height / 2 };
    const scrolledBefore = await page.evaluate(() => window.scrollY);
    await send.click();
    await expect(reply.getByRole("group", { name: "Confirm sending" })).toBeVisible();
    await page.waitForTimeout(300);
    expect(await inFirstScreen(page, reply.getByTestId("send-confirm-yes")), "confirm Send in the first screen").toBe(true);
    expect(await inFirstScreen(page, reply.getByTestId("send-cancel")), "Cancel in the first screen").toBe(true);
    const pressable = await page.evaluate(({ x, y }) => document.elementsFromPoint(x, y).some((e) => e.closest("button, a, [role=button]")?.getAttribute("data-testid") === "send-confirm-yes"), finger);
    expect(pressable, "the confirm Send is not under the finger that pressed Send").toBe(false);
    expect(await page.evaluate(() => window.scrollY), "the page was not moved by opening the confirm").toBe(scrolledBefore);
  });

  test("B6: Escape closes the confirm line and puts the focus back on Send; after a send the focus is on the sent message", async ({ page, request }) => {
    const { id, posts } = await setup(page, request, { answers: [SENT] });
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await reply.getByTestId("send-reply").click();
    await expect(reply.getByRole("group", { name: "Confirm sending" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(reply.getByRole("group", { name: "Confirm sending" })).toHaveCount(0);
    await expect(reply.getByTestId("send-reply")).toBeFocused();
    expect(posts).toHaveLength(0);
    // The confirm still ignores a held key: Enter held on Send opens it and does not press the confirm Send.
    for (let i = 0; i < 6; i++) await page.keyboard.down("Enter");
    await page.keyboard.up("Enter");
    await page.waitForTimeout(300);
    await expect(reply.getByRole("group", { name: "Confirm sending" })).toBeVisible();
    expect(posts).toHaveLength(0);
    await page.keyboard.press("Tab");
    await page.waitForTimeout(600);
    await page.keyboard.press("Enter");
    await expect(reply.getByTestId("reply-sent")).toBeFocused();
    expect(posts).toHaveLength(1);
  });

  const unresolvedPreview = { canSend: false, blocker: "send_unconfirmed", blockerMessage: "Check Sent in Gmail.", previewToken: null, unresolved: { sendId: "00000000-0000-7000-8000-0000000000aa", state: "unconfirmed", at: "2026-03-02T15:40:00Z", to: "dana@fabrikam.example" } };
  const heldPreview = { canSend: false, blocker: "send_held", blockerMessage: "Held.", previewToken: null, unresolved: null, hold: { state: "cleared_by_deletion", until: "2026-03-03T15:45:00Z" } };

  for (const [name, preview] of [["unresolved", unresolvedPreview], ["held", heldPreview]] as const) {
    test(`follow-up 2 (${name}): the next-step card does not invite a second email`, async ({ page, request }) => {
      const { id } = await setup(page, request, { preview, email: { ...EMAIL, hasDraft: true } });
      await page.route(`**/api/v1/positions/${id}/tailoring`, (route) =>
        route.request().method() === "GET"
          ? route.fulfill({ json: { tailoring: { id: "00000000-0000-7000-8000-000000000060", status: "applied", method: "basic", model: null, createdAt: new Date().toISOString(), changes: [], droppedCount: 0, tailoredResume: { id: TAILORED.id, name: TAILORED.name }, warnings: [] }, aiEnabled: false } })
          : route.fallback(),
      );
      await page.goto(PATH.job(id, "reply"));
      const card = page.getByTestId("next-card");
      await expect(card).toContainText("We do not know if your reply was sent. Check Sent in Gmail.");
      await expect(card.getByRole("link", { name: /Open the draft in Gmail/ })).toHaveCount(0);
      await expect(card).not.toContainText("Send it from the Reply tab");
    });
  }

  test("follow-up 3: a double tap never sends, on a first Send and after a failed send; a later press sends once", async ({ page, request }) => {
    await page.setViewportSize(PHONE);
    const ok = { body: { status: "sent", to: "dana@fabrikam.example", subject: REPLY.subject, attachmentName: PREVIEW.attachmentName, sentAt: SENT_AT, clientKey: "x" } };
    const { id, posts } = await setup(page, request, { reply: GAPPY, answers: [{ status: 502, body: problem(502, "send_failed", "Gmail refused the message.") }, ok] });
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    const tapTwice = async (target: import("@playwright/test").Locator) => {
      const b = (await target.boundingBox())!;
      const x = b.x + b.width / 2;
      const y = b.y + b.height / 2;
      await page.mouse.click(x, y);
      await page.mouse.click(x, y);
    };
    // First Send: two taps at the same place. The second must not confirm anything.
    await tapTwice(reply.getByTestId("send-reply"));
    await page.waitForTimeout(250);
    expect(posts, "no POST after a double tap on the first Send").toHaveLength(0);
    await expect(reply.getByRole("group", { name: "Confirm sending" })).toBeVisible();
    await page.waitForTimeout(600);
    await pressConfirm(reply); // a deliberate press, later: sends (this one fails)
    await expect(reply.getByTestId("send-failed")).toBeVisible();
    expect(posts).toHaveLength(1);
    // After the failure: Try sending again, tapped twice at the same coordinates.
    await tapTwice(reply.getByRole("button", { name: "Try sending again" }));
    await page.waitForTimeout(250);
    expect(posts, "no second POST after a double tap on Try sending again").toHaveLength(1);
    await page.waitForTimeout(600);
    await pressConfirm(reply);
    await expect(reply.getByTestId("reply-sent")).toBeVisible();
    expect(posts, "the later press sent exactly once").toHaveLength(2);
  });

  test("follow-up 3: a key pressed at once after Send does not confirm", async ({ page, request }) => {
    const { id, posts } = await setup(page, request, { reply: GAPPY, answers: [SENT] });
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await reply.getByTestId("send-reply").click();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(250);
    expect(posts).toHaveLength(0);
  });

  test("follow-up: Cancel returns the focus to Send, as Escape does", async ({ page, request }) => {
    const { id } = await setup(page, request, { reply: GAPPY });
    await page.goto(PATH.job(id, "reply"));
    const reply = panel(page);
    await reply.getByTestId("send-reply").click();
    await page.waitForTimeout(600);
    await reply.getByTestId("send-cancel").click();
    await expect(reply.getByTestId("send-reply")).toBeFocused();
  });

  for (const [name, size] of [["phone", PHONE], ["desktop", DESKTOP]] as const) {
    test(`follow-up (${name}): after a send the focused Sent message is on screen`, async ({ page, request }) => {
      await page.setViewportSize(size);
      const { id } = await setup(page, request, { reply: GAPPY, answers: [SENT] });
      await page.goto(PATH.job(id, "reply"));
      const reply = panel(page);
      await reply.getByTestId("send-reply").click();
      await page.waitForTimeout(600);
      await pressConfirm(reply);
      await expect(reply.getByTestId("reply-sent")).toBeFocused();
      await expect(reply.getByTestId("reply-sent")).toBeInViewport({ ratio: 0.6 });
    });
  }

  test("follow-up: a live note in the next-step card stays visible on the Reply tab on a phone; only the card's sentence waits", async ({ page, request }) => {
    await page.setViewportSize(PHONE);
    const { id } = await setup(page, request);
    await page.goto(PATH.job(id, "reply"));
    const card = page.getByTestId("next-card");
    await expect(card).toBeVisible();
    await expect(card.locator(".why-sentence")).toBeHidden();
    // A note as the card draws it (a running, failed or busy note): a status line with the class the sentence used to share.
    await card.evaluate((el) => {
      const p = document.createElement("p");
      p.className = "why";
      p.setAttribute("role", "status");
      p.textContent = "The reply was not prepared. Try again.";
      el.appendChild(p);
    });
    await expect(card.getByRole("status")).toBeVisible();
    // The position is read once, without waiting: the reply (and its Send) must have arrived first.
    await expect(panel(page).getByTestId("send-reply")).toBeVisible();
    await settled(page);
    expect(await inFirstScreen(page, panel(page).getByTestId("send-reply")), "Send is still in the first screen with a note showing").toBe(true);
  });
});
