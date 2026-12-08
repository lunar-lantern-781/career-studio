import { COURSES, MODULES, type ModuleKey, type StepLesson } from "./course";
import { asyncAwait } from "./cs/asyncAwait";
import { asyncExceptions } from "./cs/asyncExceptions";
import { cancellation } from "./cs/cancellation";
import { diLifetimes } from "./cs/diLifetimes";
import { joins } from "./cs/joins";
import { patternMatching } from "./cs/patternMatching";
import { dictionaries } from "./cs/dictionaries";
import { groupBy } from "./cs/groupBy";
import { nullableReferences } from "./cs/nullableReferences";
import { records } from "./cs/records";
import { linq } from "./cs/linq";
import { valueAndReferenceTypes } from "./cs/valueAndReferenceTypes";
import { binarySearch } from "./dsa/binarySearch";
import { bubbleSort } from "./dsa/bubbleSort";
import { linkedLists } from "./dsa/linkedLists";
import { queues } from "./dsa/queues";
import { recursion } from "./dsa/recursion";
import { reverseList } from "./dsa/reverseList";
import { searchTree } from "./dsa/searchTree";
import { stacks } from "./dsa/stacks";
import { twoPointers } from "./dsa/twoPointers";
import { closures } from "./js/closures";
import { eventLoop } from "./js/eventLoop";
import { valuesAndReferences } from "./js/valuesAndReferences";
import { criticalPath } from "./pm/criticalPath";
import { risk } from "./pm/risk";
import { stakeholders } from "./pm/stakeholders";
import { tripleConstraint } from "./pm/tripleConstraint";
import { workBreakdown } from "./pm/workBreakdown";
import { apiGatewaySteps } from "./steps/apiGatewaySteps";
import { cachingSteps } from "./steps/cachingSteps";
import { loadBalancingSteps } from "./steps/loadBalancingSteps";
import { requestPath } from "./steps/requestPath";
import { generics } from "./ts/generics";
import { typesCatchMistakes } from "./ts/typesCatchMistakes";
import { unionsAndNarrowing } from "./ts/unionsAndNarrowing";
import { scaleUpOrOut } from "./steps/scaleUpOrOut";
import { survivingFailure } from "./steps/survivingFailure";

/** Every lesson that can be opened, in the order they are best taken. */
export const LESSONS: StepLesson[] = [requestPath, scaleUpOrOut, loadBalancingSteps, cachingSteps, apiGatewaySteps, survivingFailure, valuesAndReferences, closures, eventLoop, typesCatchMistakes, unionsAndNarrowing, generics, valueAndReferenceTypes, nullableReferences, records, patternMatching, linq, dictionaries, groupBy, joins, asyncAwait, asyncExceptions, cancellation, diLifetimes, binarySearch, twoPointers, bubbleSort, stacks, queues, linkedLists, reverseList, recursion, searchTree, tripleConstraint, workBreakdown, criticalPath, risk, stakeholders];

export const findCourse = (key: string) => COURSES.find((c) => c.key === key);

/** The course a lesson belongs to: the one that has its module. */
export const courseOf = (lesson: StepLesson) => COURSES.find((c) => c.modules.includes(lesson.module))!;

/**
 * A course's lessons in the order they are taken: module by module. `all` is every lesson there is; it
 * defaults to the ones that ship with the application, and the pages pass those plus the written ones.
 */
export const lessonsIn = (courseKey: string, all: StepLesson[] = LESSONS): StepLesson[] => {
  const modules = findCourse(courseKey)?.modules ?? [];
  return modules.flatMap((m) => all.filter((l) => l.module === m));
};

/** A lesson by its course and its own name; nothing when either is wrong, or the lesson is in another course. */
export const findLesson = (courseKey: string, slug: string, all: StepLesson[] = LESSONS): StepLesson | undefined => lessonsIn(courseKey, all).find((l) => l.slug === slug);

export const lessonPath = (lesson: StepLesson) => `/learn/${courseOf(lesson).key}/${lesson.slug}`;

/** The lesson before and after, within its course. */
export function neighbours(lesson: StepLesson, all: StepLesson[] = LESSONS): { previous?: StepLesson; next?: StepLesson } {
  const inCourse = lessonsIn(courseOf(lesson).key, all);
  const at = inCourse.indexOf(lesson);
  return { previous: inCourse[at - 1], next: inCourse[at + 1] };
}

/** A course's modules in order, each with the lessons it has now and the ones still to come. */
export const modulesIn = (courseKey: string, all: StepLesson[] = LESSONS): { key: ModuleKey; title: string; about: string; coming: readonly string[]; lessons: StepLesson[] }[] => {
  const modules = findCourse(courseKey)?.modules ?? [];
  return MODULES.filter((m) => modules.includes(m.key)).map((m) => ({ ...m, lessons: all.filter((l) => l.module === m.key) }));
};
