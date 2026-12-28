import { describe, expect, it } from "vitest";
import { ApiError } from "./api";
import { importLabel, describeFields, fixTitle, humanize, oneLine, problemOf, toIssues, NOTHING_TO_FIX, CHECK_THIS } from "./formErrors";
import { describeSaveErrors } from "./editor/saveErrors";
import type { Doc } from "./editor/document";
import { fixMessage } from "./replySend";
import { signInUrl, safeNext } from "./account";

describe("toIssues", () => {
  it("puts the field's label in front of what is wrong", () => {
    expect(toIssues({ title: ["Enter the job title."] }, { title: "Job title" }).map((i) => `${i.label}: ${i.message}`)).toEqual(["Job title: Enter the job title."]);
  });
  it("falls back to words made from the key, never the key itself", () => {
    expect(humanize("content.sections[2].entries[0].fields.employerName")).toBe("Employer name");
    expect(toIssues({ sendReason: ["Say why."] })[0]!.label).toBe("Send reason");
  });
  it("never shows an internal name", () => {
    expect(toIssues({ clientKey: ["A key of 8 to 64 letters, digits, dashes or underscores is needed."], previewToken: ["Bad."], sendId: ["Say which send this is about."] })).toEqual([]);
  });
  it("says what to do when the server gave no words", () => {
    expect(toIssues({ title: [] }, { title: "Job title" })[0]!.message).toBe(CHECK_THIS);
  });
  it("hides a key the screen marks as null, and joins several messages for one field", () => {
    expect(toIssues({ a: ["x"], b: ["One.", "Two."] }, { a: null, b: "Box" }).map((i) => i.message)).toEqual(["One. Two."]);
  });
});

describe("what a one-line place shows", () => {
  it("is the first problem and how many more", () => {
    const lines = toIssues({ title: ["Enter the job title."], description: ["Paste it."], notes: ["Too long."] }, { title: "Job title", description: "Job description", notes: "Notes" });
    expect(oneLine(lines)).toBe("Job title: Enter the job title. And 2 more to fix.");
  });
  it("never leaves a person with nothing to read", () => {
    expect(oneLine([])).toBe(NOTHING_TO_FIX);
    expect(describeFields({ message: "x", errors: { clientKey: ["bad"] } })).toBe(NOTHING_TO_FIX);
    expect(describeFields({ message: "Words from the server." })).toBe("Words from the server.");
  });
  it("is the title the notice shows", () => {
    expect(fixTitle("This job is not saved yet.", 2)).toBe("This job is not saved yet. 2 things to fix:");
    expect(fixTitle("This job is not saved yet.", 1)).toBe("This job is not saved yet. 1 thing to fix:");
  });
  it("describes a refused request by field, and any other failure in its own words", () => {
    expect(problemOf(new ApiError(422, "validation_failed", "x", { password: ["Enter your password."] }))).toBe("Password: Enter your password.");
    expect(problemOf(new ApiError(409, "conflict", "That name is taken. Choose another."))).toBe("That name is taken. Choose another.");
  });
});

describe("the reply's fix line", () => {
  it("names only the subject and the message, and keeps the rest out of sight", () => {
    expect(fixMessage({ message: "m", errors: { subject: ["Add a subject."], clientKey: ["bad"] } })).toBe("Subject: Add a subject.");
    expect(fixMessage({ message: "m", errors: { clientKey: ["bad"], previewToken: ["bad"] } })).toBe("The reply was not sent. Open the preview again, then press Send.");
  });
});

describe("the editor's save errors", () => {
  const doc = {
    name: "R",
    design: { sectionOrder: ["s1"] },
    content: {
      contact: {},
      sections: [{ id: "s1", type: "experience", title: "Experience", visible: true, entries: [{ id: "e1", fields: {}, bullets: [{ id: "b1", text: "x" }] }, { id: "e2", fields: {}, bullets: [] }] }],
    },
  } as unknown as Doc;
  it("names the place and links to the box", () => {
    const lines = describeSaveErrors(doc, {}, [{ code: "c", severity: "error", message: "Add the employer's name.", sectionId: "s1", entryId: "e2", field: "employer" }]);
    expect(lines).toEqual([{ id: "e2-employer", label: "Experience, role 2, employer", message: "Add the employer's name." }]);
  });
  it("reads a path from the server's errors", () => {
    const lines = describeSaveErrors(doc, { "content.sections[0].entries[0].bullets[0].text": ["Must be 400 characters or fewer."], "content.contact.email": ["Too long."] }, []);
    expect(lines.map((l) => `${l.label} | ${l.id}`)).toEqual(["Experience, role 1, point 1 | b1", "Email | contact-email"]);
  });
  it("leaves a warning out", () => {
    expect(describeSaveErrors(doc, {}, [{ code: "c", severity: "warning", message: "Maybe.", sectionId: "s1" }])).toEqual([]);
  });
});

describe("a session that ended", () => {
  it("is marked on the sign-in address, with no account detail, and still only returns inside the app", () => {
    expect(signInUrl("/jobs#history", true)).toBe("/signin?next=%2Fjobs%23history&ended=1");
    expect(signInUrl("/today", true)).toBe("/signin?ended=1");
    expect(signInUrl("//evil.example", true)).toBe("/signin?ended=1");
    expect(safeNext("https://evil.example/")).toBe("/today");
  });
});

describe("the items an import was refused for", () => {
  it("are named in the words of the list that was ticked", () => {
    expect(importLabel("experience[1].employer")).toBe("Experience 2, employer");
    expect(importLabel("certifications[0].credentialUrl")).toBe("Certification 1, credential url");
    expect(importLabel("somethingElse")).toBeUndefined();
  });
});
