import { COURSES } from "./course";
import { lessonPath, lessonsIn } from "./catalog";
import type { LessonInfo } from "./course";

/**
 * From a skill's name to the place in Learn that teaches it, when there is one. Used to make a skill in the
 * profile a link. A skill with nothing written for it yet gets no link, rather than one that leads nowhere
 * useful; it becomes a link by itself the day a lesson or course names it here.
 *
 * A lesson is preferred to a course: "Closures" goes to the closures lesson, "JavaScript" to the course.
 */
const LESSON_SKILLS: Record<string, string[]> = {
  "what-happens-when-you-open-a-page": ["http", "https", "dns", "http protocol", "web fundamentals", "networking"],
  "one-server-is-not-enough": ["scalability", "scaling", "horizontal scaling", "vertical scaling"],
  "load-balancing": ["load balancing", "load balancer", "load balancers", "nginx", "yarp", "application load balancer", "alb"],
  caching: ["caching", "cache", "redis", "memcached", "distributed caching", "azure cache for redis", "elasticache"],
  "api-gateway": ["api gateway", "api management", "azure api management", "aws api gateway", "apim", "rate limiting", "kong"],
  "surviving-a-failure-on-aws": ["high availability", "aws", "amazon web services", "ec2", "amazon ec2", "auto scaling", "aws auto scaling", "availability zones", "disaster recovery", "rds", "amazon rds"],
  "js-values-and-references": ["immutability", "immutable data"],
  "js-closures": ["closures", "closure", "scope"],
  "js-event-loop": ["event loop", "asynchronous programming", "async programming", "async/await", "promises", "asynchronous javascript"],
  "ts-generics": ["generics", "generic programming"],
  "cs-linq": ["linq", "language integrated query"],
  "cs-async-await": ["task parallel library", "tpl", "asynchronous c#"],
  "cs-di-lifetimes": ["dependency injection", "di", "inversion of control", "ioc"],
  "pm-scope-time-cost": ["scope management", "triple constraint", "change control", "scope"],
  "pm-work-breakdown": ["work breakdown structure", "wbs", "estimation", "estimating", "project planning", "planning"],
  "pm-critical-path": ["critical path", "critical path method", "cpm", "scheduling", "project scheduling", "ms project", "microsoft project"],
  "pm-risk": ["risk management", "risk", "risk assessment", "risk register"],
  "pm-stakeholders": ["stakeholder management", "stakeholder engagement", "stakeholders", "raci", "communication planning", "stakeholder communication"],
  "dsa-binary-search": ["binary search", "searching algorithms"],
  "dsa-bubble-sort": ["sorting", "sorting algorithms", "bubble sort"],
  "dsa-stacks": ["stacks", "stack"],
  "dsa-queues": ["queues", "queue", "breadth-first search", "bfs"],
  "dsa-linked-lists": ["linked lists", "linked list"],
  "dsa-recursion": ["recursion", "recursive algorithms", "call stack"],
  "dsa-reverse-linked-list": ["reverse a linked list", "reversing a linked list"],
  "dsa-binary-search-tree": ["trees", "binary trees", "binary search tree", "binary search trees", "bst"],
  "ts-unions-and-narrowing": ["union types", "type narrowing", "discriminated unions"],
};

const COURSE_SKILLS: Record<string, string[]> = {
  "system-design": ["system design", "systems design", "software architecture", "architecture", "distributed systems", "microservices", "cloud architecture", "solution architecture"],
  javascript: ["javascript", "js", "ecmascript", "es6", "es2015", "vanilla javascript", "node.js", "nodejs", "node", "jquery"],
  typescript: ["typescript", "ts"],
  "project-management": ["project management", "program management", "programme management", "pmp", "prince2", "delivery management", "project delivery", "pmo", "project coordination"],
  dsa: ["data structures", "algorithms", "data structures and algorithms", "dsa", "data structures & algorithms", "problem solving"],
  csharp: ["c#", "c sharp", "csharp", ".net", "dotnet", ".net core", ".net framework", "microsoft .net framework"],
};

/** A name as it is compared: lower case, punctuation and spacing evened out, a version on the end dropped ("ES6" stays, "Angular 17" → "angular"). */
export function normalizeSkill(name: string): string {
  return name
    .toLowerCase()
    .replace(/[()]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\s+v?\d+(\.\d+)*\+?$/, "");
}

export interface SkillLink {
  href: string;
  /** What it leads to, for the link's label: "Lesson: Load balancing" or "Course: JavaScript". */
  label: string;
}

/** Where to learn about a skill, or nothing when no lesson or course covers it yet. */
export function learnLinkFor(skillName: string): SkillLink | null {
  const skill = normalizeSkill(skillName);
  if (skill.length === 0) return null;
  const lessons: LessonInfo[] = COURSES.flatMap((c) => lessonsIn(c.key));
  for (const lesson of lessons) if (LESSON_SKILLS[lesson.slug]?.includes(skill)) return { href: lessonPath(lesson), label: `Lesson: ${lesson.title}` };
  for (const course of COURSES)
    if (lessonsIn(course.key).length > 0 && (COURSE_SKILLS[course.key]?.includes(skill) || normalizeSkill(course.title) === skill))
      return { href: `/prepare/learn/${course.key}`, label: `Course: ${course.title}` };
  return null;
}

/** Every lesson and course named above exists: a rename must not leave a link pointing at nothing. */
export const skillLinkTargets = () => ({ lessons: Object.keys(LESSON_SKILLS), courses: Object.keys(COURSE_SKILLS) });
