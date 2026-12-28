import { describe, expect, it } from "vitest";
import type { SourceEmail, Tailoring } from "./jobs";
import { cameFromEmail, changesUsed, defaultTab, nextCard, partFromHash, pipelineOf, sourceEmailText, tabLabel } from "./jobPage";

const tailoring = (decisions: ("accepted" | "rejected" | null)[]) => ({ id: "t", status: "applied", changes: decisions.map((decision, i) => ({ id: `c${i}`, decision })), tailoredResume: null }) as unknown as Tailoring;
const NOW = new Date("2026-12-17T10:00:00Z");
const base = { pipeline: "saved" as const, fromEmail: false, hasReply: undefined, hasDraft: false, applyUrl: "https://jobs.example/apply/1", site: "jobs.example", proposalWaiting: false, tailoredResumeId: null, hasPrep: undefined, appliedAt: null, now: NOW };

describe("nextCard: one filled button for each stage", () => {
  it("a saved job starts with tailoring, and a waiting proposal with its review", () => {
    expect(nextCard(base).primary?.label).toBe("Tailor my resume");
    expect(nextCard({ ...base, proposalWaiting: true }).primary?.label).toBe("Review changes");
  });
  it("a job from an email with no reply yet starts with the reply", () => {
    expect(nextCard({ ...base, fromEmail: true, hasReply: false }).primary).toMatchObject({ id: "prepare-email", label: "Tailor & draft reply" });
    expect(nextCard({ ...base, fromEmail: true, hasReply: true }).primary?.id).toBe("tailor");
  });
  it("a tailored job applies on their site (a link that opens elsewhere) or opens the Gmail draft", () => {
    const c = nextCard({ ...base, pipeline: "tailored", tailoredResumeId: "r1" });
    expect(c.primary).toMatchObject({ id: "apply", label: "Apply on jobs.example", href: "https://jobs.example/apply/1", external: true });
    expect(c.quiet.map((q) => q.id)).toEqual(["download", "applied-elsewhere"]);
    const d = nextCard({ ...base, pipeline: "tailored", fromEmail: true, hasDraft: true });
    expect(d.primary).toMatchObject({ id: "draft", label: "Open the draft in Gmail", external: true });
    expect(nextCard({ ...base, pipeline: "tailored", applyUrl: null }).primary?.id).toBe("prep");
  });
  it("the Gmail draft card says what its button does: it never says to press Send while the button opens Gmail", () => {
    const base2 = { ...base, pipeline: "tailored" as const, fromEmail: true, hasDraft: true };
    for (const send of ["on", "off", null] as const) {
      const c = nextCard({ ...base2, send });
      expect(c.primary).toMatchObject({ label: "Open the draft in Gmail", external: true });
      expect(c.why).not.toMatch(/press Send/);
    }
    expect(nextCard({ ...base2, send: "on" }).why).toMatch(/Send it from the Reply tab, or open the draft in Gmail/);
    expect(nextCard({ ...base2, send: "off" }).why).toMatch(/You send it from Gmail/);
  });
  it("every send state of a Gmail-draft job: ready, off, sent, unknown; unknown never offers a draft or says to send", () => {
    const b2 = { ...base, pipeline: "tailored" as const, fromEmail: true, hasDraft: true };
    const unknown = nextCard({ ...b2, send: "unknown" });
    expect(unknown.why).toBe("We do not know if your reply was sent. Check Sent in Gmail.");
    expect(unknown.primary).toBeNull();
    expect(unknown.quiet.map((q) => q.id)).not.toContain("draft");
    expect(nextCard({ ...b2, send: "sent" }).why).toMatch(/^Reply sent from your Gmail/);
    expect(nextCard({ ...b2, send: "on" }).primary?.id).toBe("draft");
    expect(nextCard({ ...b2, send: "off" }).primary?.id).toBe("draft");
    expect(nextCard({ ...b2, send: null }).primary?.id).toBe("draft");
  });
  it("the follow-up sentence is true whether the person said they applied or a send moved the stage", () => {
    const c = nextCard({ ...base, pipeline: "applied", appliedAt: "2026-01-01T00:00:00Z", send: "sent", now: new Date("2026-02-01T00:00:00Z") });
    expect(c.why).not.toMatch(/you said you applied/i);
    expect(c.primary?.id).toBe("follow-up");
  });
  it("a reply that was sent from here is said so, not 'You said you applied'", () => {
    for (const pipeline of ["applied", "tailored"] as const) {
      const c = nextCard({ ...base, pipeline, fromEmail: true, hasDraft: true, send: "sent", appliedAt: new Date().toISOString() });
      expect(c.why).toMatch(/^Reply sent from your Gmail/);
      expect(c.why).not.toMatch(/You said you applied/);
    }
  });
  it("an applied job follows up once a week has gone, else prepares", () => {
    expect(nextCard({ ...base, pipeline: "applied", appliedAt: "2026-12-16T10:00:00Z" }).primary?.id).toBe("prep");
    expect(nextCard({ ...base, pipeline: "applied", appliedAt: "2026-12-10T10:00:00Z" }).primary?.id).toBe("follow-up");
    expect(nextCard({ ...base, pipeline: "applied", appliedAt: null }).primary?.id).toBe("prep");
    expect(nextCard({ ...base, pipeline: "applied", hasPrep: true }).primary?.label).toBe("Open your interview prep");
  });
  it("an interview practises, an offer writes a reply, a closed job has no filled button and can be undone", () => {
    expect(nextCard({ ...base, pipeline: "interviewing", hasPrep: true }).primary?.label).toBe("Practise the next question");
    expect(nextCard({ ...base, pipeline: "offer" }).primary?.label).toBe("Write a reply");
    const closed = nextCard({ ...base, pipeline: "closed" });
    expect(closed.primary).toBeNull();
    expect(closed.quiet[0]!.id).toBe("reopen");
  });
  it("never says anything is sent or applied for the person", () => {
    for (const pipeline of ["saved", "tailored", "applied", "interviewing", "offer", "closed"] as const) expect(nextCard({ ...base, pipeline }).why).not.toMatch(/\b(we|will be) (sent|sends|applies)/i);
  });
});

describe("the parts of a job's page", () => {
  it("opens on the part the stage points to", () => {
    expect(defaultTab("saved", false, false)).toBe("job");
    expect(defaultTab("saved", true, false)).toBe("reply");
    expect(defaultTab("saved", false, true)).toBe("resume");
    expect(defaultTab("tailored", false, false)).toBe("resume");
    expect(defaultTab("tailored", true, false)).toBe("reply");
    expect(defaultTab("applied", false, false)).toBe("people");
    expect(defaultTab("interviewing", false, false)).toBe("prep");
    expect(defaultTab("offer", false, false)).toBe("reply");
  });
  it("derives tailored from a resume, and nothing else", () => {
    expect(pipelineOf("saved", true)).toBe("tailored");
    expect(pipelineOf("saved", false)).toBe("saved");
    expect(pipelineOf("applied", true)).toBe("applied");
    expect(pipelineOf("whatever", true)).toBe("saved");
  });
  it("reads old and new addresses", () => {
    expect(partFromHash("#recruiters")).toBe("people");
    expect(partFromHash("#tailor")).toBe("resume");
    expect(partFromHash("#prepare")).toBe("prep");
    expect(partFromHash("#match")).toBe("job");
    expect(partFromHash("#email")).toBe("reply");
    expect(partFromHash("#similar")).toBe("similar");
    expect(partFromHash("#nothing")).toBeNull();
  });
  it("calls the reply a note for a job that did not come from an email", () => {
    expect(tabLabel("reply", true)).toBe("Reply");
    expect(tabLabel("reply", false)).toBe("Note");
    expect(tabLabel("similar", false)).toBe("Similar");
  });
  it("counts used changes", () => expect(changesUsed(tailoring(["accepted", "accepted", "rejected"]))).toEqual({ used: 2, total: 3 }));
  it("says where an email job came from", () => expect(cameFromEmail({ fromName: "Dana Lee", fromAddress: "d@x.test" }, "today")).toBe("Came from email (Dana Lee, today)"));
  it("rebuilds the email as the reply is written from it", () => {
    const e = { fromName: "Dana Lee", fromAddress: "d@x.test", replyTo: null, subject: "Role", body: " Hello \n" } as SourceEmail;
    expect(sourceEmailText(e)).toBe("From: Dana Lee <d@x.test>\nSubject: Role\n\nHello");
  });
});
