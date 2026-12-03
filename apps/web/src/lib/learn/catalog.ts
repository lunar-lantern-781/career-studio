import { COURSES, MODULES, type ModuleKey, type StepLesson } from "./course";
import { closures } from "./js/closures";
import { eventLoop } from "./js/eventLoop";
import { valuesAndReferences } from "./js/valuesAndReferences";
import { apiGatewaySteps } from "./steps/apiGatewaySteps";
import { cachingSteps } from "./steps/cachingSteps";
import { loadBalancingSteps } from "./steps/loadBalancingSteps";
import { requestPath } from "./steps/requestPath";
import { scaleUpOrOut } from "./steps/scaleUpOrOut";
import { survivingFailure } from "./steps/survivingFailure";

/** Every lesson that can be opened, in the order they are best taken. */
export const LESSONS: StepLesson[] = [requestPath, scaleUpOrOut, loadBalancingSteps, cachingSteps, apiGatewaySteps, survivingFailure, valuesAndReferences, closures, eventLoop];

export const findCourse = (key: string) => COURSES.find((c) => c.key === key);

/** The course a lesson belongs to: the one that has its module. */
export const courseOf = (lesson: StepLesson) => COURSES.find((c) => c.modules.includes(lesson.module))!;

export const lessonsIn = (courseKey: string): StepLesson[] => {
  const modules = findCourse(courseKey)?.modules ?? [];
  return LESSONS.filter((l) => modules.includes(l.module));
};

/** A lesson by its course and its own name; nothing when either is wrong, or the lesson is in another course. */
export const findLesson = (courseKey: string, slug: string): StepLesson | undefined => lessonsIn(courseKey).find((l) => l.slug === slug);

export const lessonPath = (lesson: StepLesson) => `/learn/${courseOf(lesson).key}/${lesson.slug}`;

/** The lesson before and after, within its course. */
export function neighbours(lesson: StepLesson): { previous?: StepLesson; next?: StepLesson } {
  const all = lessonsIn(courseOf(lesson).key);
  const at = all.indexOf(lesson);
  return { previous: all[at - 1], next: all[at + 1] };
}

/** A course's modules in order, each with the lessons it has now and the ones still to come. */
export const modulesIn = (courseKey: string): { key: ModuleKey; title: string; about: string; coming: readonly string[]; lessons: StepLesson[] }[] => {
  const modules = findCourse(courseKey)?.modules ?? [];
  return MODULES.filter((m) => modules.includes(m.key)).map((m) => ({ ...m, lessons: LESSONS.filter((l) => l.module === m.key) }));
};
