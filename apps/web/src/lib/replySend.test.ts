import { describe, expect, it } from "vitest";
import { ApiError } from "./api";
import { attemptEnds, attemptEndsAfter, attemptFor, changedWhat, classifySendError, gapsLine, newClientKey, outcomeAnnouncement, previewIsClean, replyToLine, sendMode, sentLine, waitText, type ReplySendPreview } from "./replySend";

const preview = (over: Partial<ReplySendPreview> = {}): ReplySendPreview => ({ to: "dana@fabrikam.example", subject: "s", body: "b", attachmentName: "r.docx", warnings: [], canSend: true, blocker: null, blockerMessage: null, previewToken: "tok1", unresolved: null, replySent: null, ...over });
const err = (status: number, code: string, retryAfter?: number) => Object.assign(new ApiError(status, code, `${code} message`), { retryAfter });

describe("send a reply: state logic", () => {
  it("makes keys the contract accepts, and a new one each time", () => {
    const a = newClientKey();
    expect(a).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    expect(newClientKey()).not.toBe(a);
  });

  it("maps each error to the state the page shows", () => {
    expect(classifySendError(err(502, "send_failed"), "x")).toEqual({ kind: "failed", message: "send_failed message" });
    expect(classifySendError(err(502, "send_unconfirmed"), "x").kind).toBe("unconfirmed");
    expect(classifySendError(err(409, "send_unconfirmed"), "x").kind).toBe("unconfirmed");
    expect(classifySendError(err(429, "send_limit_reached", 600), "x")).toEqual({ kind: "limit", wait: "about 10 minutes" });
    expect(classifySendError(err(409, "send_in_progress"), "x").kind).toBe("in_progress");
    expect(classifySendError(err(409, "already_sent"), "x").kind).toBe("already_sent");
    expect(classifySendError(err(409, "gmail_reconnect"), "x")).toEqual({ kind: "blocked", blocker: "gmail_not_connected" });
    expect(classifySendError(err(409, "gmail_compose_not_granted"), "x")).toEqual({ kind: "blocked", blocker: "gmail_compose_not_granted" });
    expect(classifySendError(err(409, "no_tailored_resume"), "x")).toEqual({ kind: "blocked", blocker: "no_tailored_resume" });
    expect(classifySendError(new Error("offline"), "Could not reach the server.")).toEqual({ kind: "other", message: "Could not reach the server." });
    expect(classifySendError(err(404, "not_found"), "x")).toMatchObject({ kind: "other", definite: true });
    expect(classifySendError(err(500, "server_error"), "x")).toMatchObject({ kind: "other", definite: false });
  });

  it("freezes an attempt: a retry sends the same text, token and key; a new press after it ended starts a new one", () => {
    const first = attemptFor(null, { subject: "s", body: "b", token: "t1" }, () => "key-one-aaaa");
    expect(first).toEqual({ key: "key-one-aaaa", subject: "s", body: "b", token: "t1" });
    expect(attemptFor(first, { subject: "EDITED", body: "EDITED", token: "t2" }, () => "key-two-bbbb")).toBe(first);
    expect(attemptFor(null, { subject: "EDITED", body: "b", token: "t2" }, () => "key-two-bbbb").key).toBe("key-two-bbbb");
  });

  it("an attempt is over after a refusal, a block or a limit, and stays open when the answer is unknown", () => {
    expect(attemptEnds("sent")).toBe(true);
    for (const o of [{ kind: "failed", message: "m" }, { kind: "limit", wait: "x" }, { kind: "preview_changed" }, { kind: "key_reused" }, { kind: "sending_off" }, { kind: "fix", message: "m" }, { kind: "already_sent" }, { kind: "blocked", blocker: "no_recipient" }] as const) expect(attemptEnds(o), o.kind).toBe(true);
    for (const o of [{ kind: "unconfirmed" }, { kind: "in_progress" }, { kind: "other", message: "m" }] as const) expect(attemptEnds(o), o.kind).toBe(false);
    expect(attemptEnds({ kind: "other", message: "m", definite: true })).toBe(true); // a 4xx: the server refused it
  });

  it("maps the new refusals", () => {
    expect(classifySendError(err(409, "preview_changed"), "x").kind).toBe("preview_changed");
    expect(classifySendError(err(409, "key_reused"), "x").kind).toBe("key_reused");
    expect(classifySendError(err(409, "sending_off"), "x").kind).toBe("sending_off");
  });

  it("a preview with nothing pending is clean; unresolved, running or sent is not", () => {
    expect(previewIsClean(preview())).toBe(true);
    expect(previewIsClean(preview({ unresolved: { sendId: "s", state: "unconfirmed", at: "2026-03-02T15:45:00Z", to: null } }))).toBe(false);
    expect(previewIsClean(preview({ blocker: "send_in_progress", canSend: false }))).toBe(false);
    expect(previewIsClean(preview({ replySent: { sentAt: "2026-03-02T15:45:00Z", to: "a@b.example", attachmentName: "r.docx" } }))).toBe(false);
  });

  it("names the difference after a changed preview", () => {
    const before = preview();
    expect(changedWhat(before, preview({ attachmentName: "Other.docx" }))).toEqual(["the attached resume is now Other.docx"]);
    expect(changedWhat(before, preview({ to: "evil@x.example" }))).toEqual(["the address is now evil@x.example"]);
    expect(changedWhat(before, preview({ previewToken: "tok2" }))).toEqual([]);
    expect(changedWhat(null, before)).toEqual([]);
  });

  it("the confirm line names both addresses when Reply-To is not the sender, and the gaps", () => {
    expect(replyToLine(preview())).toBeNull();
    expect(replyToLine(preview({ to: "evil@other.example", from: "dana@fabrikam.example", replyToCheck: "domain" }))).toContain("different domain from dana@fabrikam.example");
    expect(replyToLine(preview({ to: "d2@fabrikam.example", from: "dana@fabrikam.example", replyToCheck: "address" }))).toBe("This address, d2@fabrikam.example, is not dana@fabrikam.example, who wrote to you. Check it.");
    expect(gapsLine([])).toBeNull();
    expect(gapsLine(["your rate", "start date"])).toBe("Still to fill in: [your rate], [start date]. It will be sent as it is.");
  });

  it("offers Send only when the server says so and there is an address", () => {
    expect(sendMode(null, null)).toBe("none");
    expect(sendMode(preview(), null)).toBe("ready");
    expect(sendMode(preview({ canSend: false, blocker: "no_tailored_resume" }), null)).toBe("blocked");
    expect(sendMode(preview({ to: null }), null)).toBe("blocked");
    expect(sendMode(preview({ previewToken: null }), null)).toBe("blocked");
    expect(sendMode(preview({ canSend: false, blocker: "sending_off" }), null)).toBe("off");
    expect(sendMode(preview({ canSend: false, blocker: "send_unconfirmed", unresolved: { sendId: "s", state: "unconfirmed", at: "x", to: null } }), null)).toBe("blocked");
    expect(sendMode(preview(), { sentAt: "2026-03-02T15:45:00Z", to: "a@b.example", attachmentName: "r.docx" })).toBe("sent");
  });

  it("says the wait and the time in plain words", () => {
    expect(waitText(30)).toBe("about a minute");
    expect(waitText(600)).toBe("about 10 minutes");
    expect(waitText(7200)).toBe("about 2 hours");
    expect(waitText(undefined)).toBe("a little while");
    expect(sentLine("2026-03-02T15:45:00Z")).toMatch(/^Sent from your Gmail at \d{1,2}:\d{2}/);
    expect(sentLine("nonsense")).toBe("Sent from your Gmail");
  });
});

describe("after a try whose result is not known", () => {
  const e = (status: number, code: string) => err(status, code);
  it("a repeat refused as not found, signed out or over the limit leaves the attempt open", () => {
    expect(attemptEndsAfter({ kind: "limit", wait: "x" }, true)).toBe(false);
    expect(attemptEndsAfter({ kind: "other", message: "m", definite: true }, true)).toBe(false);
    expect(attemptEndsAfter(classifySendError(e(404, "not_found"), "x"), true)).toBe(false);
    expect(attemptEndsAfter(classifySendError(e(401, "unauthenticated"), "x"), true)).toBe(false);
    expect(attemptEndsAfter(classifySendError(e(429, "send_limit_reached"), "x"), true)).toBe(false);
  });
  it("the real answer of the first try, or a refusal about the repeat, still ends it; with a known first try nothing changes", () => {
    expect(attemptEndsAfter("sent", true)).toBe(true);
    expect(attemptEndsAfter({ kind: "failed", message: "m" }, true)).toBe(true);
    expect(attemptEndsAfter({ kind: "preview_changed" }, true)).toBe(true);
    expect(attemptEndsAfter({ kind: "limit", wait: "x" }, false)).toBe(true);
    expect(attemptEndsAfter({ kind: "other", message: "m", definite: true }, false)).toBe(true);
  });
  it("a hold is its own outcome, is never clean, and is not ready to send", () => {
    expect(classifySendError(e(409, "send_held"), "x")).toEqual({ kind: "held" });
    const held = { ...preview(), canSend: false, blocker: "send_held" as const, previewToken: null, hold: { state: "cleared_by_deletion" as const, until: "2026-03-03T15:45:00Z" } };
    expect(previewIsClean(held)).toBe(false);
    expect(sendMode(held, null)).toBe("blocked");
  });
});

describe("what is announced after a press", () => {
  it("says 'not sent' only when that is definite", () => {
    expect(outcomeAnnouncement({ kind: "failed", message: "m" }, false, false)).toBe("The reply was not sent.");
    expect(outcomeAnnouncement({ kind: "other", message: "m", definite: true }, false, false)).toBe("The reply was not sent.");
    expect(outcomeAnnouncement({ kind: "other", message: "m" }, true, false)).toBe("No answer came. It is not known whether the reply was sent.");
    expect(outcomeAnnouncement({ kind: "unconfirmed" }, true, false)).toContain("may have been sent");
    expect(outcomeAnnouncement({ kind: "in_progress" }, true, false)).not.toContain("not sent");
    expect(outcomeAnnouncement({ kind: "limit", wait: "x" }, true, true)).toContain("still not known");
    expect(outcomeAnnouncement({ kind: "limit", wait: "x" }, false, false)).toContain("not sent");
  });
});
