import { describe, expect, it } from "vitest";
import { emailProblem, newPasswordProblem, safeNext, signInUrl, tokenFromHash } from "./account";

describe("tokenFromHash", () => {
  it("reads the secret of an emailed link", () => {
    expect(tokenFromHash("#token=abcDEF123_-abcDEF123_-xyz")).toBe("abcDEF123_-abcDEF123_-xyz");
  });
  it.each(["", "#", "#token=", "#token=short", "#other=abcDEF123_-abcDEF123_-xyz", "#token=has spaces in it and more text"])("finds none in %j", (hash) => {
    expect(tokenFromHash(hash)).toBeNull();
  });
});

describe("emailProblem", () => {
  it("accepts a usual address, ignoring spaces around it", () => {
    expect(emailProblem(" avery@example.com ")).toBeNull();
  });
  it.each(["", "avery", "avery@", "@example.com", "avery@example", "avery @example.com", "avery@example."])("refuses %j", (value) => {
    expect(emailProblem(value)).not.toBeNull();
  });
  it("refuses a very long address", () => {
    expect(emailProblem(`${"a".repeat(250)}@example.com`)).toMatch(/at most 254/);
  });
});

describe("newPasswordProblem", () => {
  it("accepts a long, varied password", () => {
    expect(newPasswordProblem("correct horse battery")).toBeNull();
  });
  it("asks for at least ten characters", () => {
    expect(newPasswordProblem("too short")).toMatch(/at least 10/);
  });
  it("refuses one repeated character", () => {
    expect(newPasswordProblem("aaaaaaaaaaaa")).toMatch(/variety/);
  });
  it("refuses a password over the limit", () => {
    expect(newPasswordProblem("abcd".repeat(40))).toMatch(/at most 128/);
  });
});

describe("safeNext", () => {
  it("keeps a path inside the app, with its query and tab", () => {
    expect(safeNext("/jobs?x=1#history")).toBe("/jobs?x=1#history");
  });
  it.each([null, undefined, "", "https://example.com", "//example.com", "/\\example.com", "javascript:alert(1)", "jobs", "/a\nb"])(
    "sends %j to the start page",
    (value) => {
      expect(safeNext(value)).toBe("/home");
    },
  );
  it("never returns to the sign-in pages themselves", () => {
    expect(safeNext("/signin?next=/jobs")).toBe("/home");
    expect(safeNext("/signup")).toBe("/home");
    expect(safeNext("/reset-password#token=x")).toBe("/home");
    expect(safeNext("/verify-email")).toBe("/home");
  });
});

describe("signInUrl", () => {
  it("remembers the page the person was on", () => {
    expect(signInUrl("/jobs#history")).toBe("/signin?next=%2Fjobs%23history");
  });
  it("is plain when there is nothing worth remembering", () => {
    expect(signInUrl("/home")).toBe("/signin");
    expect(signInUrl(null)).toBe("/signin");
  });
});
