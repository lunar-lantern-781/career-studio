import { describe, expect, it } from "vitest";
import { hasAccount, isPublicPage, keptFor, locationProblem, nameProblem, needsAccount } from "./account";

describe("keptFor", () => {
  it("says how long a free try lasts", () => {
    expect(keptFor(24)).toBe("24 hours");
    expect(keptFor(1)).toBe("1 hour");
    expect(keptFor(72)).toBe("3 days");
    expect(keptFor(null)).toBe("24 hours");
  });
});

describe("who may open what", () => {
  const base = { mode: "accounts" as const, email: null, registrationOpen: true };
  it("counts only a real account as an account", () => {
    expect(hasAccount({ ...base, signedIn: true, email: "avery@example.com" })).toBe(true);
    expect(hasAccount({ ...base, signedIn: true, guest: true })).toBe(false);
    expect(hasAccount({ ...base, signedIn: false })).toBe(false);
    expect(hasAccount(null)).toBe(false);
  });
  it("lets anyone open the start page, the sign-in pages and the lessons, and nothing else", () => {
    for (const path of ["/learn", "/learn/dsa", "/learn/project-management/pm-risk"]) expect(isPublicPage(path)).toBe(true);
    expect(isPublicPage("/find-jobs")).toBe(true); // a visitor is shown a preview there
    expect(isPublicPage("/interview-prep")).toBe(true); // a visitor is sent on to that preview
    for (const path of ["/learn/studio", "/learning", "/find-jobs-now"]) expect(isPublicPage(path)).toBe(false);
    // A published portfolio is for anyone with its address; the editor is the owner's.
    for (const path of ["/p/avery-example", "/p/avery-example/"]) expect(isPublicPage(path)).toBe(true);
    for (const path of ["/portfolio", "/p", "/p/", "/p/a/b", "/profile"]) expect(isPublicPage(path)).toBe(false);
    for (const path of ["/home", "/signin", "/signup", "/forgot-password", "/reset-password", "/verify-email", "/complete-signup"]) expect(isPublicPage(path)).toBe(true);
    for (const path of ["/jobs", "/jobs/123", "/profile", "/resumes", "/settings", "/homepage"]) expect(isPublicPage(path)).toBe(false);
  });
  it("keeps a free try out of the pages about an account's own things", () => {
    for (const path of ["/profile", "/resumes", "/resumes/abc", "/settings", "/job-emails", "/learn/studio"]) expect(needsAccount(path)).toBe(true);
    expect(needsAccount("/find-jobs")).toBe(false);
    // The lessons are for everyone, a free try included.
    for (const path of ["/home", "/jobs", "/jobs/123", "/learn", "/learn/system-design/load-balancing"]) expect(needsAccount(path)).toBe(false);
  });
});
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
