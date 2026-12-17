import { describe, expect, it } from "vitest";
import type { SourceEmail, Tailoring } from "./jobs";
import { cameFromEmail, changesUsed, nextAction, partFromHash, sourceEmailText } from "./jobPage";

const tailoring = (status: "proposed" | "applied", decisions: ("accepted" | "rejected" | null)[] = ["accepted", "rejected"]) =>
  ({ id: "t", status, changes: decisions.map((decision, i) => ({ id: `c${i}`, decision })), tailoredResume: null }) as unknown as Tailoring;
const base = { stage: "saved" as const, tailoring: null, hasApplyLink: true, fromEmail: false, hasReply: undefined, hasPrep: undefined };

describe("nextAction", () => {
  it("waits while the tailoring is loading", () => expect(nextAction({ ...base, tailoring: undefined })).toBe("none"));
  it("tailors first, then reviews what was proposed", () => {
    expect(nextAction(base)).toBe("tailor");
    expect(nextAction({ ...base, tailoring: tailoring("proposed") })).toBe("review");
    expect(nextAction({ ...base, tailoring: tailoring("proposed", []) })).toBe("tailor");
  });
  it("after tailoring the next step is applying, never apply and prepare together", () => {
    expect(nextAction({ ...base, tailoring: tailoring("applied"), hasPrep: false })).toBe("apply");
    expect(nextAction({ ...base, tailoring: tailoring("applied"), hasApplyLink: false, hasPrep: false })).toBe("prep");
    expect(nextAction({ ...base, tailoring: tailoring("applied"), stage: "applied", hasPrep: false })).toBe("prep");
    expect(nextAction({ ...base, tailoring: tailoring("applied"), stage: "interviewing", hasPrep: true })).toBe("none");
  });
  it("a job from an email with no reply yet starts with the reply", () => {
    expect(nextAction({ ...base, fromEmail: true, hasReply: false })).toBe("reply");
    expect(nextAction({ ...base, fromEmail: true, hasReply: true })).toBe("tailor");
  });
  it("offers nothing once an offer is in or the job is closed", () => {
    expect(nextAction({ ...base, stage: "offer" })).toBe("none");
    expect(nextAction({ ...base, stage: "closed" })).toBe("none");
  });
});

describe("page parts", () => {
  it("counts used changes", () => expect(changesUsed(tailoring("applied", ["accepted", "accepted", "rejected"]))).toEqual({ used: 2, total: 3 }));
  it("reads old and new addresses", () => {
    expect(partFromHash("#recruiters")).toBe("people");
    expect(partFromHash("#prepare")).toBe("prepare");
    expect(partFromHash("#nothing")).toBeNull();
  });
  it("says where an email job came from", () => expect(cameFromEmail({ fromName: "Dana Lee", fromAddress: "d@x.test" }, "today")).toBe("Came from email (Dana Lee, today)"));
  it("rebuilds the email as the reply is written from it", () => {
    const e = { fromName: "Dana Lee", fromAddress: "d@x.test", replyTo: null, subject: "Role", body: " Hello \n" } as SourceEmail;
    expect(sourceEmailText(e)).toBe("From: Dana Lee <d@x.test>\nSubject: Role\n\nHello");
  });
});
