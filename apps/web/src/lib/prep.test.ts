import { describe, expect, it } from "vitest";
import { asText, byStatus, lessonFor, standing, type InterviewPrep, type PrepTopic } from "./prep";

const topic = (name: string, status: PrepTopic["status"], priority: PrepTopic["priority"] = "medium", profileSkill: string | null = null): PrepTopic => ({
  topic: name, priority, status, profileSkill, whatToKnow: [`About ${name}`], evidence: "",
});

const prep: InterviewPrep = {
  roleFocus: "You will own the payments API.",
  expectations: [{ area: "Payments API", why: "You would own it.", evidence: "own the payments API" }],
  topics: [topic("C#", "strong", "high", "C#"), topic("Kubernetes", "learn", "low"), topic("Kafka", "learn", "high"), topic("SQL Server", "refresh")],
  questions: [{ question: "How does an index help?", kind: "technical", topic: "SQL Server", goodAnswer: ["Fewer pages read"] }],
  stories: [{ about: "Payments API", fromWork: "Lead Engineer, Northwind (2021 to now)", prompt: "Tell how you rebuilt the ledger." }],
  method: "ai", model: "m", createdAt: "2026-12-08T10:00:00Z", warnings: [],
};

describe("interview preparation", () => {
  it("topics are worked through in order: to learn, to refresh, then strengths, each most important first", () => {
    expect(byStatus(prep.topics).map((g) => [g.status, g.topics.map((t) => t.topic)])).toEqual([
      ["learn", ["Kafka", "Kubernetes"]],
      ["refresh", ["SQL Server"]],
      ["strong", ["C#"]],
    ]);
    // A group with nothing in it is left out.
    expect(byStatus([topic("C#", "strong")]).map((g) => g.status)).toEqual(["strong"]);
  });

  it("says where the person stands in one line", () => {
    expect(standing(prep.topics)).toBe("2 to learn, 1 to refresh, 1 strength");
    expect(standing([topic("A", "strong"), topic("B", "strong")])).toBe("2 strengths");
    expect(standing([])).toBe("");
  });

  it("offers a lesson where the Learning Studio has one, by the topic or by the profile skill that covers it", () => {
    expect(lessonFor(topic("Binary search", "learn"))?.href).toBe("/prepare/learn/dsa/dsa-binary-search");
    expect(lessonFor(topic("C#", "strong"))).toEqual({ href: "/prepare/learn/csharp", label: "Course: C# and .NET" });
    expect(lessonFor(topic("Backend language", "refresh", "medium", "TypeScript"))?.href).toBe("/prepare/learn/typescript");
    expect(lessonFor(topic("Underwater basket weaving", "learn"))).toBeNull();
  });

  it("can be copied as plain notes", () => {
    const text = asText(prep, "Senior Backend Engineer");
    expect(text.split("\n").slice(0, 3)).toEqual(["Interview preparation: Senior Backend Engineer", "", "WHAT THIS ROLE IS REALLY ABOUT"]);
    expect(text).toContain("LEARN\n- Kafka (sure to come up)\n    - About Kafka\n- Kubernetes (only mentioned)");
    expect(text).toContain("1. How does an index help?\n    - Fewer pages read");
    expect(text).toContain("- Lead Engineer, Northwind (2021 to now): Tell how you rebuilt the ledger.");
    // A topic that has been explained is copied with its explanations and examples, not only its points.
    const explained = asText({ ...prep, topics: [{ ...topic("SQL Server", "refresh"), detail: { overview: "O", points: [{ point: "Plans", explanation: "Line one.\nLine two.", example: "SELECT 1;", sayIt: "" }], mistakes: [], model: null, createdAt: "" } }] }, "T");
    expect(explained).toContain("    * Plans\n      Line one.\n      Line two.\n      Example:\n        SELECT 1;");
    expect(explained).not.toContain("About SQL Server");
    // A question that has a full answer is copied with it.
    const answered = asText({ ...prep, questions: [{ ...prep.questions[0]!, answer: { answer: "Because fewer pages are read.", example: "CREATE INDEX IX;", followUps: [], fromResume: false, toFill: [], model: null, createdAt: "" } }] }, "T");
    expect(answered).toContain("    Answer:\n      Because fewer pages are read.\n      Example:\n        CREATE INDEX IX;");
    // Without AI there is no role or questions, and those headings are left out.
    const basic = asText({ ...prep, roleFocus: "", expectations: [], questions: [], stories: [] }, "T");
    expect(basic).not.toContain("WHAT THIS ROLE");
    expect(basic).not.toContain("QUESTIONS");
  });
});
