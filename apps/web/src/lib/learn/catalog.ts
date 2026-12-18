import { COURSES, MODULES, type LessonInfo, type ModuleKey } from "./course";
import { LESSON_INDEX } from "./lessonIndex";

/**
 * Finding one's way round the courses. Everything here works from the small index of lessons (what a list
 * needs: a title, a summary, how long), not from the lessons themselves, so a page that lists lessons does not
 * download them. The same helpers take whole lessons where a caller has them (the tests do).
 */
type Ref = { slug: string; module: ModuleKey };

export const findCourse = (key: string) => COURSES.find((c) => c.key === key);

/** The course a lesson belongs to: the one that has its module. */
export const courseOf = (lesson: Pick<Ref, "module">) => COURSES.find((c) => c.modules.includes(lesson.module))!;

/**
 * A course's lessons in the order they are taken: module by module. `all` is every lesson there is; it
 * defaults to the ones that ship with the application, and the pages pass those plus the written ones.
 */
export function lessonsIn(courseKey: string): LessonInfo[];
export function lessonsIn<T extends Ref>(courseKey: string, all: T[]): T[];
export function lessonsIn(courseKey: string, all: Ref[] = LESSON_INDEX): Ref[] {
  const modules = findCourse(courseKey)?.modules ?? [];
  return modules.flatMap((m) => all.filter((l) => l.module === m));
}

/** A lesson by its course and its own name; nothing when either is wrong, or the lesson is in another course. */
export function findLesson(courseKey: string, slug: string): LessonInfo | undefined;
export function findLesson<T extends Ref>(courseKey: string, slug: string, all: T[]): T | undefined;
export function findLesson(courseKey: string, slug: string, all: Ref[] = LESSON_INDEX): Ref | undefined {
  return lessonsIn(courseKey, all).find((l) => l.slug === slug);
}

export const lessonPath = (lesson: Ref) => `/prepare/learn/${courseOf(lesson).key}/${lesson.slug}`;

/** The lesson before and after, within its course. */
export function neighbours(lesson: Ref): { previous?: LessonInfo; next?: LessonInfo };
export function neighbours<T extends Ref>(lesson: Ref, all: T[]): { previous?: T; next?: T };
export function neighbours(lesson: Ref, all: Ref[] = LESSON_INDEX): { previous?: Ref; next?: Ref } {
  const inCourse = lessonsIn(courseOf(lesson).key, all);
  const at = inCourse.findIndex((l) => l.slug === lesson.slug);
  return at < 0 ? {} : { previous: inCourse[at - 1], next: inCourse[at + 1] };
}

type ModuleWith<T> = { key: ModuleKey; title: string; about: string; coming: readonly string[]; lessons: T[] };
/** A course's modules in order, each with the lessons it has now and the ones still to come. */
export function modulesIn(courseKey: string): ModuleWith<LessonInfo>[];
export function modulesIn<T extends Ref>(courseKey: string, all: T[]): ModuleWith<T>[];
export function modulesIn(courseKey: string, all: Ref[] = LESSON_INDEX): ModuleWith<Ref>[] {
  const modules = findCourse(courseKey)?.modules ?? [];
  return MODULES.filter((m) => modules.includes(m.key)).map((m) => ({ ...m, lessons: all.filter((l) => l.module === m.key) }));
}
