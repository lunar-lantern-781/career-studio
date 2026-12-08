/**
 * What someone without an account may read of a lesson: its first steps, enough to judge it by. The rest of
 * the lesson, its questions and its exercise come with an account. The same idea as the job preview and the
 * interview preparation preview (ADR 0036): a real taste of each thing, then an account to carry on.
 *
 * It is a limit on what the page shows, not a lock: the lessons ship with the application, so someone
 * determined could read them from its files. That is acceptable for free lessons.
 */
export const VISITOR_STEPS = 4;

/** True when this step is beyond what a visitor is shown. */
export const beyondPreview = (visitor: boolean, step: number): boolean => visitor && step > VISITOR_STEPS;
