import { describe, expect, it } from "vitest";
import { VISITOR_STEPS, beyondPreview } from "./access";
import { LESSONS } from "./lessons";

describe("what a visitor may read of a lesson", () => {
  it("the first steps, and no further; someone with an account, all of it", () => {
    expect(VISITOR_STEPS).toBe(4);
    expect([1, 4, 5, 12].map((step) => beyondPreview(true, step))).toEqual([false, false, true, true]);
    expect([1, 4, 5, 12].map((step) => beyondPreview(false, step))).toEqual([false, false, false, false]);
  });

  it("every lesson is longer than the preview, so there is always more to sign up for, and the preview never reaches the exercise", () => {
    for (const lesson of LESSONS) {
      expect([lesson.slug, lesson.steps.length > VISITOR_STEPS]).toEqual([lesson.slug, true]);
      const firstHandsOn = lesson.steps.findIndex((s) => s.exercise || s.simulation);
      if (firstHandsOn >= 0) expect([lesson.slug, firstHandsOn + 1 > VISITOR_STEPS]).toEqual([lesson.slug, true]);
    }
  });
});
