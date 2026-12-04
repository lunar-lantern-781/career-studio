import type { StepLesson } from "./course";
import { runCode } from "./runCode";

export interface Finding {
  ok: boolean;
  text: string;
}

/**
 * Checks a coding lesson against what its code really does, by running it in the sandbox (see runCode):
 * - each program is run, and what it prints is compared with what the lesson's last step for that program
 *   says it prints;
 * - the exercise's solution must pass its own checks, and its starting code must not.
 * What cannot be checked this way is said so: the values shown for variables at each step, and any program
 * that needs a web page or is meant to stop with an error. Those need a person to read them.
 */
export async function verifyLesson(lesson: StepLesson): Promise<Finding[]> {
  const findings: Finding[] = [];
  const programs = new Map<string, { output: string[]; step: number }>();
  lesson.steps.forEach((s, i) => {
    if (s.code?.output && !s.exercise) programs.set(s.code.code, { output: s.code.output, step: i + 1 });
  });
  for (const [code, said] of programs) {
    const run = await runCode(code, { tests: [], settleMs: 600 });
    const same = run.output.length === said.output.length && run.output.every((line, i) => line === said.output[i]);
    const name = `The program shown up to step ${said.step}`;
    if (same && !run.error) findings.push({ ok: true, text: `${name} prints what the lesson says: ${said.output.join(", ") || "nothing"}.` });
    else if (run.error)
      findings.push({ ok: false, text: `${name} stopped with “${run.error}” when run here. If it is meant to (an error on purpose, or code for a web page), read that step yourself.` });
    else findings.push({ ok: false, text: `${name} prints ${run.output.join(", ") || "nothing"} when run, but the lesson says ${said.output.join(", ") || "nothing"}.` });
  }
  for (const [i, step] of lesson.steps.entries()) {
    if (!step.exercise) continue;
    const solved = await runCode(step.exercise.solution, step.exercise);
    findings.push(solved.passed ? { ok: true, text: `Step ${i + 1}: the exercise’s solution passes its checks.` } : { ok: false, text: `Step ${i + 1}: the exercise’s own solution does not pass its checks${solved.error ? ` (${solved.error})` : ""}.` });
    const start = await runCode(step.exercise.starter, step.exercise);
    findings.push(!start.passed ? { ok: true, text: `Step ${i + 1}: the starting code does not pass yet, as it should not.` } : { ok: false, text: `Step ${i + 1}: the starting code already passes, so there is nothing to do.` });
  }
  if (lesson.steps.some((s) => s.code)) findings.push({ ok: true, text: "Not checked by running: the values shown for variables and the call stack at each step. Step through the preview and read them." });
  else findings.push({ ok: true, text: "A lesson drawn as a system has nothing to run. Read it through in the preview." });
  return findings;
}
