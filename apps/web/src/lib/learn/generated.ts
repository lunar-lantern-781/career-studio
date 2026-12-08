import { MODULES, stepLessonProblems, type StepLesson } from "./course";

/** A lesson written by AI, as the server keeps it. `lesson` is whatever was stored: it is checked again here before use. */
export interface GeneratedLesson {
  id: string;
  slug: string;
  course: string;
  module: string;
  title: string;
  status: "draft" | "published";
  model: string | null;
  createdAt: string;
  lesson: unknown;
}

/**
 * The stored lesson as one the pages can show, or the reasons it cannot be. The server checked it when it was
 * written; it is checked again because the pages draw whatever this returns, and because the two checks must
 * agree before a lesson is trusted. A written lesson may not name a hand-built playground or a module that
 * does not exist, and its address name must be the one it was stored under.
 */
export function readLesson(item: GeneratedLesson, takenSlugs: ReadonlySet<string>): { lesson: StepLesson; problems: [] } | { lesson: null; problems: string[] } {
  const raw = item.lesson as Partial<StepLesson> | null;
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.steps) || !Array.isArray(raw.quiz) || !Array.isArray(raw.learn))
    return { lesson: null, problems: ["what was stored is not a lesson"] };
  const lesson = raw as StepLesson;
  const problems: string[] = [];
  try {
    problems.push(...stepLessonProblems(lesson));
    if (lesson.steps.some((s) => s.simulation)) problems.push("a written lesson cannot use a playground");
  } catch {
    problems.push("the lesson is not in the expected shape");
  }
  if (lesson.slug !== item.slug || lesson.module !== item.module) problems.push("the lesson does not match where it was stored");
  if (!MODULES.some((m) => m.key === item.module)) problems.push("its module does not exist");
  if (takenSlugs.has(item.slug)) problems.push("another lesson already has this address");
  return problems.length > 0 ? { lesson: null, problems } : { lesson, problems: [] };
}
