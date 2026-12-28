import { POSITION_LIMITS, isWebLink } from "./jobs";

/** One job from the listings service. Everything in it is other people's text: shown as plain text, never as markup. */
export interface JobListing {
  id: string;
  title: string;
  company: string | null;
  location: string | null;
  remote: boolean;
  postedAt: string | null;
  source: string | null;
  applyUrl: string | null;
  description: string;
  employmentType: string | null;
  salary: string | null;
  /** The skills in the person's profile that the listing names. */
  matchedSkills: string[];
  /** How many of those are top strengths in the profile. */
  matchedTopStrengths: number;
  /** True when it was read from the employer's own job board: its address is the employer's own application page. */
  fromEmployer?: boolean;
  /** True when it was added because it means something like the search, not because its title has the words (ADR 0056). Never a score. */
  foundByMeaning?: boolean;
  /** How many recruiters or hiring contacts the employer named on this job (ADR 0051). */
  contacts?: number;
  /** Every site the listing was found on, the main one first. */
  sources: string[];
  /** The groups it belongs to: boards it is on, and the kind of employer. */
  categories: string[];
}

/** The newest kept listings for the person's opening search, for the start page. Asking for it never costs a search. */
export interface JobLatest {
  configured: boolean;
  /** The profile has a role or skills to search by. */
  canSearch: boolean;
  items: JobListing[];
  fetchedAt: string | null;
  searchesLeftToday: number;
  /** How many listings that search found in all. */
  total: number;
}

export interface JobSearch {
  /** False when this copy has no listings service. */
  configured: boolean;
  items: JobListing[];
  /** The listings were kept from an earlier, identical search. */
  fromKept: boolean;
  fetchedAt: string | null;
  searchesLeftToday: number;
  page: number;
  /** The service has results after these. */
  hasMore: boolean;
  /** How many profile skills the listings were compared with. */
  skillsCompared: number;
  /** How many open jobs from employers' own sites fit this search whenever they were posted: more than are shown for a short period. */
  employerJobsOpen?: number;
  /** The kind of job searched for (the one asked for, else the profile's). */
  type?: JobType;
  /** How many of this page's listings fall under each kind; a listing with no stated kind is under "all" only. */
  typeCounts?: Record<JobType, number>;
  /** Why the listings service gave nothing, when only similar roles could be shown (searches used up, address not confirmed). */
  note?: { code: string; text: string } | null;
}

export interface JobSearchDefaults {
  configured: boolean;
  keywords: string | null;
  /** The profile's leading skills, the top strengths first, with commas between them. */
  skillWords: string | null;
  location: string | null;
  searchesLeftToday: number;
  /** How many skills the profile has. */
  skills: number;
  /** New searches an account may make in a day. */
  limit?: number;
  /** The kind of job the person looks for (their profile): the search's starting choice. */
  jobType?: JobType;
}

/** The kind of job: "all" is no preference. */
export type JobType = "all" | "fulltime" | "contract" | "parttime" | "internship";
export const JOB_TYPES: { value: JobType; label: string }[] = [
  { value: "all", label: "All" },
  { value: "fulltime", label: "Full time" },
  { value: "contract", label: "Contract" },
  { value: "parttime", label: "Part time" },
  { value: "internship", label: "Internship" },
];

export interface JobSearchForm {
  /** The job title. */
  keywords: string;
  /** Skills or other words the job should mention, kept apart from the title. */
  skills: string;
  location: string;
  remote: boolean;
  posted: Posted;
  /** Left out, the server uses the profile's choice; "all" asks for every kind. */
  type?: JobType;
}

export type Posted = "all" | "today" | "3days" | "week" | "month";
export const POSTED: { value: Posted; label: string }[] = [
  { value: "all", label: "Any time" },
  { value: "today", label: "Past 24 hours" },
  { value: "3days", label: "Past 3 days" },
  { value: "week", label: "Past week" },
  { value: "month", label: "Past month" },
];

export const SEARCH_LIMITS = { keywords: 120, skills: 120, location: 100, maxPage: 5 };

export type SearchProblems = { keywords?: string; skills?: string; location?: string };

export function searchProblems(form: JobSearchForm): SearchProblems {
  const problems: SearchProblems = {};
  const keywords = form.keywords.trim();
  const skills = form.skills.trim();
  // Either is a search on its own: a title, or the skills a job should mention.
  if (keywords.length < 2 && skills.length < 2) problems.keywords = 'Enter a job title or some skills, for example "data analyst" or "SQL".';
  else if (keywords.length > SEARCH_LIMITS.keywords) problems.keywords = `Keep this to ${SEARCH_LIMITS.keywords} characters. It is now ${keywords.length}.`;
  if (skills.length > SEARCH_LIMITS.skills) problems.skills = `Keep this to ${SEARCH_LIMITS.skills} characters. It is now ${skills.length}.`;
  if (form.location.trim().length > SEARCH_LIMITS.location) problems.location = `Keep this to ${SEARCH_LIMITS.location} characters. It is now ${form.location.trim().length}.`;
  return problems;
}

export function searchQuery(form: JobSearchForm, page = 1): string {
  const q = new URLSearchParams();
  if (form.keywords.trim()) q.set("keywords", form.keywords.trim());
  if (form.skills.trim()) q.set("skills", form.skills.trim());
  if (form.location.trim()) q.set("location", form.location.trim());
  if (form.remote) q.set("remote", "true");
  if (form.posted !== "all") q.set("posted", form.posted);
  if (form.type) q.set("type", form.type);
  if (page > 1) q.set("page", String(page));
  return q.toString();
}

/** "FULLTIME" → "Full time". */
export function employmentLabel(type: string | null): string | null {
  if (!type) return null;
  const known: Record<string, string> = { FULLTIME: "Full time", PARTTIME: "Part time", CONTRACTOR: "Contract", CONTRACT: "Contract", INTERN: "Internship", TEMPORARY: "Temporary" };
  const key = type.replace(/[\s_-]/g, "").toUpperCase();
  return known[key] ?? type.charAt(0).toUpperCase() + type.slice(1).toLowerCase();
}

/** "2 hours ago", "yesterday", "5 days ago", then a date. */
export function postedAgo(iso: string | null, now: Date = new Date()): string | null {
  if (!iso) return null;
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return null;
  // Many listings carry a date and no time, sent as midnight UTC. Counting hours from midnight would invent a
  // time of day ("18 hours ago" for a job posted today), so those are worded by the day.
  if (then % 86_400_000 === 0) {
    const days = Math.max(0, Math.floor(now.getTime() / 86_400_000) - then / 86_400_000);
    if (days === 0) return "today";
    if (days === 1) return "yesterday";
    if (days < 30) return `${days} days ago`;
    return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  }
  const minutes = Math.max(0, Math.round((now.getTime() - then) / 60_000));
  if (minutes < 60) return minutes <= 1 ? "just now" : `${minutes} minutes ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return hours === 1 ? "1 hour ago" : `${hours} hours ago`;
  const days = Math.round(hours / 24);
  if (days === 1) return "yesterday";
  if (days < 30) return `${days} days ago`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

/** What a listing puts into the new-job form, cut to what that form accepts. */
export interface JobHandoff {
  title: string;
  clientName: string;
  description: string;
  /** The posting to apply at, kept with the job so its page can offer it. */
  applyUrl?: string | null;
  /** Where the posting was found, in words. */
  source?: string | null;
}

/** The longest posting address and "where it was found" a job keeps (the server's limits). */
export const POSTING_LIMITS = { applyUrl: 2000, source: 100 };

/** What a job found by meaning says about itself, in plain words; nothing for one found by its title's words. */
export function meaningNote(job: Pick<JobListing, "foundByMeaning">): string | null {
  return job.foundByMeaning === true ? "Similar role" : null;
}

type PostingOf = Partial<Pick<JobListing, "applyUrl" | "source" | "fromEmployer">>;

/**
 * Where to apply for a listing, to keep with the job made from it: its address, only when it is an ordinary
 * web address that fits, and where it was found, in words ("the employer's site" for an employer's own board).
 */
export function postingOf(job: PostingOf): { applyUrl: string | null; source: string | null } {
  const url = job.applyUrl?.trim() ?? "";
  const applyUrl = url && isWebLink(url) && url.length <= POSTING_LIMITS.applyUrl ? url : null;
  const named = job.fromEmployer ? "the employer’s site" : (job.source?.trim() ?? "");
  return { applyUrl, source: applyUrl && named ? named.slice(0, POSTING_LIMITS.source) : null };
}

/** The tabs of the results, in the order shown. "all" is everything that came back. */
export const JOB_TABS = [
  { value: "all", label: "All" },
  { value: "employer", label: "Employers' own sites" },
  { value: "linkedin", label: "LinkedIn" },
  { value: "indeed", label: "Indeed" },
  { value: "dice", label: "Dice" },
  { value: "monster", label: "Monster" },
  { value: "vendor", label: "Prime vendors" },
  { value: "government", label: "State and government" },
  { value: "direct", label: "Direct, full time" },
] as const;
export type JobTab = (typeof JOB_TABS)[number]["value"];

export const inTab = (job: JobListing, tab: JobTab) => tab === "all" || job.categories.includes(tab);

/** How many of the listings each tab holds. */
export const tabCounts = (items: JobListing[]) =>
  Object.fromEntries(JOB_TABS.map((t) => [t.value, items.filter((job) => inTab(job, t.value)).length])) as Record<JobTab, number>;

export type ListingOrder = "recent" | "skills";

/**
 * The listings in the order asked for. "recent": newest first, a listing with no date last. "skills": the ones
 * naming most of the person's skills first, a top strength counting twice. Each falls back on the other, then on the order they came in.
 */
export function sortListings(items: JobListing[], order: ListingOrder): JobListing[] {
  const time = (job: JobListing) => {
    const at = job.postedAt ? Date.parse(job.postedAt) : NaN;
    return Number.isNaN(at) ? -Infinity : at;
  };
  const byTime = (a: JobListing, b: JobListing) => (time(a) === time(b) ? 0 : time(b) > time(a) ? 1 : -1);
  const fit = (job: JobListing) => job.matchedSkills.length + job.matchedTopStrengths;
  const bySkills = (a: JobListing, b: JobListing) => fit(b) - fit(a);
  const ordered = (group: JobListing[]) => [...group].sort((a, b) => (order === "recent" ? byTime(a, b) || bySkills(a, b) : bySkills(a, b) || byTime(a, b)));
  // Exact matches come first in every order. Similar roles follow as a group of their own, in the order the server gave: closest first.
  return [...ordered(items.filter((job) => !job.foundByMeaning)), ...items.filter((job) => job.foundByMeaning)];
}

/** What a page learns about jobs like another: here they are, nothing is close enough (offer a search), or not available (draw nothing). */
export interface SimilarJobs {
  state: "found" | "none" | "unavailable";
  items: Pick<JobListing, "id" | "title" | "company" | "location" | "remote" | "postedAt" | "employmentType" | "salary">[];
}

export const toHandoff = (job: Pick<JobListing, "title" | "company" | "description"> & PostingOf): JobHandoff => ({
  title: job.title.slice(0, POSITION_LIMITS.maxTitle),
  clientName: (job.company ?? "").slice(0, POSITION_LIMITS.maxClient),
  description: job.description.slice(0, POSITION_LIMITS.maxDescription),
  ...postingOf(job),
});

/**
 * The job already kept under My jobs that this listing became, if there is one: the same title and the same
 * employer, however they are capitalised. A kept job does not record which listing it came from, and a title
 * with its employer is what the person themselves would know it by.
 */
export function savedJobFor<T extends { title: string; clientName: string | null }>(job: Pick<JobListing, "title" | "company" | "description">, saved: readonly T[]): T | null {
  const key = (title: string, client: string | null) => `${title.trim().toLowerCase()}|${(client ?? "").trim().toLowerCase()}`;
  const wanted = toHandoff(job);
  return saved.find((p) => key(p.title, p.clientName) === key(wanted.title, wanted.clientName)) ?? null;
}

const HANDOFF_KEY = "careerstudio.job-handoff";

/** Leaves a listing for the Jobs page to pick up. It stays in this browser tab only, and only until it is taken. */
export function leaveHandoff(job: Pick<JobListing, "title" | "company" | "description"> & PostingOf, storage: Pick<Storage, "setItem"> = window.sessionStorage) {
  storage.setItem(HANDOFF_KEY, JSON.stringify(toHandoff(job)));
}

/** Takes the listing left for the Jobs page, once. Anything that is not the expected shape is ignored. */
export function takeHandoff(storage: Pick<Storage, "getItem" | "removeItem"> = window.sessionStorage): JobHandoff | null {
  let raw: string | null;
  try {
    raw = storage.getItem(HANDOFF_KEY);
    storage.removeItem(HANDOFF_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<JobHandoff> | null;
    if (!value || typeof value.title !== "string" || typeof value.description !== "string") return null;
    return {
      title: value.title.slice(0, POSITION_LIMITS.maxTitle),
      clientName: typeof value.clientName === "string" ? value.clientName.slice(0, POSITION_LIMITS.maxClient) : "",
      description: value.description.slice(0, POSITION_LIMITS.maxDescription),
      // What was left in the browser is checked again: only an ordinary web address is ever kept or shown.
      ...postingOf({ applyUrl: typeof value.applyUrl === "string" ? value.applyUrl : null, source: typeof value.source === "string" ? value.source : null }),
    };
  } catch {
    return null;
  }
}

const LISTING_KEY = "careerstudio.job-listing";

/** Keeps the listing that was just opened, so its own page shows it at once. Stays in this browser tab only. */
export function keepListing(job: JobListing, storage: Pick<Storage, "setItem"> = window.sessionStorage) {
  try {
    storage.setItem(LISTING_KEY, JSON.stringify(job));
  } catch {
    // The page then reads it from the latest result instead.
  }
}

/** The listing kept for this id, if it is one and has the expected shape. Not removed: a reload shows it again. */
export function keptListing(id: string, storage: Pick<Storage, "getItem"> = window.sessionStorage): JobListing | null {
  try {
    const value = JSON.parse(storage.getItem(LISTING_KEY) ?? "null") as Partial<JobListing> | null;
    if (!value || value.id !== id || typeof value.title !== "string" || typeof value.description !== "string") return null;
    if (!Array.isArray(value.matchedSkills) || !Array.isArray(value.sources) || !Array.isArray(value.categories)) return null;
    return value as JobListing;
  } catch {
    return null;
  }
}

const ASIDE_KEY = "careerstudio:find-jobs-aside";

/** The listings set aside since the last search, so the results kept for Back leave them out as a new search would. */
export function listingsAside(storage: Pick<Storage, "getItem"> = window.sessionStorage): string[] {
  try {
    const ids = JSON.parse(storage.getItem(ASIDE_KEY) ?? "[]") as unknown;
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/** Notes "Not for me" on a listing (or its undo) for the kept results; `null` starts afresh, after a new search. */
export function noteAside(id: string | null, undo = false, storage: Pick<Storage, "getItem" | "setItem"> = window.sessionStorage) {
  try {
    const rest = id === null ? [] : listingsAside(storage).filter((x) => x !== id);
    storage.setItem(ASIDE_KEY, JSON.stringify(id === null || undo ? rest : [...rest, id]));
  } catch {
    // Not kept: the next search leaves the job out anyway.
  }
}

/** Forgets everything this tab kept: after signing out it belongs to the person who left. */
export function clearTabMemory(storage: Storage | undefined = typeof window === "undefined" ? undefined : window.sessionStorage) {
  try {
    for (const key of Array.from({ length: storage?.length ?? 0 }, (_, i) => storage!.key(i))) if (key?.startsWith("careerstudio")) storage!.removeItem(key);
  } catch {
    // Storage is not allowed here, so nothing was kept.
  }
}

/** How much of a description an opened free-try listing shows before "Read the whole description". */
export const PEEK = 180;

/** The first lines of a description, cut at a word, with an ellipsis; a short one is returned whole. */
export function peek(text: string): string {
  if (text.length <= PEEK) return text;
  const at = text.lastIndexOf(" ", PEEK);
  return `${text.slice(0, at > 0 ? at : PEEK).trimEnd()}…`;
}
