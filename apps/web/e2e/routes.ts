import type { Page } from "@playwright/test";

/**
 * Where things are, in one place (Sprint 04, story 5a). Specs go to a place, or assert they are on one, through this module, so
 * that when a route or a nav label changes the change is made here and not in every spec.
 *
 * - `PATH`: addresses to open (`page.goto(PATH.today)`) or to expect in an `href`.
 * - `AT`: patterns for `expect(page).toHaveURL(AT.today)`.
 * - `openPlace` / `bar`: the main bar, by place name.
 *
 * Old addresses are NOT listed here on purpose: a test of an old address (a redirect, a link in an old email) writes the old
 * address out, so that it is plain that it is the old one.
 */
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
/** A pattern for an address, from its text; `end` is "$" for the whole address or "" for a prefix. */
export const at = (path: string, end = "$") => new RegExp(esc(path) + end);

export const PATH = {
  today: "/today",
  jobs: "/jobs",
  jobsHistory: "/jobs#history",
  jobsEmail: "/jobs#email",
  jobsTailor: "/jobs#tailor",
  findJobs: "/jobs/search",
  /** A found job's own page, by the listing's id. */
  listing: (id: string) => `/jobs/search/${id}`,
  /** One job's page; `part` is a tab or block named in the address (`reply`, `tailor`, `prepare`, ...). */
  job: (id: string, part?: string, query?: string) => `/jobs/${id}${query ? `?${query}` : ""}${part ? `#${part}` : ""}`,
  prepare: "/prepare",
  prepareMine: "/prepare#mine",
  learn: "/prepare/learn",
  learnAt: (rest: string) => `/prepare/learn/${rest}`,
  learnStudio: "/prepare/learn/studio",
  me: "/me",
  people: "/me/people",
  peopleAt: (hash: string) => `/me/people#${hash}`,
  profile: "/me/profile",
  resumes: "/me/resumes",
  resumeNew: "/me/resumes/new",
  resumeEdit: (id: string) => `/me/resumes/${id}/edit`,
  portfolio: "/me/portfolio",
  settings: "/me/account",
  settingsEmail: "/me/email",
  settingsSources: "/me/account#sources",
  appearance: "/me/appearance",
} as const;

const GUID = "[0-9a-f-]{36}";
/** The sign-in page a signed-out visitor is sent to from a place; `next` is the address they wanted. */
const signinNext = (path: string) => new RegExp(`/signin\\?next=${esc(encodeURIComponent(path))}$`);

export const AT = {
  signinNext,
  today: at(PATH.today),
  jobs: at(PATH.jobs),
  jobsEmail: at(PATH.jobsEmail),
  jobsHistory: at(PATH.jobsHistory),
  jobsTailor: at(PATH.jobsTailor),
  findJobs: at(PATH.findJobs),
  prepare: at(PATH.prepare),
  prepareMine: at(PATH.prepareMine),
  learn: at(PATH.learn),
  people: at(PATH.people),
  profile: at(PATH.profile),
  resumes: at(PATH.resumes),
  resumeNew: at(PATH.resumeNew, ""),
  settingsEmail: at(PATH.settingsEmail),
  settingsSources: at(PATH.settingsSources),
  /** Any one job's page (a GUID), optionally with a tail such as `#tailor` or `\\?prepare=1#prepare`. */
  anyJob: (tail = "$") => new RegExp(`${esc(PATH.jobs)}/${GUID}${tail}`),
  /** This job's page, with a tail. */
  job: (id: string, part?: string, query?: string) => new RegExp(`${esc(PATH.job(id, part, query))}$`),
  /** Any resume's editor. */
  anyResume: () => new RegExp(`${esc(PATH.resumes)}/${GUID}/edit$`),
  me: at(PATH.me),
  appearance: at(PATH.appearance),
} as const;

/** The four places of the main bar, and what each is called there. */
export const PLACES = { today: "Today", jobs: "Jobs", prepare: "Prepare", me: "Me" } as const;
export type BarPlace = keyof typeof PLACES;

/** The main bar (desktop: the bar at the side; phone: along the bottom). */
export const bar = (page: Page) => page.getByRole("navigation", { name: "Primary" });

/** One place's link in the main bar. (Desktop: Me is the person's own menu at the right, not a link in the bar.) */
export const barLink = (page: Page, place: BarPlace) => bar(page).getByRole("link", { name: new RegExp(`^${PLACES[place]}\\b`) });

/** The person's own link at the right of the bar on a wide screen (on a phone Me is the fourth place of the bar: `barLink(page, "me")`). */
export const meLink = (page: Page) => page.getByRole("banner").getByRole("button", { name: "Your account" });
/** The account menu that opens under that button (a wide screen); it never navigates. */
export const accountMenu = (page: Page) => page.getByRole("banner").locator(".account-panel");
/** The index of Me (beside the page on a wide screen, the page itself on a phone). */
export const meIndex = (page: Page) => page.getByRole("navigation", { name: "Me" });

/** What a back arrow says when it leads to a place or a page (the words after "Back to "). */
export const BACK = { today: "Today", jobs: "Jobs", findJobs: "Search jobs", prepare: "Prepare", me: "Me", people: "People", resumes: "Resumes", profile: "Profile" } as const;
export const backLink = (page: Page, to: string) => page.getByRole("link", { name: `Back to ${to}` });

/**
 * Things a person goes to by intent. Each is the clicks a person makes from wherever the bar is: a place in the bar, then a part of it.
 * Desktop (the specs' size) is assumed: Me is the person's own link at the right of the bar, and it opens Me with its index beside the page
 * (Sprint 04b, story 4: it used to open a menu of the same things).
 */
export type Intent = "today" | "myJobs" | "findJobs" | "prepare" | "learn" | "people" | "profile" | "resumes" | "portfolio";
export async function openPlace(page: Page, intent: Intent) {
  const viaMe = async (name: string) => {
    await meLink(page).click();
    await accountMenu(page).getByRole("link", { name, exact: true }).click();
  };
  switch (intent) {
    case "today":
      return page.getByRole("banner").getByRole("link", { name: /go to the start page/ }).click();
    case "myJobs":
      return barLink(page, "jobs").click();
    case "findJobs":
      await barLink(page, "jobs").click();
      return page.getByRole("tab", { name: "Search" }).click();
    case "prepare":
      return barLink(page, "prepare").click();
    case "learn":
      await barLink(page, "prepare").click();
      return page.getByRole("navigation", { name: "Prepare" }).getByRole("link", { name: "Learn" }).click();
    case "people":
      return viaMe("People");
    case "profile":
      return viaMe("Profile");
    case "resumes":
      return viaMe("Resumes");
    case "portfolio":
      return viaMe("Portfolio");
  }
}

/**
 * The control a person uses to reach an intent, as a locator (for screens and clicks that are counted). Where reaching it takes two
 * clicks (Find jobs: Jobs, then the Search tab; People: the account menu, then People), this is the last one, and the first is
 * made by `openPlace`.
 */
export function placeLink(page: Page, intent: Intent | "me") {
  switch (intent) {
    case "today":
      return page.getByRole("banner").getByRole("link", { name: /go to the start page/ });
    case "myJobs":
      return barLink(page, "jobs");
    case "prepare":
      return barLink(page, "prepare");
    case "me":
      return meLink(page);
    case "findJobs":
      return page.getByRole("tab", { name: "Search" });
    case "learn":
      return page.getByRole("navigation", { name: "Prepare" }).getByRole("link", { name: "Learn" });
    case "people":
      return meIndex(page).getByRole("link", { name: "People", exact: true });
    case "profile":
      return meIndex(page).getByRole("link", { name: "Profile", exact: true });
    case "resumes":
      return meIndex(page).getByRole("link", { name: "Resumes", exact: true });
    case "portfolio":
      return meIndex(page).getByRole("link", { name: "Portfolio", exact: true });
  }
}

/**
 * The tabs of a job's page (Sprint 04): Job, Resume, Reply (a Note for a job that did not come from an email), People, Prep.
 * `reply` matches either name.
 */
export const JOB_TABS = { job: /^Job\b/, resume: /^Resume\b/, reply: /^(Reply|Note)\b/, people: /^People\b/, prep: /^Prep\b/ } as const;
export type JobTabKey = keyof typeof JOB_TABS;
export const jobTab = (page: Page, key: JobTabKey) => page.getByRole("tablist", { name: "This job" }).getByRole("tab", { name: JOB_TABS[key] });
/** The panel of one tab of a job's page. */
export const jobPanel = (page: Page, key: JobTabKey) => page.getByRole("tabpanel", { name: JOB_TABS[key] });

/** Opens the folded set-up of a job's Resume tab (which resume, how long, extra positions) when it is closed. */
export async function openSetup(page: Page) {
  const setup = page.getByTestId("tailor-setup");
  if ((await setup.getAttribute("open")) === null) await setup.locator("summary").click();
}
