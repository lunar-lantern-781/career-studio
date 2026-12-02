import { describe, expect, it } from "vitest";
import { locationProblem, nameProblem } from "./account";
import { confirmProblem, emailProblem, newPasswordProblem, passwordChecks, safeNext, signInUrl, tokenFromHash } from "./account";

describe("passwordChecks", () => {
  it("ticks each rule as it is met", () => {
    expect(passwordChecks("", "avery@example.com").map((c) => c.met)).toEqual([false, false, false, false, false]);
    expect(passwordChecks("aaaaaaaa", "avery@example.com").map((c) => c.met)).toEqual([true, false, false, false, true]);
    expect(passwordChecks("Aaaaaaa1", "avery@example.com").map((c) => c.met)).toEqual([true, true, true, false, true]);
    expect(passwordChecks("Correct-horse-9", "avery@example.com").every((c) => c.met)).toBe(true);
  });
  it("does not accept the email address or its name as the password", () => {
    expect(passwordChecks("Avery.Example@example.com", "avery.example@example.com").at(-1)!.met).toBe(false);
    expect(passwordChecks("avery.example", "avery.example@example.com").at(-1)!.met).toBe(false);
    expect(newPasswordProblem("avery.example@example.com", "avery.example@example.com")).toMatch(/email address/);
  });
});

describe("nameProblem", () => {
  it.each(["Avery", "Mary-Jane", "O'Neil", "José María", "李"])("accepts %j", (name) => {
    expect(nameProblem(name, "first name")).toBeNull();
  });
  it.each(["", "   ", "12345", "<b>Avery</b>", "avery@example.com", "http://example.com"])("refuses %j", (name) => {
    expect(nameProblem(name, "first name")).not.toBeNull();
  });
  it("names the field in the message", () => {
    expect(nameProblem("", "last name")).toBe("Enter your last name.");
  });
});

describe("locationProblem", () => {
  it("is optional free text", () => {
    expect(locationProblem("")).toBeNull();
    expect(locationProblem("Chicago, IL")).toBeNull();
  });
  it("refuses markup and anything far too long", () => {
    expect(locationProblem("<script>")).not.toBeNull();
    expect(locationProblem("x".repeat(201))).not.toBeNull();
  });
});

describe("confirmProblem", () => {
  it("asks for the password again and for the two to match", () => {
    expect(confirmProblem("Correct-horse-9", "")).toMatch(/again/);
    expect(confirmProblem("Correct-horse-9", "correct horse batter")).toMatch(/do not match/);
    expect(confirmProblem("Correct-horse-9", "Correct-horse-9")).toBeNull();
  });
});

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
  it("accepts a password that meets every rule", () => {
    expect(newPasswordProblem("Correct-horse-9")).toBeNull();
    expect(newPasswordProblem("Ab1!defg")).toBeNull();
  });
  it("asks for at least eight characters", () => {
    expect(newPasswordProblem("Ab1!def")).toMatch(/at least 8/);
  });
  it("names the rule that is missing", () => {
    expect(newPasswordProblem("nouppercase-9")).toMatch(/uppercase/);
    expect(newPasswordProblem("NoNumber-here")).toMatch(/number/);
    expect(newPasswordProblem("NoSpecial99")).toMatch(/special character/);
  });
  it("refuses a password over the limit", () => {
    expect(newPasswordProblem("Ab1!".repeat(40))).toMatch(/at most 128/);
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
