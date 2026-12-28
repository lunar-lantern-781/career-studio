// Positions (jobs being considered) and their analysis. Pure helpers; mirrors docs/contracts/api-v1.md.
import { CHECK_THIS, issueText, toIssues } from "./formErrors";

export interface AnalysisSummary {
  matchScore: number;
  method: "ai" | "basic";
  createdAt: string;
}

export interface PositionSummary {
  id: string;
  title: string;
  clientName: string | null;
  createdAt: string;
  analysis: AnalysisSummary | null;
  /** How many resumes tailored for this job still exist: its versions. */
  tailoredCount?: number;
  /** When the newest of them was created. */
  lastTailoredAt?: string | null;
  /** Every resume that belongs to this job alone: the tailored ones and one uploaded for it. */
  resumeCount?: number;
  /** Where the application stands, as the person recorded it. */
  stage?: string;
  /** A reply to the recruiter has been written for it. */
  hasReply?: boolean;
  /** The stage as the track shows it: a saved job with a tailored resume is "tailored" (nothing is stored for that). */
  pipeline?: PipelineStage;
  /** The dates the person gave. Interview is the interview's own date; the others are when it happened. */
  appliedAt?: string | null;
  interviewAt?: string | null;
  offerAt?: string | null;
  closedAt?: string | null;
  /** When the person said they sent the stored reply. */
  replySentAt?: string | null;
  /** Interview preparation has been made for it. */
  hasPrep?: boolean;
}

/** How far an application has got, in the order it happens. The person sets it; nothing is sent to anyone. */
export const STAGES = ["saved", "applied", "interviewing", "offer", "closed"] as const;
export type Stage = (typeof STAGES)[number];
export const STAGE_LABELS: Record<Stage, string> = { saved: "Saved", applied: "Applied", interviewing: "Interviewing", offer: "Offer", closed: "Closed" };

/** The stage a job is at; anything unknown (an older server, a new stage) reads as saved. */
export const stageOf = (p: Pick<PositionSummary, "stage">): Stage => (STAGES as readonly string[]).includes(p.stage ?? "") ? (p.stage as Stage) : "saved";

/** How many jobs are at each stage. */
export function stageCounts(items: Pick<PositionSummary, "stage">[]): Record<Stage, number> {
  const counts: Record<Stage, number> = { saved: 0, applied: 0, interviewing: 0, offer: 0, closed: 0 };
  for (const p of items) counts[stageOf(p)]++;
  return counts;
}

export interface NextStep {
  /** What to do, as a short instruction. */
  text: string;
  /** Where on the job's page it is done. */
  href: string;
}

/**
 * The one most useful thing to do next for a job, from what has been made for it and where the application
 * stands. Null when there is nothing to do: the job is closed.
 */
export function nextStep(p: Pick<PositionSummary, "id" | "stage" | "tailoredCount" | "hasPrep" | "analysis">): NextStep | null {
  const at = (tab: string) => `/jobs/${p.id}#${tab}`;
  const stage = stageOf(p);
  if (stage === "closed") return null;
  if (stage === "offer") return { text: "You have an offer. Mark it closed when it is settled", href: at("match") };
  if (stage === "interviewing") return p.hasPrep ? { text: "Go over your interview notes", href: at("prepare") } : { text: "Prepare for the interview", href: at("prepare") };
  if ((p.tailoredCount ?? 0) === 0) return stage === "applied" ? { text: "Prepare for the interview", href: at("prepare") } : { text: "Tailor your resume for it", href: at("tailor") };
  if (stage === "saved") return { text: "Send your resume, then mark it applied", href: at("reply") };
  return p.hasPrep ? { text: "Go over your interview notes while you wait", href: at("prepare") } : { text: "Prepare for the interview", href: at("prepare") };
}

/** "3 versions, last Dec 2, 2:07 AM" for a job's row; says so when nothing has been tailored yet. */
export function versionsLabel(p: Pick<PositionSummary, "tailoredCount" | "lastTailoredAt">, when: (iso: string) => string): string {
  const count = p.tailoredCount ?? 0;
  if (count === 0) return "Not tailored yet";
  const last = p.lastTailoredAt ? when(p.lastTailoredAt) : "";
  return `${count === 1 ? "1 version" : `${count} versions`}${last ? `, last ${last}` : ""}`;
}

export interface Requirement {
  skill: string;
  importance: "must" | "nice";
  status: "have" | "missing";
  profileSkill: string | null;
  evidence: string;
}

export interface JobAnalysis {
  id: string;
  matchScore: number;
  summary: string;
  requirements: Requirement[];
  strengthsToLead: string[];
  keywords: string[];
  method: "ai" | "basic";
  model: string | null;
  createdAt: string;
  warnings: string[];
}

export interface ClientBrief {
  summary: string;
  sources: { title: string; url: string }[];
  model: string | null;
  createdAt: string;
}

export interface Position {
  id: string;
  title: string;
  clientName: string | null;
  description: string;
  createdAt: string;
  analysis: JobAnalysis | null;
  clientBrief: ClientBrief | null;
  /** Words the person asked the tailored resume to cover. */
  keywords: string[];
  /** The person's notes on what to emphasise. */
  notes: string | null;
  /** The posting to apply at, when the job came from a listing. */
  applyUrl?: string | null;
  /** Where that posting was found, in words. */
  source?: string | null;
  /** Where the application stands, as the person recorded it. */
  stage?: string;
  /** The resume tailoring for this job starts from; null when there is none yet. */
  baseResume?: JobBaseResume | null;
  /** The number of pages chosen for the tailored resume; null means the same as the resume it is tailored from. */
  pageTarget?: number | null;
  /** Positions the person added for this job only. */
  experiences?: JobExperience[];
  /** The email the job was made from (Job emails); absent for any other job. */
  sourceEmail?: SourceEmail | null;
  /** Where it stands on the stage track, with the dates the person gave. */
  track?: StageTrack;
}

export type PipelineStage = "saved" | "tailored" | "applied" | "interviewing" | "offer" | "closed";

/** Every date is the person's own word; null when none was given or the job was moved back past it. */
export interface StageTrack {
  stage: Stage;
  pipeline: PipelineStage;
  changedAt: string | null;
  appliedAt: string | null;
  interviewAt: string | null;
  offerAt: string | null;
  closedAt: string | null;
  replySentAt: string | null;
}

/** A listing opened from a search: as it is now, or as it was when first opened once the service no longer lists it. Opening makes no job. */
export interface ListingView {
  listing: import("./jobSearch").JobListing;
  capturedAt: string;
  /** True when the listing is no longer found: this is the stored copy. Say "This listing may be closed". */
  mayBeClosed: boolean;
  /** The job it became once the person acted on it: the page is then that job's page. */
  positionId: string | null;
  dismissedAt: string | null;
}

/** What needs the person today, and what is new. The bar counts `needsYou.total` only. */
export interface Today {
  needsYou: { total: number; interviews: number; followUps: number; toTailor: number; repliesToWrite: number };
  newJobs: { total: number; listings: number; emails: number };
}

/** The email a job came from, as it said it. A draft is only ever left in the person's own Gmail; nothing is sent. */
export interface SourceEmail {
  leadId: string;
  fromName: string;
  fromAddress: string;
  /** Where the sender asked replies to go, when that is not where it came from. */
  replyTo: string | null;
  subject: string;
  receivedAt: string;
  /** The email's text, cleaned. */
  body: string;
  hasDraft: boolean;
  /** A draft left in Gmail earlier may still be there after a send; the app never deletes it. */
  draftMayRemain?: boolean;
  preparedAt: string | null;
}

/** The answer to "Tailor for this listing": the job (new or already there) and a proposal. The job stays if the proposal fails. */
export interface ListingTailor {
  positionId: string;
  /** False when the job already existed for this posting. */
  created: boolean;
  position: Position;
  tailoring: Tailoring | null;
  /** Why there is no proposal (for example `base_resume_missing`). */
  tailoringError: { code: string; message: string } | null;
}

/** The result of changing which applied changes are in use. */
export interface TailoringAdjust {
  tailoring: Tailoring;
  /** Ids whose decision flipped. */
  changed: string[];
  /** Ids asked to flip that were left alone: `edited_by_you` (the text is no longer what was applied) or `not_found`. Their decision is unchanged. */
  kept: { id: string; reason: "edited_by_you" | "not_found" | "taken_out_by_you" }[];
  /** Ids recorded as not used because their new point or wording was taken out of the resume since. */
  reconciled: string[];
  /** The new resume revision (one per call, so Undo is one version back); null when the text did not change. */
  revisionId: string | null;
}

/** A position the person adds for one job: their own facts. It appears only in the resume tailored for that job. */
export interface JobExperience {
  id?: string;
  title: string;
  employer: string;
  client: string | null;
  location: string | null;
  /** Year and month, "2022-03". */
  start: string;
  end: string | null;
  current: boolean;
  /** The person's own words about the work, for the agent to write points from. */
  notes: string | null;
  /** How many bullet points to write for it. */
  points?: number;
}

export const EXPERIENCE_POINTS = [3, 4, 5, 6] as const;
export const DEFAULT_EXPERIENCE_POINTS = 4;

export const MAX_JOB_EXPERIENCES = 3;

export const EMPTY_EXPERIENCE: JobExperience = { title: "", employer: "", client: null, location: null, start: "", end: null, current: false, notes: null, points: DEFAULT_EXPERIENCE_POINTS };

const MONTH = /^(19|20)\d{2}-(0[1-9]|1[0-2])$/;

/** What is wrong with an experience before it is sent, or null. The server checks the same things. */
export function checkExperience(e: JobExperience): string | null {
  if (!e.title.trim()) return "Enter the job title.";
  if (!e.employer.trim()) return "Enter the employer.";
  if (!MONTH.test(e.start)) return "Enter the month you started, as year and month (2022-03).";
  if (!e.current && !MONTH.test(e.end ?? "")) return "Enter the month you left (2024-06), or tick that you work there now.";
  if (!e.current && (e.end ?? "") < e.start) return "The end cannot be before the start.";
  if ((e.notes ?? "").length > 1000) return "Notes must be 1,000 characters or fewer.";
  return null;
}

export const experienceLabel = (e: JobExperience) =>
  `${e.title}, ${e.employer} (${e.start} to ${e.current ? "now" : e.end}), ${e.points ?? DEFAULT_EXPERIENCE_POINTS} points`;

export interface JobBaseResume {
  id: string;
  name: string;
  /** True when it was uploaded for this job; false when it is the profile's base resume. */
  forThisJob: boolean;
  /** How many pages that resume is. */
  pages?: number;
}

export const PAGE_CHOICES = [1, 2, 3] as const;

const pageWord = (n: number) => `${n} ${n === 1 ? "page" : "pages"}`;

/** The label of the default choice: as long as the resume being tailored. */
export const samePagesLabel = (resume: JobBaseResume | null | undefined) =>
  resume?.pages ? `Same as the resume (${pageWord(resume.pages)})` : "Same as the resume";

export const pageChoiceLabel = (pages: number) => pageWord(pages);

/** What the page choice means for the tailored resume, in one sentence. */
export const pageTargetNote = (target: number | null | undefined, resume: JobBaseResume | null | undefined) => {
  const pages = target ?? resume?.pages;
  return pages
    ? `The tailored resume is kept to ${pageWord(pages)}: new points are added while there is room, and when there is not, the points that have least to do with the job are proposed for removal.`
    : "The tailored resume is kept to the length of the resume it is made from.";
};

export type ResumeChoice = "base" | "upload";

/** What a resume file uploaded for one job may be. The server enforces the same limits. */
export const JOB_RESUME_LIMITS = { maxBytes: 5 * 1024 * 1024, accepted: [".docx", ".pdf"] };

/** One sentence saying which resume a job is tailored from. */
export const jobResumeStatus = (resume: JobBaseResume | null | undefined) =>
  !resume
    ? "No resume yet. Upload one for this job, or save a base resume on your profile."
    : resume.forThisJob
      ? "Tailoring for this job starts from the resume you uploaded for it. Your base resume is not changed."
      : "Tailoring for this job starts from your base resume.";

/** Only ordinary web links are ever rendered as links, whatever the server sent. */
export const isWebLink = (url: string) => /^https?:\/\//i.test(url);

export const POSITION_LIMITS = {
  maxTitle: 200,
  maxClient: 200,
  minDescription: 50,
  maxDescription: 20_000,
  maxKeywords: 25,
  maxKeyword: 60,
  maxNotes: 1_000,
} as const;

export interface PositionForm {
  title: string;
  clientName: string;
  description: string;
  /** Typed as one line or several, separated by commas or line breaks. */
  keywords: string;
  notes: string;
}

/** Splits what was typed into separate keywords: trimmed, blanks dropped, repeats (in any letter case) dropped. */
export function parseKeywords(text: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of text.split(/[,;\n]/)) {
    const keyword = part.trim().replace(/\s+/g, " ");
    if (keyword && !seen.has(keyword.toLowerCase())) {
      seen.add(keyword.toLowerCase());
      result.push(keyword);
    }
  }
  return result;
}

/** The words for each field of the new job form, as the person sees them. */
export const POSITION_LABELS: Record<keyof PositionForm, string> = {
  title: "Job title",
  clientName: "Company",
  description: "Job description",
  keywords: "Keywords",
  notes: "Notes",
};

export type PositionErrors = Partial<Record<keyof PositionForm, string>>;

export function validatePosition(form: PositionForm): PositionErrors {
  const errors: PositionErrors = {};
  const title = form.title.trim();
  const description = form.description.trim();
  if (!title) errors.title = "Enter the job title.";
  else if (title.length > POSITION_LIMITS.maxTitle) errors.title = `Job title must be ${POSITION_LIMITS.maxTitle} characters or fewer.`;
  if (form.clientName.trim().length > POSITION_LIMITS.maxClient)
    errors.clientName = `Company name must be ${POSITION_LIMITS.maxClient} characters or fewer.`;
  if (description.length < POSITION_LIMITS.minDescription)
    errors.description = `Paste the job description: at least ${POSITION_LIMITS.minDescription} characters, about three sentences. It has ${description.length} now.`;
  else if (description.length > POSITION_LIMITS.maxDescription)
    errors.description = `The job description must be ${POSITION_LIMITS.maxDescription.toLocaleString("en-US")} characters or fewer. It has ${description.length.toLocaleString("en-US")} now.`;
  const keywords = parseKeywords(form.keywords);
  if (keywords.length > POSITION_LIMITS.maxKeywords) errors.keywords = `Give at most ${POSITION_LIMITS.maxKeywords} keywords.`;
  else if (keywords.some((k) => k.length > POSITION_LIMITS.maxKeyword))
    errors.keywords = `Each keyword must be ${POSITION_LIMITS.maxKeyword} characters or fewer.`;
  if (form.notes.trim().length > POSITION_LIMITS.maxNotes)
    errors.notes = `Notes must be ${POSITION_LIMITS.maxNotes.toLocaleString("en-US")} characters or fewer. They have ${form.notes.trim().length.toLocaleString("en-US")} now.`;
  return errors;
}

export const toCreateBody = (form: PositionForm) => ({
  title: form.title.trim(),
  clientName: form.clientName.trim() || null,
  description: form.description.trim(),
  keywords: parseKeywords(form.keywords),
  notes: form.notes.trim() || null,
});

/**
 * Server field errors (keyed like the request body) onto the form's fields; any other field is returned as a line that names it
 * ("Resume file: ..."), and a key only the server knows (an internal one) is not shown at all.
 */
export function mapPositionErrors(server: Record<string, string[]>): { errors: PositionErrors; other: string[] } {
  const errors: PositionErrors = {};
  const rest: Record<string, string[]> = {};
  for (const [path, messages] of Object.entries(server)) {
    const message = messages[0] ?? CHECK_THIS;
    if (path === "title" || path === "clientName" || path === "description" || path === "keywords" || path === "notes") errors[path] = message;
    else rest[path] = messages;
  }
  return { errors, other: toIssues(rest).map(issueText) };
}

/** Requirements split for display: what the profile covers and what it does not, required ones first in each. */
export function splitRequirements(requirements: Requirement[]): { have: Requirement[]; missing: Requirement[] } {
  const order = (list: Requirement[]) => [...list].sort((a, b) => Number(a.importance === "nice") - Number(b.importance === "nice"));
  return {
    have: order(requirements.filter((r) => r.status === "have")),
    missing: order(requirements.filter((r) => r.status === "missing")),
  };
}

export const importanceLabel = (importance: Requirement["importance"]) => (importance === "must" ? "Required" : "Nice to have");

/** A plain-words reading of the score; the number is always shown next to it. */
export function matchLabel(score: number, requirementCount: number): string {
  if (requirementCount === 0) return "Nothing to compare";
  if (score >= 80) return "Strong match";
  if (score >= 55) return "Partial match";
  return "Weak match";
}

export const methodLabel = (analysis: Pick<JobAnalysis, "method" | "model">) =>
  analysis.method === "ai" ? `Analyzed by the AI agent${analysis.model ? ` (${analysis.model})` : ""}` : "Basic analysis (named skills only)";

// ---- Tailoring: proposed changes to the base resume for a position ----

export type ChangeType = "rewrite_bullet" | "rewrite_summary" | "reorder_skills" | "add_skill" | "suggest_skill" | "add_bullet" | "remove_bullet";

export interface KeywordTerm {
  term: string;
  /** covered: already in the resume. added: covered by the changes. missing: not covered. */
  status: "covered" | "added" | "missing";
  /** For a missing term: whether the profile lists it. */
  inProfile: boolean;
}

/** How many of the job's keywords the resume covers, before and with the changes. Worked out by the application. */
export interface KeywordMatch {
  before: number;
  after: number;
  terms: KeywordTerm[];
}

export interface TailoringChange {
  id: string;
  type: ChangeType;
  where: string;
  before: string;
  after: string;
  reason: string;
  decision: "accepted" | "rejected" | null;
  /** For a removal: it is only needed to make room for the suggested new points. */
  forNewPoints?: boolean;
  /** For a new point: skills it names that its position does not state. Only the person knows whether they used them there. */
  unstated?: string[] | null;
  /** The person changed the wording: `after` is theirs. */
  edited?: boolean;
  /** What was suggested, when the wording was edited. */
  suggested?: string | null;
}

/** A new point that says the person used a skill at a position whose own text does not say so. */
export const claimsUnstatedSkill = (c: Pick<TailoringChange, "type" | "unstated">) => c.type === "add_bullet" && (c.unstated?.length ?? 0) > 0;

/** "Docker", "Docker and Azure", "Docker, Azure and Kafka". */
export const listOf = (items: string[]) =>
  items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;

export interface Tailoring {
  id: string;
  status: "proposed" | "applied";
  method: "ai" | "basic";
  model: string | null;
  createdAt: string;
  changes: TailoringChange[];
  /** Proposals the application refused because they added a figure or skill that is not in the resume. */
  droppedCount: number;
  tailoredResume: { id: string; name: string } | null;
  warnings: string[];
  keywordMatch?: KeywordMatch | null;
  /** Once applied: true if the Word file keeps the uploaded file's formatting, false if it could not, null if nothing was uploaded. */
  originalFormat?: boolean | null;
}

export const changeTypeLabel = (type: ChangeType) =>
  type === "rewrite_bullet"
    ? "Reworded bullet point"
    : type === "rewrite_summary"
      ? "Reworded summary"
      : type === "add_skill"
        ? "Added skill from your profile"
        : type === "suggest_skill"
          ? "Skill the job asks for (not in your profile)"
          : type === "add_bullet"
            ? "New bullet point"
            : type === "remove_bullet"
              ? "Bullet point taken out to fit the pages"
        : "Reordered skills";

/** The keyword terms grouped for display, and the sentence that sums the match up. */
export function keywordSummary(match: KeywordMatch, applied: boolean) {
  const covered = match.terms.filter((t) => t.status === "covered").map((t) => t.term);
  const added = match.terms.filter((t) => t.status === "added").map((t) => t.term);
  const missing = match.terms.filter((t) => t.status === "missing");
  const headline =
    match.terms.length === 0
      ? "No keywords were found to check."
      : match.after === match.before
        ? `Keyword match: ${match.after}% (${covered.length + added.length} of ${match.terms.length}).`
        : `Keyword match: ${match.before}% now, ${match.after}% ${applied ? "in the tailored resume" : "with all of these changes"} (${covered.length + added.length} of ${match.terms.length}).`;
  return {
    headline,
    covered,
    added,
    /** Missing, but the profile lists it: an unticked or declined "add skill" change. */
    declined: missing.filter((t) => t.inProfile).map((t) => t.term),
    /** Missing and not in the profile, and not something a skills list could hold (a degree, a certification, a long phrase). */
    notYours: missing.filter((t) => !t.inProfile).map((t) => t.term),
    complete: match.terms.length > 0 && missing.length === 0,
  };
}

export const droppedLabel = (count: number) =>
  count === 0
    ? ""
    : `${count} ${count === 1 ? "proposal was" : "proposals were"} left out because ${count === 1 ? "it" : "they"} added a figure or skill that is not in your resume, or could not be matched to it.`;

/** A change that puts something new in the resume, rather than rewording or reordering what is there. */
export const isAddition = (type: ChangeType) => type === "add_skill" || type === "suggest_skill" || type === "add_bullet";

/** Skills the job asks for that are in neither the resume nor the profile: offered unticked, for the person to confirm. */
export const suggestedSkillIds = (tailoring: Tailoring) => tailoring.changes.filter((c) => c.type === "suggest_skill").map((c) => c.id);

/** How many new bullet points are among the changes: suggestions the person has to confirm are true. */
export const newPointCount = (tailoring: Tailoring) => tailoring.changes.filter((c) => c.type === "add_bullet").length;

/** A change that says something about the person their resume does not say today: a new point, or a skill outside their profile. */
export const needsConfirmation = (c: Pick<TailoringChange, "type">) => c.type === "add_bullet" || c.type === "suggest_skill";

/**
 * What is ticked to begin with: everything that only rewords, reorders or trims what the resume already says,
 * and skills from the profile. Nothing that would say something new about the person starts ticked: a skill
 * outside their profile is opt-in, and a new point has to be answered, yes or no, before the resume can be
 * made (see {@link unanswered}). Removals that only make room for new points follow the new points.
 */
export const initialSelection = (tailoring: Tailoring, confirmRecent = false) =>
  followNewPoints(
    tailoring,
    tailoring.changes.filter((c) => !needsConfirmation(c) || answeredBeforehand(c, confirmRecent)).map((c) => c.id),
    new Set(),
  );

/**
 * With confirmRecent the person said on the form, before anything was proposed, that they used the job's
 * skills in their most recent positions: the points that say so are taken as answered yes. They are shown as
 * answered, and can be changed.
 */
const answeredBeforehand = (c: Pick<TailoringChange, "type" | "unstated">, confirmRecent: boolean) => confirmRecent && claimsUnstatedSkill(c);

/** The new points already answered when the review opens: only those the person answered beforehand on the form. */
export const initialAnswered = (tailoring: Tailoring, confirmRecent = false) =>
  tailoring.changes.filter((c) => answeredBeforehand(c, confirmRecent)).map((c) => c.id);

/**
 * The new points still waiting for a yes or a no. A new point says the person did something their resume does
 * not say today, so only they can know whether it is true: the resume is not made until each has an answer.
 */
export const unanswered = (tailoring: Tailoring, answered: readonly string[]) =>
  tailoring.changes.filter((c) => c.type === "add_bullet" && !answered.includes(c.id));

/**
 * Keeps the room-making removals in step with the new points: when some of the new points are ticked, the same
 * share of those removals is ticked (the least relevant first, the order they were proposed in). A removal the
 * person has set by hand is left as they set it.
 */
export function followNewPoints(tailoring: Tailoring, selected: string[], byHand: ReadonlySet<string>): string[] {
  const points = tailoring.changes.filter((c) => c.type === "add_bullet");
  const linked = tailoring.changes.filter((c) => c.type === "remove_bullet" && c.forNewPoints);
  if (points.length === 0 || linked.length === 0) return selected;
  const chosen = points.filter((c) => selected.includes(c.id)).length;
  const wanted = Math.ceil((linked.length * chosen) / points.length);
  const on = new Set(selected);
  linked.forEach((c, index) => {
    if (byHand.has(c.id)) return;
    if (index < wanted) on.add(c.id);
    else on.delete(c.id);
  });
  return tailoring.changes.filter((c) => on.has(c.id)).map((c) => c.id);
}

export interface ChangeGroup {
  where: string;
  changes: TailoringChange[];
}

const byPlace = (changes: TailoringChange[]): ChangeGroup[] => {
  const groups: ChangeGroup[] = [];
  for (const change of changes) {
    const group = groups.find((g) => g.where === change.where);
    if (group) group.changes.push(change);
    else groups.push({ where: change.where, changes: [change] });
  }
  return groups;
};

/** The changes arranged for review: what needs confirming first, then wording by place, then skills, then removals. */
export function arrangeChanges(tailoring: Tailoring) {
  const of = (...types: ChangeType[]) => tailoring.changes.filter((c) => types.includes(c.type));
  return {
    suggestedSkills: of("suggest_skill"),
    newPoints: byPlace(of("add_bullet")),
    wording: byPlace(of("rewrite_summary", "rewrite_bullet", "reorder_skills")),
    profileSkills: of("add_skill"),
    removals: byPlace(of("remove_bullet")),
  };
}

export const toggleSelection = (selected: string[], id: string, on: boolean) => (on ? [...selected.filter((s) => s !== id), id] : selected.filter((s) => s !== id));

/** How the new-job form finishes: review the proposed changes first, create the file straight away, or only save the job. */
export type TailorMode = "quick" | "review" | "save";

export interface TailorStep {
  id: "save" | "resume" | "experience" | "research" | "analyze" | "propose" | "create";
  label: string;
}

/**
 * The steps one run of the new-job form goes through, in order, so progress can be shown against what will
 * really happen: a step that does not apply to this run (no file, no added experience, no lookup) is not listed.
 */
export function tailorSteps(run: { mode: TailorMode; upload: boolean; experiences: number; research: boolean }): TailorStep[] {
  const steps: TailorStep[] = [{ id: "save", label: "Save the job" }];
  if (run.upload) steps.push({ id: "resume", label: "Read the resume you uploaded" });
  if (run.experiences > 0) steps.push({ id: "experience", label: "Add your experience to the job" });
  if (run.mode === "save") return steps;
  if (run.research) steps.push({ id: "research", label: "Look up what the company does" });
  steps.push({ id: "analyze", label: "Compare the job with your profile" });
  steps.push({ id: "propose", label: "Work out the changes to your resume" });
  if (run.mode === "quick") steps.push({ id: "create", label: "Create and download the resume" });
  return steps;
}

/** Where a step stands, given the one in progress: steps before it are done, steps after it are still to come. */
export const stepState = (steps: readonly TailorStep[], current: TailorStep["id"] | null, id: TailorStep["id"]): "done" | "current" | "todo" => {
  const at = steps.findIndex((s) => s.id === current);
  const mine = steps.findIndex((s) => s.id === id);
  return at < 0 || mine > at ? "todo" : mine === at ? "current" : "done";
};
