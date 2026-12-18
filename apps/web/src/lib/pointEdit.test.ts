import { describe, expect, it } from "vitest";
import type { TailoringChange } from "./jobs";
import { cleanWording, editsToSend, isEditable, nearLimit, wordingProblem } from "./pointEdit";

const change = (id: string, type: TailoringChange["type"], after = "Suggested"): TailoringChange => ({ id, type, where: "Northwind", before: "Old", after, reason: "", decision: null });

describe("editing a suggested point", () => {
  it("only reworded points, new points and the summary can be edited", () => {
    expect(["rewrite_bullet", "add_bullet", "rewrite_summary"].every((t) => isEditable({ type: t as never }))).toBe(true);
    expect(["reorder_skills", "add_skill", "suggest_skill", "remove_bullet"].some((t) => isEditable({ type: t as never }))).toBe(false);
  });
  it("cleans as the server does: one line for a point, line breaks kept in the summary, trimmed", () => {
    expect(cleanWording("  Led\nthe  team \r\n", { type: "rewrite_bullet" })).toBe("Led the  team");
    expect(cleanWording(" A\nB ", { type: "rewrite_summary" })).toBe("A\nB");
    expect(cleanWording("a\u0007b", { type: "add_bullet" })).toBe("ab");
  });
  it("refuses an empty wording and one over the limit, saying why", () => {
    expect(wordingProblem("   ", { type: "add_bullet" })).toMatch(/Write the wording/);
    expect(wordingProblem("x".repeat(1001), { type: "add_bullet" })).toMatch(/1 characters too long/);
    expect(wordingProblem("x".repeat(1001), { type: "rewrite_summary" })).toBeNull();
    expect(wordingProblem("x".repeat(4001), { type: "rewrite_summary" })).toMatch(/1 characters too long/);
    expect(wordingProblem("Fine.", { type: "add_bullet" })).toBeNull();
  });
  it("shows the counter near the limit", () => {
    expect(nearLimit(899, { type: "add_bullet" })).toBe(false);
    expect(nearLimit(900, { type: "add_bullet" })).toBe(true);
    expect(nearLimit(3000, { type: "rewrite_summary" })).toBe(false);
  });
  it("sends the wording of ticked, editable changes that differ from the suggestion, and nothing else", () => {
    const changes = [change("a", "rewrite_bullet"), change("b", "add_bullet"), change("c", "reorder_skills"), change("d", "rewrite_bullet")];
    const edits = { a: "Mine", b: "Suggested", c: "Skills", d: "Left out", gone: "x" };
    expect(editsToSend(changes, edits, ["a", "b", "c"])).toEqual({ a: "Mine" });
    expect(editsToSend(changes, {}, ["a"])).toBeUndefined();
  });
});
