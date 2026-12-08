/**
 * A lesson is structured data, never free-form markup or code to run: the page renders it with components
 * that are written and tested once. That is what lets lessons be checked before they are shown, stored and
 * reused, and (later) written by AI into this same shape without AI ever producing interface code.
 *
 * Every lesson has the same ten parts, in this order (the specification's standard structure).
 */
export type SimulationType = "load_balancer" | "api_gateway" | "ha_architecture" | "algo_binary_search" | "algo_pair_sum" | "algo_bubble_sort" | "algo_brackets" | "algo_bst" | "algo_level_order" | "algo_linked_list" | "algo_reverse_list" | "algo_recursion";

export interface Lesson {
  slug: string;
  title: string;
  category: CategoryKey;
  summary: string;
  minutes: number;
  /** 1. Why this exists: the real problem. */
  problem: string[];
  /** 2. A plain explanation. */
  explanation: string[];
  /** 3. The parts in the picture and what each is for. */
  components: { name: string; role: string }[];
  /** 4. How a request moves through them, step by step. */
  workflow: string[];
  /** 5. The simulation, and things to try in it. */
  simulation: SimulationType;
  experiments: { try: string; notice: string }[];
  /** What the simulation leaves out, so the model is not mistaken for the real thing. */
  simplifications: string[];
  /** 6. Building a working example. */
  handsOn: { goal: string; steps: string[]; code?: { language: string; caption: string; text: string }; cleanup?: string[] };
  /** 7. What goes wrong in production, and what to do. */
  failures: { scenario: string; symptom: string; recovery: string }[];
  /** 8. When not to use it, and what else there is. */
  tradeoffs: { point: string; detail: string }[];
  /** 9. Checking understanding. */
  quiz: { question: string; options: string[]; answer: number; why: string }[];
  /** 10. Interview practice: the question, and what a good answer covers. */
  interview: { question: string; covers: string[] }[];
}

export const CATEGORIES = [
  { key: "aws", title: "AWS Cloud Architecture", topics: ["EC2", "S3", "VPC", "Lambda", "ECS", "IAM"] },
  { key: "azure", title: "Azure Cloud Architecture", topics: ["App Service", "Functions", "Service Bus"] },
  { key: "system-design", title: "System Design", topics: ["Scalability", "Availability", "Distributed systems"] },
  { key: "api", title: "API Architecture", topics: ["API Gateway", "REST", "Rate limiting"] },
  { key: "backend", title: "Backend Engineering", topics: [".NET", "Concurrency", "Background processing"] },
  { key: "database", title: "Database Engineering", topics: ["Replication", "Sharding", "Indexing", "Transactions"] },
  { key: "microservices", title: "Microservices", topics: ["Saga", "Messaging", "Service discovery"] },
  { key: "devops", title: "DevOps and Infrastructure", topics: ["Docker", "Kubernetes", "Terraform", "CI/CD"] },
  { key: "algorithms", title: "Data Structures and Algorithms", topics: ["Trees", "Graphs", "Sorting", "Dynamic programming"] },
  { key: "security", title: "Application Security", topics: ["OAuth", "JWT", "IAM", "Networking"] },
] as const;
export type CategoryKey = (typeof CATEGORIES)[number]["key"];

/** The ten parts, as headings. */
export const LESSON_STEPS = [
  "The real-world problem",
  "A simple explanation",
  "The architecture",
  "How a request moves",
  "Try it: interactive simulation",
  "Build it yourself",
  "When it fails in production",
  "Trade-offs and alternatives",
  "Check your understanding",
  "Interview practice",
] as const;

/** What is wrong with a lesson's data; empty when it can be shown. Run on every lesson in the tests, and on anything AI writes later. */
export function lessonProblems(lesson: Lesson): string[] {
  const problems: string[] = [];
  const need = (ok: boolean, what: string) => void (ok || problems.push(what));
  need(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(lesson.slug), "slug must be lower-case words joined by hyphens");
  need(lesson.title.trim().length > 0 && lesson.summary.trim().length > 0, "title and summary are required");
  need(CATEGORIES.some((c) => c.key === lesson.category), "unknown category");
  need(lesson.minutes > 0 && lesson.minutes <= 240, "minutes must be between 1 and 240");
  need(lesson.problem.length > 0 && lesson.explanation.length > 0, "the problem and the explanation are required");
  need(lesson.components.length >= 2, "at least two components");
  need(lesson.workflow.length >= 2, "at least two workflow steps");
  need(lesson.experiments.length >= 2, "at least two things to try");
  need(lesson.simplifications.length >= 1, "say what the simulation leaves out");
  need(lesson.handsOn.steps.length >= 2, "at least two hands-on steps");
  need(lesson.failures.length >= 2, "at least two failure scenarios");
  need(lesson.tradeoffs.length >= 2, "at least two trade-offs");
  need(lesson.quiz.length >= 3, "at least three quiz questions");
  lesson.quiz.forEach((q, i) => {
    need(q.options.length >= 2 && q.options.length <= 5, `quiz ${i + 1}: two to five options`);
    need(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length, `quiz ${i + 1}: the answer must be one of the options`);
    need(new Set(q.options).size === q.options.length, `quiz ${i + 1}: options must differ`);
    need(q.why.trim().length > 0, `quiz ${i + 1}: say why`);
  });
  need(lesson.quiz.length < 3 || new Set(lesson.quiz.map((q) => q.answer)).size > 1, "the right answers must not all be in the same position");
  need(lesson.interview.length >= 2 && lesson.interview.every((q) => q.covers.length >= 2), "at least two interview questions, each with what an answer covers");
  return problems;
}
