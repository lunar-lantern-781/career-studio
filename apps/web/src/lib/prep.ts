import { learnLinkFor, type SkillLink } from "./learn/skillLinks";

/** Preparation for the interview for one job, as the server gives it (ADR 0033). */
export interface InterviewPrep {
  /** What the person hired will mainly do. Empty when it was made without AI. */
  roleFocus: string;
  expectations: { area: string; why: string; evidence: string }[];
  topics: PrepTopic[];
  questions: PrepQuestion[];
  stories: { about: string; fromWork: string; prompt: string }[];
  method: "ai" | "basic";
  model: string | null;
  createdAt: string;
  warnings: string[];
}

export interface PrepTopic {
  topic: string;
  priority: "high" | "medium" | "low";
  /** Decided by the server from the profile: not in it, in it, or in it as a strength. */
  status: "learn" | "refresh" | "strong";
  profileSkill: string | null;
  whatToKnow: string[];
  evidence: string;
  /** The topic explained in depth, once asked for. Written by AI: a study aid. */
  detail?: TopicDetail | null;
}

export interface TopicDetail {
  overview: string;
  points: { point: string; explanation: string; example: string; sayIt: string }[];
  mistakes: string[];
  model: string | null;
  createdAt: string;
}

export interface PrepQuestion {
  question: string;
  kind: "technical" | "coding" | "system_design" | "behavioral" | "role";
  topic: string;
  goodAnswer: string[];
  /** A full answer, once asked for. Written by AI: a study aid. */
  answer?: QuestionAnswer | null;
}

export interface QuestionAnswer {
  answer: string;
  example: string;
  followUps: string[];
  /** A behavioural question: drafted from the person's own resume, for them to correct. */
  fromResume: boolean;
  /** Gaps in square brackets left for the person to fill in. */
  toFill: string[];
  model: string | null;
  createdAt: string;
}

export const STATUS_WORDS: Record<PrepTopic["status"], { heading: string; about: string; tag: string }> = {
  learn: { heading: "Learn", about: "Not in your profile. Start here.", tag: "To learn" },
  refresh: { heading: "Refresh", about: "In your profile. Go over it again before the interview.", tag: "To refresh" },
  strong: { heading: "Your strengths", about: "You know these well. Be ready to go deep and give examples.", tag: "Strength" },
};
export const PRIORITY_WORDS: Record<PrepTopic["priority"], string> = { high: "Sure to come up", medium: "Likely to come up", low: "Only mentioned" };
/** The most a preparation holds, however often more is asked for. The server enforces these; the page uses them to know when to stop offering. */
export const PREP_LIMITS = { topics: 30, questions: 40, points: 14 } as const;

export const KIND_WORDS: Record<PrepQuestion["kind"], string> = { technical: "Technical", coding: "Coding", system_design: "System design", behavioral: "Behavioural", role: "About the role" };

/** The topics in the order to work through them: what is to learn, then to refresh, then strengths; each most important first. */
export function byStatus(topics: PrepTopic[]): { status: PrepTopic["status"]; topics: PrepTopic[] }[] {
  const order = { high: 0, medium: 1, low: 2 };
  return (["learn", "refresh", "strong"] as const)
    .map((status) => ({ status, topics: topics.filter((t) => t.status === status).sort((a, b) => order[a.priority] - order[b.priority]) }))
    .filter((g) => g.topics.length > 0);
}

/** A lesson or course in the Learning Studio for a topic, if there is one. */
export const lessonFor = (topic: PrepTopic): SkillLink | null => learnLinkFor(topic.topic) ?? (topic.profileSkill ? learnLinkFor(topic.profileSkill) : null);

/** One line on where the person stands: "3 to learn, 2 to refresh, 4 strengths". */
export function standing(topics: PrepTopic[]): string {
  const count = (s: PrepTopic["status"]) => topics.filter((t) => t.status === s).length;
  const parts = [
    count("learn") > 0 ? `${count("learn")} to learn` : "",
    count("refresh") > 0 ? `${count("refresh")} to refresh` : "",
    count("strong") > 0 ? `${count("strong")} ${count("strong") === 1 ? "strength" : "strengths"}` : "",
  ].filter(Boolean);
  return parts.join(", ");
}

/** The whole preparation as plain text, to copy into notes. */
export function asText(prep: InterviewPrep, title: string): string {
  const lines: string[] = [`Interview preparation: ${title}`, ""];
  if (prep.roleFocus) lines.push("WHAT THIS ROLE IS REALLY ABOUT", prep.roleFocus, "");
  if (prep.expectations.length > 0) lines.push("WHAT THEY EXPECT", ...prep.expectations.map((e) => `- ${e.area}: ${e.why}`), "");
  for (const group of byStatus(prep.topics)) {
    lines.push(STATUS_WORDS[group.status].heading.toUpperCase());
    for (const t of group.topics) {
      lines.push(`- ${t.topic} (${PRIORITY_WORDS[t.priority].toLowerCase()})`);
      // Where the topic has been explained, the explanations go in place of the bare points.
      if (t.detail)
        for (const p of t.detail.points)
          lines.push(`    * ${p.point}`, ...p.explanation.split("\n").map((l) => `      ${l}`), ...(p.example ? ["      Example:", ...p.example.split("\n").map((l) => `        ${l}`)] : []));
      else lines.push(...t.whatToKnow.map((w) => `    - ${w}`));
    }
    lines.push("");
  }
  if (prep.questions.length > 0) {
    lines.push("QUESTIONS YOU MAY BE ASKED");
    prep.questions.forEach((q, i) => {
      lines.push(`${i + 1}. ${q.question}`, ...q.goodAnswer.map((g) => `    - ${g}`));
      if (q.answer) lines.push("    Answer:", ...q.answer.answer.split("\n").map((l) => `      ${l}`), ...(q.answer.example ? ["      Example:", ...q.answer.example.split("\n").map((l) => `        ${l}`)] : []));
    });
    lines.push("");
  }
  if (prep.stories.length > 0) lines.push("FROM YOUR OWN WORK, HAVE READY", ...prep.stories.map((s) => `- ${s.fromWork}: ${s.prompt}`), "");
  return lines.join("\n").trimEnd();
}
