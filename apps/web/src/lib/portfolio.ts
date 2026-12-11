/** A person's portfolio page (ADR 0042): what it holds, and small helpers for editing and showing it. */

export interface PortfolioLink {
  label: string;
  url: string;
}
export interface PortfolioProject {
  name: string;
  description: string;
  url: string;
  technologies: string[];
  shown: boolean;
}
export interface PortfolioExperience {
  title: string;
  organisation: string;
  period: string;
  summary: string;
  points: string[];
  shown: boolean;
}
export interface PortfolioEducation {
  qualification: string;
  institution: string;
  period: string;
  shown: boolean;
}
export interface PortfolioContent {
  name: string;
  headline: string;
  location: string;
  about: string;
  /** Shown on the page only when `showEmail` is true. */
  email: string;
  showEmail: boolean;
  links: PortfolioLink[];
  skills: string[];
  projects: PortfolioProject[];
  experience: PortfolioExperience[];
  education: PortfolioEducation[];
}

export type PortfolioDesign = "classic" | "modern" | "minimal" | "interactive";
export const DESIGN_LABELS: Record<PortfolioDesign, { name: string; note: string }> = {
  modern: { name: "Modern", note: "A coloured band at the top, projects as cards." },
  classic: { name: "Classic", note: "Centred name, serif headings, like a printed page." },
  minimal: { name: "Minimal", note: "Plain and quiet: text first, hardly any decoration." },
  interactive: { name: "Interactive", note: "A website of its own: your name fills the first screen, sections glide in, and the page follows the cursor." },
};

export interface Portfolio {
  /** False until it has been saved once. */
  exists: boolean;
  /** True when this is a suggestion made from the resume and nothing is saved yet. */
  fromResume: boolean;
  slug: string;
  design: PortfolioDesign;
  published: boolean;
  searchable: boolean;
  content: PortfolioContent;
  /** The path of the public page. */
  url: string | null;
  updatedAt: string | null;
  publishedAt: string | null;
  designs: PortfolioDesign[];
}

/** What anyone may see of a published portfolio. */
export interface PublicPortfolio {
  slug: string;
  design: PortfolioDesign;
  searchable: boolean;
  content: PortfolioContent;
  updatedAt: string;
}

export const PORTFOLIO_LIMITS = {
  slugMin: 3, slugMax: 40, name: 100, headline: 160, location: 100, about: 1500, email: 254, links: 6, label: 40, url: 300,
  skills: 40, projects: 12, experience: 12, education: 6, title: 120, period: 60, summary: 600, points: 6, point: 300, technologies: 10,
} as const;

/** The same rule as the server's, so a mistake is said before saving: small letters, digits, hyphens. */
export function slugProblem(slug: string): string | null {
  const s = slug.trim();
  if (s.length < PORTFOLIO_LIMITS.slugMin || s.length > PORTFOLIO_LIMITS.slugMax) return `Use ${PORTFOLIO_LIMITS.slugMin} to ${PORTFOLIO_LIMITS.slugMax} characters.`;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s)) return "Use small letters, digits and hyphens only, with no hyphen at the start or end.";
  return null;
}

/** What is typed in a box of several things, one a line or with commas between, as a list. */
export const toList = (text: string, byLineOnly = false): string[] =>
  text
    .split(byLineOnly ? /\n/ : /[\n,]/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0);

/** A list as the text for such a box. */
export const fromList = (items: string[], separator = ", "): string => items.join(separator);

/** What strangers would see of this content: hidden items left out, the email only when it is shown. As the server does it. */
export const publicView = (content: PortfolioContent): PortfolioContent => ({
  ...content,
  email: content.showEmail ? content.email : "",
  projects: content.projects.filter((p) => p.shown),
  experience: content.experience.filter((x) => x.shown),
  education: content.education.filter((x) => x.shown),
});

/** Only an ordinary web address is ever made into a link, whatever the data says. */
export const isWebAddress = (url: string): boolean => /^https?:\/\/[^\s/]+\.[^\s/]+/i.test(url);

const PLACES: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^slug$/, () => "Page address"],
  [/^design$/, () => "Design"],
  [/^content\.name$/, () => "Name"],
  [/^content\.email$/, () => "Email address"],
  [/^content\.links\[(\d+)\]\.url$/, (m) => `Link ${Number(m[1]) + 1}`],
  [/^content\.projects\[(\d+)\]\.url$/, (m) => `Project ${Number(m[1]) + 1}, link`],
];

/** A server's "errors" as sentences that say where each one is. */
export function describeErrors(errors: Record<string, string[]>): string[] {
  return Object.entries(errors).map(([key, messages]) => {
    const place = PLACES.map(([pattern, label]) => {
      const match = key.match(pattern);
      return match ? label(match) : null;
    }).find((label) => label !== null);
    return `${place ?? key}: ${messages.join(" ")}`;
  });
}

export const EMPTY_PROJECT: PortfolioProject = { name: "", description: "", url: "", technologies: [], shown: true };
export const EMPTY_EXPERIENCE: PortfolioExperience = { title: "", organisation: "", period: "", summary: "", points: [], shown: true };
export const EMPTY_EDUCATION: PortfolioEducation = { qualification: "", institution: "", period: "", shown: true };
