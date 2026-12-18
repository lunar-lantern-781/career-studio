import { audienceOf } from "./audience";
import { courseOf, lessonPath, lessonsIn } from "./catalog";
import { COURSES, MODULES, type LessonInfo } from "./course";
import { LESSON_INDEX as LESSONS } from "./lessonIndex";
import { learnLinkFor } from "./skillLinks";

/**
 * Finding something to learn from a few typed words: a role ("project manager"), a skill ("C#"), or a topic
 * ("binary search"). It looks only at what ships with the application, in the browser: nothing is sent
 * anywhere, so a visitor can search before they have an account.
 */
export interface LearnHit {
  href: string;
  title: string;
  /** "Course" or the course a lesson belongs to. */
  kind: string;
  about: string;
  minutes: number | null;
}

const words = (text: string) => text.toLowerCase().split(/[^a-z0-9#+.]+/).filter((w) => w.length >= 2);
// Words that say nothing about what someone wants to learn.
const NOISE = new Set(["the", "and", "for", "with", "how", "to", "of", "in", "a", "an", "learn", "learning", "course", "courses", "lesson", "lessons", "senior", "junior", "lead", "about"]);

const lessonHit = (lesson: LessonInfo): LearnHit => ({ href: lessonPath(lesson), title: lesson.title, kind: courseOf(lesson).title, about: lesson.summary, minutes: lesson.minutes });

export function searchLearning(query: string, most = 6): { courses: LearnHit[]; lessons: LearnHit[] } {
  const typed = query.trim();
  const terms = words(typed).filter((w) => !NOISE.has(w));
  if (terms.length === 0) return { courses: [], lessons: [] };

  const open = COURSES.filter((c) => lessonsIn(c.key).length > 0);
  const courseScore = new Map<string, number>();
  const lessonScore = new Map<string, number>();
  const bump = (map: Map<string, number>, key: string, by: number) => map.set(key, (map.get(key) ?? 0) + by);

  // What they typed names a skill, or a line of work, that a lesson or course is for.
  const named = learnLinkFor(typed);
  if (named) {
    const lesson = LESSONS.find((l) => lessonPath(l) === named.href);
    if (lesson) bump(lessonScore, lesson.slug, 10);
    else for (const c of open) if (named.href === `/prepare/learn/${c.key}`) bump(courseScore, c.key, 10);
  }
  const audience = audienceOf({ currentTitle: typed });
  if (audience) for (const c of open) if (c.audience.includes(audience)) bump(courseScore, c.key, 6);

  // The words themselves, in titles first, then in what a lesson or course is about.
  const has = (text: string, term: string) => words(text).some((w) => w === term || (term.length >= 4 && w.startsWith(term)));
  for (const term of terms) {
    for (const c of open) {
      if (has(c.title, term)) bump(courseScore, c.key, 4);
      else if (has(c.about, term)) bump(courseScore, c.key, 1);
    }
    for (const lesson of LESSONS) {
      const module = MODULES.find((m) => m.key === lesson.module);
      if (has(lesson.title, term)) bump(lessonScore, lesson.slug, 4);
      else if (has(lesson.summary, term) || (module && has(module.title, term))) bump(lessonScore, lesson.slug, 2);
      else if (lesson.goals.some((g) => has(g, term))) bump(lessonScore, lesson.slug, 1);
    }
  }

  const courses = open.filter((c) => (courseScore.get(c.key) ?? 0) >= 4).sort((a, b) => courseScore.get(b.key)! - courseScore.get(a.key)!)
    .map((c) => ({ href: `/prepare/learn/${c.key}`, title: c.title, kind: "Course", about: c.about, minutes: lessonsIn(c.key).reduce((sum, l) => sum + l.minutes, 0) }));
  let lessons = LESSONS.filter((l) => (lessonScore.get(l.slug) ?? 0) >= 2).sort((a, b) => lessonScore.get(b.slug)! - lessonScore.get(a.slug)!);
  // A line of work has few words in common with its lessons ("project manager"): where its course starts is added,
  // so there are always a few lessons to open.
  if (lessons.length < 3 && courses.length > 0)
    lessons = [...lessons, ...lessonsIn(courses[0]!.href.split("/").pop()!).filter((l) => !lessons.includes(l))].slice(0, Math.max(3, lessons.length));
  return { courses: courses.slice(0, 3), lessons: lessons.slice(0, most).map(lessonHit) };
}
