import { describe, expect, it } from "vitest";
import { isBareMePage, isHere } from "./me";

describe("Me", () => {
  it("gives the resume editor and the new-resume form the full width, and nothing else", () => {
    expect(isBareMePage("/me/resumes/new")).toBe(true);
    expect(isBareMePage("/me/resumes/0197b2c1-0000-7000-8000-000000000001/edit")).toBe(true);
    for (const p of ["/me", "/me/profile", "/me/people", "/me/resumes", "/me/resumes/", "/me/email", "/me/account"]) expect(isBareMePage(p)).toBe(false);
  });

  it("marks the index entry for an address and the addresses below it, not a neighbour with the same start", () => {
    expect(isHere("/me/resumes", "/me/resumes")).toBe(true);
    expect(isHere("/me/resumes/abc/edit", "/me/resumes")).toBe(true);
    expect(isHere("/me/people", "/me/profile")).toBe(false);
    expect(isHere("/me/profiles", "/me/profile")).toBe(false);
  });
});
