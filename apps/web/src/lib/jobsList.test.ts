import { describe, expect, it, vi } from "vitest";
import { Deferred, afterPoll, countsWithout, matchesFilter, withStageChange, withoutPending, kindsPresent, putBack, rowHref, sourceTag, stepLine, viewOf, without, type JobRow, type PrepareStatus } from "./jobsList";

const row = (over: Partial<JobRow> = {}): JobRow => ({
  key: "position:1", kind: "position", positionId: "1", leadId: null, listingId: null, title: "Platform engineer", company: "Contoso", location: "Austin, TX", source: "pasted", sourceLabel: null,
  stage: "saved", pipeline: "saved", isNew: false, dismissed: false, kindOfJob: null, at: "2026-03-02T10:00:00Z", hasTailored: false, hasReply: false, ...over,
});
const status = (over: Partial<PrepareStatus> = {}): PrepareStatus => ({ state: "running", step: "match", stepNumber: 2, steps: 5, positionId: null, errorCode: null, message: null, startedAt: null, finishedAt: null, ...over });

describe("the Jobs list: pure pieces", () => {
  it("opens a job, a listing, and (for a lead) nothing until it is added", () => {
    expect(rowHref(row())).toBe("/jobs/1");
    expect(rowHref(row({ key: "listing:a b", kind: "listing", positionId: null, listingId: "a b" }))).toBe("/jobs/search/a%20b");
    expect(rowHref(row({ key: "lead:1", kind: "lead", positionId: null, leadId: "1" }))).toBeNull();
  });

  it("tags the source and never invents a label", () => {
    expect(sourceTag({ source: "pasted", sourceLabel: null })).toBe("Pasted");
    expect(sourceTag({ source: "email", sourceLabel: "Dana Lee" })).toBe("Email · Dana Lee");
    expect(sourceTag({ source: "email", sourceLabel: " " })).toBe("Email");
    expect(sourceTag({ source: "search", sourceLabel: "LinkedIn" })).toBe("Search · LinkedIn");
    expect(sourceTag({ source: "search", sourceLabel: null })).toBe("Search");
  });

  it("offers a kind chip only for a kind some row has", () => {
    expect(kindsPresent([row(), row({ kindOfJob: null })])).toEqual([]);
    expect(kindsPresent([row({ kindOfJob: "vendor" }), row({ kindOfJob: "direct" }), row({ kindOfJob: "vendor" })])).toEqual(["direct", "vendor"]);
  });

  it("takes a row out and puts it back where it was", () => {
    const rows = [row({ key: "a" }), row({ key: "b" }), row({ key: "c" })];
    const gone = without(rows, "b");
    expect(gone.map((r) => r.key)).toEqual(["a", "c"]);
    expect(putBack(gone, rows[1]!, 1).map((r) => r.key)).toEqual(["a", "b", "c"]);
    expect(putBack(rows, rows[1]!, 0)).toHaveLength(3); // never twice
    expect(putBack([], rows[0]!, 9).map((r) => r.key)).toEqual(["a"]);
  });

  it("counts after a row leaves", () => {
    const c = { all: 5, search: 2, email: 1, saved: 3, closed: 1 };
    expect(countsWithout(c, row({ source: "search" }))).toEqual({ all: 4, search: 1, email: 1, saved: 2, closed: 1 });
    expect(countsWithout(c, row({ kind: "lead", source: "email", stage: null }))).toEqual({ all: 4, search: 2, email: 0, saved: 3, closed: 1 });
    expect(countsWithout({ all: 0, search: 0, email: 0, saved: 0, closed: 0 }, row()).all).toBe(0);
  });
});

describe("Deferred (a delete waits out its Undo)", () => {
  const make = () => {
    const timers: { fn: () => void; ms: number; live: boolean }[] = [];
    const d = new Deferred(6000, (fn, ms) => {
      const t = { fn, ms, live: true };
      timers.push(t);
      return t;
    }, (t) => {
      (t as { live: boolean }).live = false;
    });
    const fire = () => timers.filter((t) => t.live).forEach((t) => { t.live = false; t.fn(); });
    return { d, fire };
  };

  it("runs once when the window closes, and not before", async () => {
    const { d, fire } = make();
    const run = vi.fn().mockResolvedValue(undefined);
    const done = vi.fn();
    d.schedule("k", run, done);
    expect(run).not.toHaveBeenCalled();
    expect(d.has("k")).toBe(true);
    fire();
    await Promise.resolve();
    await Promise.resolve();
    expect(run).toHaveBeenCalledOnce();
    expect(run).toHaveBeenCalledWith(false);
    expect(done).toHaveBeenCalledWith(null);
    expect(d.has("k")).toBe(false);
  });

  it("Undo cancels it, and says so only while it is still waiting", () => {
    const { d, fire } = make();
    const run = vi.fn().mockResolvedValue(undefined);
    d.schedule("k", run);
    expect(d.undo("k")).toBe(true);
    fire();
    expect(run).not.toHaveBeenCalled();
    expect(d.undo("k")).toBe(false);
  });

  it("flush sends everything waiting now, as a request that survives the page", async () => {
    const { d, fire } = make();
    const a = vi.fn().mockResolvedValue(undefined);
    const b = vi.fn().mockResolvedValue(undefined);
    d.schedule("a", a);
    d.schedule("b", b);
    await d.flush(true);
    expect(a).toHaveBeenCalledWith(true);
    expect(b).toHaveBeenCalledWith(true);
    expect(d.size).toBe(0);
    fire(); // the timers were cleared: nothing runs twice
    expect(a).toHaveBeenCalledOnce();
  });

  it("reports a failure to the caller", async () => {
    const { d, fire } = make();
    const done = vi.fn();
    d.schedule("k", () => Promise.reject(new Error("no")), done);
    fire();
    await Promise.resolve();
    await Promise.resolve();
    expect(done).toHaveBeenCalledWith(expect.any(Error));
  });
});

describe("Tailor & draft reply: what the page shows", () => {
  it("says the step, within 1 to 5", () => {
    expect(stepLine({ stepNumber: 3, steps: 5 })).toBe("Step 3 of 5");
    expect(stepLine({ stepNumber: 0, steps: 5 })).toBe("Step 1 of 5");
    expect(stepLine({ stepNumber: 9, steps: 5 })).toBe("Step 5 of 5");
  });

  it("maps each state", () => {
    expect(viewOf(status())).toEqual({ kind: "running", line: "Step 2 of 5", positionId: null });
    expect(viewOf(status({ state: "done", positionId: "p1" }))).toEqual({ kind: "done", positionId: "p1" });
    expect(viewOf(status({ state: "failed", errorCode: "base_resume_missing", message: "Upload a resume first." }))).toEqual({ kind: "failed", message: "Upload a resume first.", needsResume: true });
    expect(viewOf(status({ state: "failed", message: null }))).toMatchObject({ kind: "failed", needsResume: false });
    expect(viewOf(status({ state: "idle" }))).toEqual({ kind: "idle" });
  });

  it("an idle answer after it was running means the run was lost", () => {
    expect(afterPoll(true, status({ state: "idle" }))).toEqual({ kind: "lost" });
    expect(afterPoll(false, status({ state: "idle" }))).toEqual({ kind: "idle" });
    expect(afterPoll(true, status({ state: "done", positionId: "p" }))).toEqual({ kind: "done", positionId: "p" });
  });
});

describe("the list while things change under it", () => {
  const r = (key: string, over: Partial<JobRow> = {}): JobRow => ({ key, kind: "position", positionId: key, leadId: null, listingId: null, title: key, company: null, location: null, source: "pasted", sourceLabel: null, stage: "saved", pipeline: "saved", isNew: false, dismissed: false, kindOfJob: null, at: "2026-03-02T10:00:00Z", hasTailored: false, hasReply: false, ...over });
  const counts = { all: 3, search: 0, email: 0, saved: 3, closed: 0 };

  it("a read taken while a delete waits does not count the deleted job", () => {
    const read = withoutPending({ items: [r("a"), r("b")], counts, total: 3 }, [r("c")], "all", null);
    expect(read.counts).toEqual({ all: 2, search: 0, email: 0, saved: 2, closed: 0 });
    expect(read.total).toBe(2);
    // It is not taken off the total of a filter it was never in.
    expect(withoutPending({ counts, total: 1 }, [r("c")], "closed", null).total).toBe(1);
  });

  it("a stage change keeps every loaded row, moves the counts, and drops the row only when it leaves the filter", () => {
    const rows = [r("a"), r("b"), r("c")];
    const all = withStageChange({ rows, counts, total: 3 }, "b", "closed", "all", null);
    expect(all.rows.map((x) => `${x.key}:${x.stage}`)).toEqual(["a:saved", "b:closed", "c:saved"]);
    expect(all.counts).toMatchObject({ saved: 2, closed: 1 });
    expect(all.total).toBe(3);
    const saved = withStageChange({ rows, counts, total: 3 }, "b", "closed", "saved", null);
    expect(saved.rows.map((x) => x.key)).toEqual(["a", "c"]);
    expect(saved.total).toBe(2);
    expect(withStageChange({ rows, counts, total: 3 }, "zzz", "closed", "all", null).rows).toBe(rows);
  });

  it("matchesFilter follows the filter and the kind of job", () => {
    expect(matchesFilter(r("a", { source: "email" }), "email", null)).toBe(true);
    expect(matchesFilter(r("a"), "closed", null)).toBe(false);
    expect(matchesFilter(r("a", { kindOfJob: "vendor" }), "all", "direct")).toBe(false);
  });
});
