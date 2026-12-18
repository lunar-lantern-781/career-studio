import { COURSES, type Audience } from "./course";
import { learnLinkFor } from "./skillLinks";

/**
 * Who someone is, for the purpose of choosing what to show them first: worked out from their profile, in the
 * browser, from the role they are aiming for, the job they have, and their skills. It only ever orders and
 * recommends; nothing is hidden from anyone, and with nothing to go on everything is shown alike.
 */
export interface ProfileForAudience {
  currentTitle?: string | null;
  targetRole?: string | null;
  skills?: { name: string }[];
}

// Checked in this order: "Technical project manager" is a project manager, not a developer.
const TITLES: [Audience, RegExp][] = [
  ["project", /\b(project|program(me)?|delivery|portfolio|release|product|engagement)\s+(manager|lead|director|owner|coordinator|co-ordinator|administrator|analyst)\b|\bscrum\s*master\b|\bpmo\b|\bproduct owner\b|\bagile coach\b|\bproject management\b/i],
  ["developer", /\b(developer|programmer|engineer|architect|devops|sre|coder)\b|\bsoftware\b|\bfull[\s-]?stack\b|\b(back|front)[\s-]?end\b|\bweb\s?master\b|\b(qa|test)\s+(engineer|analyst|automation)\b|\btester\b/i],
];

const fromTitle = (title: string | null | undefined): Audience | null => {
  const text = (title ?? "").trim();
  if (text.length === 0) return null;
  return TITLES.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
};

/**
 * The role being aimed for says most, then the job held now, then the skills: someone with two or more skills
 * that one audience's courses teach is taken to be of that audience. Null when the profile does not say.
 */
export function audienceOf(profile: ProfileForAudience | null | undefined): Audience | null {
  if (!profile) return null;
  const titled = fromTitle(profile.targetRole) ?? fromTitle(profile.currentTitle);
  if (titled) return titled;
  const counts = new Map<Audience, number>();
  for (const skill of profile.skills ?? []) {
    const link = learnLinkFor(skill.name);
    const course = link && COURSES.find((c) => link.href === `/prepare/learn/${c.key}` || link.href.startsWith(`/prepare/learn/${c.key}/`));
    for (const audience of course?.audience ?? []) counts.set(audience, (counts.get(audience) ?? 0) + 1);
  }
  const best = [...counts.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1])[0];
  return best?.[0] ?? null;
}

/** Courses in two lists: those for this audience, and the rest. With no audience, all of them are "for you". */
export function coursesFor<T extends { audience: Audience[] }>(courses: T[], audience: Audience | null): { forYou: T[]; others: T[] } {
  if (!audience) return { forYou: courses, others: [] };
  const forYou = courses.filter((c) => c.audience.includes(audience));
  // A role nothing is written for yet: say so (the page does) and show everything, not an empty page.
  return forYou.length === 0 ? { forYou: [], others: courses } : { forYou, others: courses.filter((c) => !c.audience.includes(audience)) };
}
