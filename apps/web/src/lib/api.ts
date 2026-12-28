import type { GeneratedLesson } from "./learn/generated";
import type {
  ExportJob,
  Issue,
  Paged,
  Resume,
  ResumeContent,
  ResumeDesign,
  ResumeSummary,
  SaveResult,
  Template, RevisionContent, RevisionSummary } from "./types";
import type { ResumeLinks } from "./library";
import type { ContactForm, JobRecruiters, NetworkOverview, NetworkSearch, Outreach, Reminder, SavedContact } from "./network";
import type { InterviewPrep } from "./prep";
import type { Portfolio, PortfolioContent } from "./portfolio";
import type { PositionReply, Reply, ReplyDetails } from "./reply";
import type { SourceFile } from "./download";
import { signInUrl, type Session } from "./account";
import type { Suggestion } from "./suggest";
import type { JobLatest, JobSearch, JobSearchDefaults, JobType, SimilarJobs } from "./jobSearch";
import type { JobLead, MailStatus } from "./mail";
import type { ReplySendPreview, ReplySendResult } from "./replySend";
import type { JobFilter, JobList, KindOfJob, PrepareStatus } from "./jobsList";
import type { ClientBrief, JobAnalysis, JobExperience, ListingTailor, ListingView, Position, PositionSummary, Tailoring, TailoringAdjust, Today, toCreateBody } from "./jobs";
import type { ApplyImport, ImportOptions, ProfileDto, RecordSection, RelatedSkill, ResumeImport, RoleMatch, RoleSkills, toSaveBody } from "./profile";

/** A response the server produced (RFC 7807 problem). */
/** What a visitor is shown of interview preparation: the start of what an account gets. */
export interface PrepPreview {
  roleFocus: string;
  expectations: { area: string; why: string; evidence: string }[];
  topics: { topic: string; priority: "high" | "medium" | "low"; whatToKnow: string[] }[];
  questions: { question: string; kind: string; goodAnswer: string[] }[];
  fromDescription: boolean;
  method: "ai" | "basic";
}

/** What a visitor is shown of a job search: a few listings and how many there were. */
export interface JobPreview {
  configured: boolean;
  /** `opened`: this visitor has opened it in full already, so opening it again does not count. */
  items: { id: string; title: string; company: string | null; location: string | null; remote: boolean; postedAt: string | null; source: string | null; employmentType: string | null; salary: string | null; opened: boolean }[];
  total: number;
  fromKept: boolean;
  /** How many more of the listings this visitor may open in full. */
  opensLeft: number;
}

/** One listing a visitor opened: the whole of it. */
export interface JobPreviewDetail {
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
  opensLeft: number;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly errors: Record<string, string[]> = {},
    readonly issues: Issue[] = [],
    readonly traceId?: string,
    /** Seconds to wait, from a Retry-After header. */
    public retryAfter?: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** The request never produced a usable response (offline, server down, proxy error). */
export class NetworkError extends Error {
  constructor(message = "Could not reach the server. Check your internet connection, then try again.") {
    super(message);
    this.name = "NetworkError";
  }
}

export interface ApiResult<T> {
  data: T;
  etag: string | null;
  status: number;
}

interface RequestOptions {
  body?: unknown;
  /** Multipart upload; the browser sets the Content-Type with its boundary. */
  form?: FormData;
  ifMatch?: string | null;
  idempotencyKey?: string;
  signal?: AbortSignal;
  /** Lets the request finish after the page is left (a delete that was waiting out its Undo). */
  keepalive?: boolean;
}

const BASE = "/api/v1";

/**
 * Whether this page was open while a person was signed in. Only then is a 401 "you were signed out"; for someone who was never
 * signed in (an old link, a new browser) it is just the way to the sign-in page.
 */
let wasSignedIn = false;

/** The words for a failure the server gave no words for, or whose words are for a developer. Nothing here blames the person. */
export const COULD_NOT_FINISH =
  "Career Studio could not finish that. Wait a minute, then try again. If it keeps happening, copy anything you typed, then reload the page.";
/** The proxy answered for the API, which is not running or not answering. */
export const NOT_ANSWERING = "Career Studio is not answering right now. Wait a minute, then try again.";

/** What a status says when the body has no wording of its own (the framework sends only a title such as "Forbidden"). */
export function messageForStatus(status: number): string {
  if (status === 401) return "Sign in to continue.";
  if (status === 403) return "You cannot do that. If you think you should be able to, sign out and sign in again.";
  if (status === 404) return "That could not be found. It may have been deleted. Go back and open it again.";
  if (status === 405 || status === 415) return "That could not be done. Copy anything you typed, then reload the page and try again.";
  if (status === 400) return "That could not be understood. Copy anything you typed, then reload the page and try again.";
  if (status === 413) return "That is too large to send. Shorten the text or choose a smaller file, then try again.";
  if (status === 422) return "Some details need a fix. Check what you entered, then try again.";
  if (status === 429) return "You are doing that too often. Wait a minute, then try again.";
  return COULD_NOT_FINISH;
}

export function parseProblem(status: number, body: unknown): ApiError {
  const p = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const code = typeof p.code === "string" ? p.code : "unexpected_error";
  const message = typeof p.detail === "string" && p.detail.trim() ? p.detail : messageForStatus(status);
  const errors = (p.errors && typeof p.errors === "object" ? p.errors : {}) as Record<string, string[]>;
  const issues = Array.isArray(p.issues) ? (p.issues as Issue[]) : [];
  return new ApiError(status, code, message, errors, issues, typeof p.traceId === "string" ? p.traceId : undefined);
}

export async function request<T>(method: string, path: string, options: RequestOptions = {}): Promise<ApiResult<T>> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (method !== "GET") headers["X-CareerStudio-Client"] = "web";
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.ifMatch) headers["If-Match"] = options.ifMatch;
  if (options.idempotencyKey) headers["Idempotency-Key"] = options.idempotencyKey;

  let response: Response;
  try {
    response = await fetch(BASE + path, {
      method,
      headers,
      body: options.form ?? (options.body === undefined ? undefined : JSON.stringify(options.body)),
      signal: options.signal,
      keepalive: options.keepalive,
      cache: "no-store",
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new NetworkError();
  }

  const contentType = response.headers.get("content-type") ?? "";
  const isJson = contentType.includes("json");

  if (!response.ok) {
    // A gateway error without a problem body means the API itself is unreachable behind the proxy.
    if (!isJson && response.status >= 500) throw new NetworkError(NOT_ANSWERING);
    const body: unknown = isJson ? await response.json().catch(() => null) : null;
    // The session ended (signed out elsewhere, password changed, or it expired): go and sign in, then come back.
    if (response.status === 401 && !path.startsWith("/auth/") && typeof window !== "undefined") {
      window.location.assign(signInUrl(window.location.pathname + window.location.search + window.location.hash, wasSignedIn));
    }
    const problem = parseProblem(response.status, body);
    const wait = Number(response.headers.get("retry-after"));
    if (Number.isFinite(wait) && wait > 0) problem.retryAfter = wait;
    throw problem;
  }

  const data = response.status === 204 || !isJson ? (undefined as T) : ((await response.json()) as T);
  if (path === "/auth/session" && (data as { signedIn?: boolean } | undefined)?.signedIn === true) wasSignedIn = true;
  return { data, etag: response.headers.get("etag"), status: response.status };
}

export interface ListParams {
  search?: string;
  sort?: "updated" | "name";
  status?: "active" | "archived";
  page?: number;
  pageSize?: number;
}

export interface AiCall {
  at: string;
  task: string;
  model: string;
  seconds: number;
  inputTokens: number;
  cachedTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  tier: string | null;
  /** Estimated US dollars from list prices; null when the model's price is not known. */
  cost: number | null;
}

export interface EmployerBoard {
  id: string;
  name: string;
  ats: string;
  boardId: string;
  /** The page a person opens to see the board. */
  boardAddress: string;
  enabled: boolean;
  lastRunAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  activeJobs: number;
  industry?: string | null;
  /** seed, owner or discovery. */
  origin?: string;
  /** The board's system named the employer as the registry does (Greenhouse and SmartRecruiters say; Lever and Ashby do not). */
  nameConfirmed?: boolean;
  validatedAt?: string | null;
  consecutiveFailures?: number;
  nextRunAt?: string | null;
}

/** How far employer discovery has got (ADR 0050). */
export interface DiscoveryProgress {
  running: boolean;
  done: number;
  total: number;
  candidates: number;
  pending: number;
  validated: number;
  notFound: number;
  errors: number;
  nameMismatches: number;
}

/** The employers' job boards Career Studio reads (ADR 0048), for the owner. */
export interface JobInventory {
  /** Whether Find jobs shows these jobs: a setting of the server's. */
  shown: boolean;
  running: boolean;
  done: number;
  total: number;
  activeJobs: number;
  addedToday: number;
  employers: number;
  enabledEmployers: number;
  items: EmployerBoard[];
  systems: string[];
  discovery?: DiscoveryProgress | null;
  /** Whether boards are read on a schedule, and every how many hours. */
  schedule?: boolean;
  syncHours?: number;
}

/** One hiring system's health in the Acquisition Control Center. */
export interface SourceHealth {
  system: string;
  employers: number;
  enabled: number;
  failing: number;
  activeJobs: number;
  uniqueActiveJobs: number;
  lastSuccessAt: string | null;
  readings24h: number;
  failed24h: number;
  requests24h: number;
  retries24h: number;
  incomplete24h: number;
}

/** The Acquisition Control Center (ADR 0050): every number counted from what the server keeps. */
export interface AcquisitionMetrics {
  at: string;
  activeJobs: number;
  unverifiedJobs: number;
  closedJobs: number;
  uniqueActiveJobs: number;
  duplicateRate: number;
  country: string;
  relevantActiveJobs: number;
  uniqueRelevantJobs: number;
  new24h: number;
  new7d: number;
  closed24h: number;
  closed7d: number;
  postedLast7d: number;
  postedLast30d: number;
  postedOver90d: number;
  withSalary: number;
  withWorkplace: number;
  employers: number;
  employersEnabled: number;
  employersFailing: number;
  employersNeverRead: number;
  employersNameUnconfirmed: number;
  lastSuccessAt: string | null;
  dueNow: number;
  schedule: boolean;
  syncHours: number;
  sources: SourceHealth[];
  industries: { name: string; count: number }[];
  discovery: DiscoveryProgress;
  discoveryStages: number[];
  cost: {
    month: string;
    budgetUsd: number;
    boardRequests: number;
    paidRequests: number;
    paidAllowance: number;
    paidFeeUsd: number | null;
    paidPerRequestUsd: number | null;
    /** Null when the paid service was used but its price was never entered. */
    spentUsd: number | null;
    perUniqueRelevantJobUsd: number | null;
    priceKnown: boolean;
  };
  recentErrors: { employer: string; system: string; error: string; at: string }[];
  recruiterContacts?: number;
  jobsWithContacts?: number;
  outreachAiMessages?: number;
  outreachUsers?: number;
}

export interface AiUsage {
  calls: AiCall[];
  totals: { task: string; model: string; calls: number; averageSeconds: number; inputTokens: number; outputTokens: number; cost: number | null }[];
}

export interface AiBudget {
  /** Runs allowed today; null when there is no limit. */
  limit: number | null;
  used: number;
  remaining: number | null;
  resetsAt: string;
}

export const api = {
  /** The newest kept listings for the person's own opening search. Never costs a search. */
  getLatestJobs(signal?: AbortSignal) {
    return request<JobLatest>("GET", "/job-search/latest", { signal });
  },
  getJobSearchDefaults(signal?: AbortSignal) {
    return request<JobSearchDefaults>("GET", "/job-search/defaults", { signal });
  },
  /** `query` is built by searchQuery. An identical search within a few hours is answered from what was kept. */
  searchJobs(query: string, signal?: AbortSignal) {
    return request<JobSearch>("GET", `/job-search?${query}`, { signal });
  },
  /** Open jobs like a listing (by its id) or like a job the person keeps. Never an error for "not available": the answer's state says so. */
  getSimilarJobs(kind: "listing" | "position", id: string, signal?: AbortSignal) {
    return request<SimilarJobs>("GET", kind === "listing" ? `/job-search/listings/${encodeURIComponent(id)}/similar` : `/positions/${encodeURIComponent(id)}/similar`, { signal });
  },
  getAiBudget(signal?: AbortSignal) {
    return request<AiBudget>("GET", "/ai-budget", { signal });
  },
  getSession(signal?: AbortSignal) {
    return request<Session>("GET", "/auth/session", { signal });
  },
  /** Starts a free try: a temporary session that may make a couple of tailored resumes. */
  startGuest() {
    return request<void>("POST", "/auth/guest");
  },
  register(email: string, password: string) {
    return request<Session>("POST", "/auth/register", { body: { email, password } });
  },
  signIn(email: string, password: string) {
    return request<Session>("POST", "/auth/sign-in", { body: { email, password } });
  },
  signOut() {
    return request<void>("POST", "/auth/sign-out");
  },
  /** Starts an account: the details and the optional resume are kept until the emailed link is opened. */
  signUp(details: { firstName: string; lastName: string; email: string; location: string; resume: File | null }) {
    const form = new FormData();
    form.append("firstName", details.firstName);
    form.append("lastName", details.lastName);
    form.append("email", details.email);
    if (details.location) form.append("location", details.location);
    if (details.resume) form.append("resume", details.resume, details.resume.name);
    return request<void>("POST", "/auth/sign-up", { form });
  },
  resendSignup(email: string) {
    return request<void>("POST", "/auth/sign-up/resend", { body: { email } });
  },
  checkSignup(token: string, signal?: AbortSignal) {
    return request<{ firstName: string; email: string }>("POST", "/auth/sign-up/check", { body: { token }, signal });
  },
  completeSignup(token: string, password: string) {
    return request<Session>("POST", "/auth/sign-up/complete", { body: { token, password } });
  },
  /** The resume uploaded when the account was started, as a file the profile page can read. */
  async getSignupResume(name: string): Promise<File> {
    let response: Response;
    try {
      response = await fetch(`${BASE}/auth/sign-up/resume`, { cache: "no-store" });
    } catch {
      throw new NetworkError();
    }
    if (!response.ok) throw parseProblem(response.status, await response.json().catch(() => null));
    return new File([await response.blob()], name);
  },
  discardSignupResume() {
    return request<void>("DELETE", "/auth/sign-up/resume");
  },
  verifyEmail(token: string) {
    return request<void>("POST", "/auth/verify-email", { body: { token } });
  },
  resendVerification() {
    return request<void>("POST", "/auth/verify-email/resend");
  },
  forgotPassword(email: string) {
    return request<void>("POST", "/auth/forgot-password", { body: { email } });
  },
  resetPassword(token: string, password: string) {
    return request<void>("POST", "/auth/reset-password", { body: { token, password } });
  },
  /** The person's portfolio, or one suggested from their resume when they have none yet. */
  getPortfolio(signal?: AbortSignal) {
    return request<Portfolio>("GET", "/portfolio", { signal });
  },
  /** What the resume and profile would make of a portfolio now. Saves nothing. */
  portfolioFromResume() {
    return request<PortfolioContent>("GET", "/portfolio/from-resume");
  },
  savePortfolio(body: { slug: string; design: string; searchable: boolean; content: PortfolioContent }) {
    return request<Portfolio>("PUT", "/portfolio", { body });
  },
  publishPortfolio(published: boolean) {
    return request<Portfolio>("POST", "/portfolio/publish", { body: { published } });
  },
  deletePortfolio() {
    return request<void>("DELETE", "/portfolio");
  },
  /** Deletes the signed-in account and everything kept for it. It cannot be undone. */
  deleteAccount(password: string) {
    return request<void>("POST", "/auth/delete-account", { body: { password } });
  },
  changePassword(currentPassword: string, newPassword: string) {
    return request<void>("POST", "/auth/password", { body: { currentPassword, newPassword } });
  },
  listResumes(params: ListParams, signal?: AbortSignal) {
    const q = new URLSearchParams();
    if (params.search) q.set("search", params.search);
    if (params.sort) q.set("sort", params.sort);
    if (params.status) q.set("status", params.status);
    if (params.page) q.set("page", String(params.page));
    if (params.pageSize) q.set("pageSize", String(params.pageSize));
    const qs = q.toString();
    return request<Paged<ResumeSummary>>("GET", `/resumes${qs ? `?${qs}` : ""}`, { signal });
  },
  createResume(
    body: { name: string; targetRole?: string | null; templateKey?: string; content?: ResumeContent; design?: ResumeDesign },
    idempotencyKey: string,
  ) {
    return request<Resume>("POST", "/resumes", { body, idempotencyKey });
  },
  getResume(id: string, signal?: AbortSignal) {
    return request<Resume>("GET", `/resumes/${id}`, { signal });
  },
  listRevisions(id: string, signal?: AbortSignal) {
    return request<{ items: RevisionSummary[] }>("GET", `/resumes/${id}/revisions`, { signal });
  },
  getRevision(id: string, revisionId: string, signal?: AbortSignal) {
    return request<RevisionContent>("GET", `/resumes/${id}/revisions/${revisionId}`, { signal });
  },
  saveResume(id: string, body: { name: string; content: ResumeContent; design: ResumeDesign }, etag: string, signal?: AbortSignal) {
    return request<SaveResult>("PUT", `/resumes/${id}`, { body, ifMatch: etag, signal });
  },
  patchResume(id: string, body: { name?: string; targetRole?: string }, etag: string) {
    return request<ResumeSummary>("PATCH", `/resumes/${id}`, { body, ifMatch: etag });
  },
  duplicateResume(id: string) {
    return request<Resume>("POST", `/resumes/${id}/duplicate`, { body: {} });
  },
  archiveResume(id: string) {
    return request<ResumeSummary>("POST", `/resumes/${id}/archive`);
  },
  restoreResume(id: string) {
    return request<ResumeSummary>("POST", `/resumes/${id}/restore`);
  },
  /** Deletes a resume for good. One that is not archived is only deleted with `evenIfActive`, after the person has confirmed. */
  deleteResume(id: string, evenIfActive = false) {
    return request<void>("DELETE", `/resumes/${id}${evenIfActive ? "?active=true" : ""}`);
  },
  listTemplates(signal?: AbortSignal) {
    return request<{ items: Template[] }>("GET", "/templates", { signal });
  },
  createExport(resumeId: string, body: { revisionId?: string; formats: string[]; overflowPolicy: "block" | "accept" }) {
    return request<ExportJob>("POST", `/resumes/${resumeId}/exports`, { body });
  },
  getExport(id: string, signal?: AbortSignal) {
    return request<ExportJob>("GET", `/exports/${id}`, { signal });
  },
  cancelExport(id: string) {
    return request<ExportJob>("POST", `/exports/${id}/cancel`);
  },
  retryExport(id: string) {
    return request<ExportJob>("POST", `/exports/${id}/retry`);
  },
  acceptOverflow(id: string) {
    return request<ExportJob>("POST", `/exports/${id}/accept-overflow`);
  },
  /** How far the signed-in person has got in each lesson. */
  getLearningProgress(signal?: AbortSignal) {
    return request<{ items: { lesson: string; step: number; done: boolean }[] }>("GET", "/learning/progress", { signal });
  },
  saveLessonProgress(lesson: string, body: { step: number; done: boolean }) {
    return request<{ lesson: string; step: number; done: boolean }>("PUT", `/learning/progress/${encodeURIComponent(lesson)}`, { body });
  },
  // ---- Job requirements from email (ADR 0039) ----
  getMail(signal?: AbortSignal) {
    return request<MailStatus>("GET", "/mail", { signal });
  },
  setMailDigest(body: { on: boolean; hour: number; timeZone: string }) {
    return request<MailStatus>("PUT", "/mail/digest", { body });
  },
  /** Where on Google's site to send the person to allow read access. */
  getGmailConnectUrl() {
    return request<{ url: string }>("GET", "/mail/gmail/connect");
  },
  disconnectGmail() {
    return request<MailStatus>("DELETE", "/mail/gmail");
  },
  /** Looks at the connected inbox now. A few a day. `toPrepare` names the new requirements a reply should now be prepared for. */
  checkMail() {
    return request<{ checked: number; found: number; toPrepare?: string[] }>("POST", "/mail/check");
  },
  setMailAutoPrepare(body: { on: boolean; minTopStrengths: number }) {
    return request<MailStatus>("PUT", "/mail/auto-prepare", { body });
  },
  /** Whether a Gmail check also reads the Promotions tab. */
  setGmailPromotions(on: boolean) {
    return request<MailStatus>("PUT", "/mail/gmail/promotions", { body: { on } });
  },
  /** Tailors the resume, writes the reply and leaves it in the person's Gmail as a draft. Slow: several AI runs. */
  prepareJobLead(id: string) {
    return request<JobLead>("POST", `/mail/leads/${id}/prepare`);
  },
  listJobLeads(signal?: AbortSignal) {
    return request<{ items: JobLead[] }>("GET", "/mail/leads", { signal });
  },
  getJobLead(id: string, signal?: AbortSignal) {
    return request<JobLead>("GET", `/mail/leads/${id}`, { signal });
  },
  /** Makes the requirement one of the person's jobs. */
  addJobLead(id: string) {
    return request<JobLead>("POST", `/mail/leads/${id}/add`);
  },
  dismissJobLead(id: string, dismissed: boolean) {
    return request<JobLead>("POST", `/mail/leads/${id}/${dismissed ? "dismiss" : "restore"}`);
  },
  /** Forgets everything kept about the account's email. */
  deleteMail() {
    return request<void>("DELETE", "/mail");
  },
  /** Forgets all lesson progress for the signed-in person. */
  resetLearningProgress() {
    return request<void>("DELETE", "/learning/progress");
  },
  /** Whether this copy can run code on the code-running service, in which languages, and how many runs are left today. */
  getCodeRunner(signal?: AbortSignal) {
    return request<{ configured: boolean; languages: string[]; runsLeftToday: number }>("GET", "/learning/run", { signal });
  },
  /** Compiles and runs a program on the code-running service. One of the day's runs. */
  runOnService(body: { language: string; code: string }) {
    return request<{ outcome: "ok" | "compile_error" | "runtime_error" | "timed_out"; stdout: string; stderr: string; compileOutput: string; timeMs: number | null; runsLeftToday: number }>("POST", "/learning/run", { body });
  },
  /** Lessons written by AI: the published ones, and for the owner their drafts too. */
  getGeneratedLessons(signal?: AbortSignal) {
    return request<{ items: GeneratedLesson[] }>("GET", "/learning/lessons", { signal });
  },
  /** Owner only. One AI run; the lesson comes back as a draft. */
  writeLesson(body: { course: string; courseTitle: string; module: string; moduleTitle: string; kind: "code" | "system"; topic: string; existing: { slug: string; title: string }[] }) {
    return request<GeneratedLesson>("POST", "/learning/lessons", { body });
  },
  publishLesson(id: string, publish: boolean) {
    return request<GeneratedLesson>("POST", `/learning/lessons/${id}/${publish ? "publish" : "unpublish"}`);
  },
  deleteGeneratedLesson(id: string) {
    return request<void>("DELETE", `/learning/lessons/${id}`);
  },
  getReplyDetails(signal?: AbortSignal) {
    return request<ReplyDetails>("GET", "/reply-details", { signal });
  },
  saveReplyDetails(body: ReplyDetails) {
    return request<ReplyDetails>("PUT", "/reply-details", { body });
  },
  /** The recruiter's email and the latest reply kept for a job. */
  getReply(positionId: string, signal?: AbortSignal) {
    return request<PositionReply>("GET", `/positions/${positionId}/reply`, { signal });
  },
  /** Writes a reply for the job. Nothing is sent to the recruiter: the text comes back for the person to send. */
  writeReply(positionId: string, recruiterEmail: string) {
    return request<Reply>("POST", `/positions/${positionId}/reply`, { body: { recruiterEmail } });
  },
  /** What would be sent for a job-email reply: the recipient (read-only), the attachment, warnings, and whether Send is possible. */
  getReplySendPreview(positionId: string, signal?: AbortSignal) {
    return request<ReplySendPreview>("GET", `/positions/${positionId}/reply/send-preview`, { signal });
  },
  /** Sends the reply, once, on the person's press. The recipient is never in the body: the server derives it. */
  sendReply(positionId: string, body: { subject: string; body: string; clientKey: string; previewToken: string }) {
    return request<ReplySendResult>("POST", `/positions/${positionId}/reply/send`, { body });
  },
  /** The person's own word about a send Gmail did not confirm: it was sent, or it was not. Sends nothing. Returns the new preview. */
  resolveReplySend(positionId: string, body: { sendId: string; outcome: "sent" | "not_sent" }) {
    return request<ReplySendPreview>("POST", `/positions/${positionId}/reply/send-resolve`, { body });
  },
  /** The interview preparation kept for a job, if one has been made. */
  getInterviewPrep(positionId: string, signal?: AbortSignal) {
    return request<{ prep: InterviewPrep | null }>("GET", `/positions/${positionId}/prep`, { signal });
  },
  /** Makes the interview preparation for a job from the profile as it is now. One use of the AI allowance. */
  prepareInterview(positionId: string) {
    return request<InterviewPrep>("POST", `/positions/${positionId}/prep`, {});
  },
  /** Explains one topic of the preparation in depth, and keeps it. One use of the AI allowance. Returns the whole preparation. */
  explainPrepTopic(positionId: string, topic: string, more = false) {
    return request<InterviewPrep>("POST", `/positions/${positionId}/prep/explain`, { body: { topic, more } });
  },
  /** Adds further questions (of one kind, if given) or further topics to the preparation. One use of the AI allowance. */
  morePrep(positionId: string, what: "questions" | "topics", kind?: string) {
    return request<InterviewPrep>("POST", `/positions/${positionId}/prep/more`, { body: { what, kind: kind || null } });
  },
  /** Writes a full answer to one question of the preparation, and keeps it. One use of the AI allowance. Returns the whole preparation. */
  answerPrepQuestion(positionId: string, question: string) {
    return request<InterviewPrep>("POST", `/positions/${positionId}/prep/answer`, { body: { question } });
  },
  /** A few listings for a visitor trying the application without an account. Needs a free try session; tightly limited. */
  previewJobs(keywords: string, location: string) {
    const query = new URLSearchParams({ keywords, ...(location ? { location } : {}) });
    return request<JobPreview>("GET", `/job-search/preview?${query.toString()}`);
  },
  /** One of the listings a preview showed, in full. A free try opens two different ones; it never costs a search. */
  openPreviewJob(keywords: string, location: string, id: string) {
    const query = new URLSearchParams({ keywords, ...(location ? { location } : {}), id });
    return request<JobPreviewDetail>("GET", `/job-search/preview/listing?${query.toString()}`);
  },
  /** A short preview of interview preparation for a visitor: from a job description, or from a role, skill or topic. */
  previewInterviewPrep(body: { description: string; topic: string }) {
    return request<PrepPreview>("POST", "/interview-prep/preview", { body });
  },
  /** Which resume is the base one, and which job each tailored or uploaded resume belongs to. */
  resumeLinks(signal?: AbortSignal) {
    return request<ResumeLinks>("GET", "/resume-links", { signal });
  },
  getProfile(signal?: AbortSignal) {
    return request<ProfileDto>("GET", "/profile", { signal });
  },
  saveProfile(body: ReturnType<typeof toSaveBody> & { jobType?: JobType }, etag: string) {
    return request<ProfileDto>("PUT", "/profile", { body, ifMatch: etag });
  },
  // ---- Full profile records (ADR 0054). Each write needs the profile's current ETag and returns the whole profile with its new one. ----
  addProfileRecord<T>(section: RecordSection, body: T, etag: string) {
    return request<ProfileDto>("POST", `/profile/${section}`, { body, ifMatch: etag });
  },
  saveProfileRecord<T>(section: RecordSection, id: string, body: T, etag: string) {
    return request<ProfileDto>("PUT", `/profile/${section}/${id}`, { body, ifMatch: etag });
  },
  deleteProfileRecord(section: RecordSection, id: string, etag: string) {
    return request<ProfileDto>("DELETE", `/profile/${section}/${id}`, { ifMatch: etag });
  },
  /** `ids` must name every record of the section exactly once. */
  reorderProfileRecords(section: RecordSection, ids: string[], etag: string) {
    return request<ProfileDto>("PUT", `/profile/${section}/order`, { body: { ids }, ifMatch: etag });
  },
  /** "Fill from my base resume": a proposal built from the stored resume, no AI. Nothing is stored by this call. */
  readBaseResume(signal?: AbortSignal) {
    return request<ResumeImport>("GET", "/profile/import/base-resume", { signal });
  },
  /** Adds or updates the reviewed items in one save. Never deletes anything. */
  applyProfileImport(body: ApplyImport, etag: string) {
    return request<ProfileDto>("POST", "/profile/import/apply", { body, ifMatch: etag });
  },
  searchRoles(search: string, signal?: AbortSignal) {
    return request<{ items: RoleMatch[] }>("GET", `/roles?search=${encodeURIComponent(search)}`, { signal });
  },
  /** Suggestions while typing in Profile > Education (ADR 0057). The typed text goes to our own server only. */
  searchInstitutions(search: string, signal?: AbortSignal) {
    return request<{ items: Suggestion[] }>("GET", `/institutions?search=${encodeURIComponent(search)}`, { signal });
  },
  searchDegrees(search: string, signal?: AbortSignal) {
    return request<{ items: Suggestion[] }>("GET", `/degrees?search=${encodeURIComponent(search)}`, { signal });
  },
  searchFieldsOfStudy(search: string, signal?: AbortSignal) {
    return request<{ items: Suggestion[] }>("GET", `/fields-of-study?search=${encodeURIComponent(search)}`, { signal });
  },
  getRoleSkills(code: string, signal?: AbortSignal) {
    return request<RoleSkills>("GET", `/roles/${encodeURIComponent(code)}/skills`, { signal });
  },
  importOptions(signal?: AbortSignal) {
    return request<ImportOptions>("GET", "/profile/import", { signal });
  },
  /** Reads a resume and returns what was found. Nothing is stored by this call. */
  readResume(file: File, signal?: AbortSignal) {
    const form = new FormData();
    form.append("file", file, file.name);
    return request<ResumeImport>("POST", "/profile/import/resume", { form, signal });
  },
  /** Saves the content as a new resume and makes it the base resume. Returns the profile and its new ETag. */
  setBaseResume(content: ResumeContent) {
    return request<ProfileDto>("POST", "/profile/base-resume", { body: { content } });
  },
  getSourceFile(resumeId: string, signal?: AbortSignal) {
    return request<{ sourceFile: SourceFile | null }>("GET", `/resumes/${resumeId}/source-file`, { signal });
  },
  /** Keeps the person's own Word file with a resume, so tailored copies keep its formatting. */
  attachSourceFile(resumeId: string, file: File) {
    const form = new FormData();
    form.append("file", file, file.name);
    return request<{ sourceFile: SourceFile }>("POST", `/resumes/${resumeId}/source-file`, { form });
  },
  removeSourceFile(resumeId: string) {
    return request<void>("DELETE", `/resumes/${resumeId}/source-file`);
  },
  relatedSkills(names: string[], signal?: AbortSignal) {
    return request<{ items: RelatedSkill[] }>("POST", "/skills/related", { body: { names }, signal });
  },
  listPositions(signal?: AbortSignal) {
    return request<{ items: PositionSummary[]; aiEnabled: boolean }>("GET", "/positions", { signal });
  },
  createPosition(body: ReturnType<typeof toCreateBody> & { pageTarget?: number | null; applyUrl?: string | null; source?: string | null; /** The listing it was made from, so opening that listing again leads to this job. */ listingId?: string | null }) {
    return request<Position>("POST", "/positions", { body });
  },
  getPosition(id: string, signal?: AbortSignal) {
    return request<Position>("GET", `/positions/${id}`, { signal });
  },
  /** Reads an uploaded resume and makes it the one this job is tailored from. Slow: the AI reader is used. */
  uploadJobResume(positionId: string, file: File) {
    const form = new FormData();
    form.append("file", file, file.name);
    return request<Position>("POST", `/positions/${positionId}/base-resume`, { form });
  },
  /**
   * Moves a job along the stage track. `on` is when it happened (the interview's date, or the day they applied or closed it);
   * left out, now is used for applied, offer and closed, and an interview has no date. "tailored" cannot be set: it follows from the resume.
   */
  setStage(positionId: string, stage: string, on?: string | null) {
    return request<Position>("PUT", `/positions/${positionId}/stage`, { body: on ? { stage, on } : { stage } });
  },
  /** "You said you sent it": the person's word that they sent the stored reply, with a date (now if none). Nothing is sent by this call. */
  setReplySent(positionId: string, sent: boolean, on?: string | null) {
    return request<PositionReply>("PUT", `/positions/${positionId}/reply/sent`, { body: on ? { sent, on } : { sent } });
  },
  /** Opens a listing from a search: keeps a copy for this person so the page opens after the listing expires. Makes no job. */
  openListing(listingId: string) {
    return request<ListingView>("POST", `/job-search/listings/${encodeURIComponent(listingId)}/open`);
  },
  /** "Not for me" on a listing that is not a job; `undo` brings it back. A kept job is closed or deleted instead. */
  dismissListing(listingId: string, undo = false) {
    return request<ListingView>(undo ? "DELETE" : "POST", `/job-search/listings/${encodeURIComponent(listingId)}/dismiss`);
  },
  /** The ids of the listings dismissed, to leave out of what is new. */
  dismissedListings(signal?: AbortSignal) {
    return request<{ items: string[] }>("GET", "/job-search/dismissed", { signal });
  },
  /** What needs the person and what is new, in numbers. `endOfDay` is where the person's day ends (default: the end of the day in UTC). */
  today(endOfDay?: Date, signal?: AbortSignal) {
    return request<Today>("GET", `/today${endOfDay ? `?endOfDay=${encodeURIComponent(endOfDay.toISOString())}` : ""}`, { signal });
  },
  /** Sets how many pages the tailored resume should be; null for the same as the resume it is tailored from. */
  setPageTarget(positionId: string, pages: number | null) {
    return request<Position>("PUT", `/positions/${positionId}/page-target`, { body: { pages } });
  },
  /** The owner's: the employers' job boards that are read, and how the reading stands. */
  getJobInventory(signal?: AbortSignal) {
    return request<JobInventory>("GET", "/job-inventory", { signal });
  },
  /** Adds the boards proposed to start with, each switched off. */
  seedJobInventory() {
    return request<JobInventory>("POST", "/job-inventory/seed");
  },
  addEmployer(body: { name: string; ats: string; boardId: string }) {
    return request<JobInventory>("POST", "/job-inventory/employers", { body });
  },
  /** Switches one board on or off, or every board when no id is given. */
  /** With no id: every board, or with confirmedOnly only those whose system confirmed the employer's name. */
  enableEmployer(id: string | null, enabled: boolean, confirmedOnly = false) {
    return request<JobInventory>("PUT", id ? `/job-inventory/employers/${id}` : "/job-inventory/employers", { body: confirmedOnly ? { enabled, confirmedOnly } : { enabled } });
  },
  /** Asks for the next employers in the directory to be checked for a board. Answers at once; follow it with getJobInventory. */
  discoverEmployers() {
    return request<JobInventory>("POST", "/job-inventory/discover");
  },
  // ---- Recruiters and networking (ADR 0051) ----
  networkOverview(signal?: AbortSignal) {
    return request<NetworkOverview>("GET", "/network", { signal });
  },
  networkContacts(signal?: AbortSignal) {
    return request<{ items: SavedContact[] }>("GET", "/network/contacts", { signal });
  },
  addContact(body: Partial<ContactForm>) {
    return request<SavedContact>("POST", "/network/contacts", { body });
  },
  updateContact(id: string, body: Partial<ContactForm> & { stage?: string }) {
    return request<SavedContact>("PUT", `/network/contacts/${id}`, { body });
  },
  deleteContact(id: string) {
    return request<void>("DELETE", `/network/contacts/${id}`);
  },
  /** Keeps a published contact, or a recruiter who emailed about a job, in the person's list. */
  saveContact(body: { contactId?: string; leadId?: string; positionId?: string | null }) {
    return request<SavedContact>("POST", "/network/contacts/save", { body });
  },
  linkContactJob(id: string, positionId: string, linked: boolean) {
    return request<SavedContact>("PUT", `/network/contacts/${id}/jobs`, { body: { positionId, linked } });
  },
  writeOutreach(contactId: string, kind: string, positionId: string | null) {
    return request<Outreach>("POST", `/network/contacts/${contactId}/messages`, { body: { kind, positionId } });
  },
  outreachMessages(contactId?: string, signal?: AbortSignal) {
    return request<{ items: Outreach[] }>("GET", contactId ? `/network/messages?contactId=${contactId}` : "/network/messages", { signal });
  },
  updateOutreach(id: string, body: { sent?: boolean; responded?: boolean; responseNote?: string }) {
    return request<Outreach>("PUT", `/network/messages/${id}`, { body });
  },
  deleteOutreach(id: string) {
    return request<void>("DELETE", `/network/messages/${id}`);
  },
  /** A draft in the person's own Gmail; nothing is sent. */
  draftOutreach(id: string) {
    return request<Outreach>("POST", `/network/messages/${id}/draft`);
  },
  reminders(all = false, signal?: AbortSignal) {
    return request<{ items: Reminder[] }>("GET", all ? "/network/reminders?all=true" : "/network/reminders", { signal });
  },
  addReminder(contactId: string, dueAt: string, note: string) {
    return request<Reminder>("POST", `/network/contacts/${contactId}/reminders`, { body: { dueAt, note } });
  },
  completeReminder(id: string, done: boolean) {
    return request<Reminder>("PUT", `/network/reminders/${id}`, { body: { done } });
  },
  deleteReminder(id: string) {
    return request<void>("DELETE", `/network/reminders/${id}`);
  },
  searchRecruiters(query: { company?: string; role?: string; industry?: string; specialization?: string; location?: string }, signal?: AbortSignal) {
    const params = new URLSearchParams(Object.entries(query).filter(([, v]) => v && v.trim()) as [string, string][]);
    return request<NetworkSearch>("GET", `/network/search?${params.toString()}`, { signal });
  },
  jobRecruiters(positionId: string, signal?: AbortSignal) {
    return request<JobRecruiters>("GET", `/positions/${positionId}/recruiters`, { signal });
  },
  getAcquisitionMetrics(signal?: AbortSignal) {
    return request<AcquisitionMetrics>("GET", "/job-inventory/metrics", { signal });
  },
  /** Asks for the boards switched on to be read (or one). Answers at once; ask getJobInventory to follow it. */
  readJobBoards(employerId: string | null = null) {
    return request<JobInventory>("POST", "/job-inventory/run", { body: { employerId } });
  },
  /** Temporary: time and tokens for recent AI calls, to compare models. */
  getAiUsage(signal?: AbortSignal) {
    return request<AiUsage>("GET", "/ai-usage", { signal });
  },
  /** Replaces the positions added for this job. They appear only in the resume tailored for it. */
  setExperiences(positionId: string, experiences: JobExperience[]) {
    return request<Position>("PUT", `/positions/${positionId}/experiences`, { body: { experiences } });
  },
  /** Goes back to tailoring this job from the profile's base resume. */
  clearJobResume(positionId: string) {
    return request<Position>("DELETE", `/positions/${positionId}/base-resume`);
  },
  /** Deletes the job. With `withResumes`, the resumes made for it (tailored for it, or uploaded for it) are deleted too. */
  deletePosition(id: string, withResumes = false, keepalive = false) {
    return request<void>("DELETE", `/positions/${id}${withResumes ? "?resumes=true" : ""}`, { keepalive });
  },
  /** The one list on Jobs: jobs, job emails not yet added, and opened search results not kept. */
  getJobs(params: { filter?: JobFilter; kind?: KindOfJob | null; page?: number; pageSize?: number }, signal?: AbortSignal) {
    const q = new URLSearchParams();
    if (params.filter && params.filter !== "all") q.set("filter", params.filter);
    if (params.kind) q.set("kind", params.kind);
    if (params.page && params.page > 1) q.set("page", String(params.page));
    if (params.pageSize) q.set("pageSize", String(params.pageSize));
    const qs = q.toString();
    return request<JobList>("GET", `/jobs${qs ? `?${qs}` : ""}`, { signal });
  },
  /** Tailor and draft a reply for a job email, in the background. Never sends. Returns the status at once. */
  startPrepareLead(leadId: string) {
    return request<PrepareStatus>("POST", `/mail/leads/${leadId}/prepare-start`);
  },
  prepareLeadStatus(leadId: string, signal?: AbortSignal) {
    return request<PrepareStatus>("GET", `/mail/leads/${leadId}/prepare-status`, { signal });
  },
  /** Compares the position with the profile. With an AI key configured this runs the agent and can take a while. */
  /** Looks the position's client up on the web. Sends only the client name and job title. */
  /** `fresh` searches the web again; otherwise a brief found in the last 30 days for this client is used again. */
  researchClient(id: string, fresh = false) {
    return request<ClientBrief>("POST", `/positions/${id}/client-research${fresh ? "?fresh=true" : ""}`);
  },
  getTailoring(positionId: string, signal?: AbortSignal) {
    return request<{ tailoring: Tailoring | null; aiEnabled: boolean }>("GET", `/positions/${positionId}/tailoring`, { signal });
  },
  /** Proposes changes to the base resume for this position. Nothing is changed until some are applied. */
  /** `fresh` asks the AI agent again; otherwise wording it already proposed for this resume and job is used again. */
  proposeTailoring(positionId: string, fresh = false) {
    return request<Tailoring>("POST", `/positions/${positionId}/tailoring${fresh ? "?fresh=true" : ""}`);
  },
  /** Creates a new resume from the base resume with the accepted changes. The base resume is not changed. */
  /** `edits` is the person's own wording for some of the accepted changes (a reworded point, a new point, the summary); it is used instead of the suggestion. */
  applyTailoring(positionId: string, tailoringId: string, accepted: string[], edits?: Record<string, string>) {
    return request<Tailoring>("POST", `/positions/${positionId}/tailoring/${tailoringId}/apply`, { body: edits ? { accepted, edits } : { accepted } });
  },
  /** Changes which of the applied changes are in use on the tailored resume. No AI. Edits made by hand are kept and listed in `kept`. */
  adjustTailoring(positionId: string, tailoringId: string, accepted: string[], readd: string[] = []) {
    // `readd`: points the person ticked again after seeing them marked not used (taken out by hand). Only those are ever put back.
    return request<TailoringAdjust>("PUT", `/positions/${positionId}/tailoring/${tailoringId}/decisions`, { body: readd.length > 0 ? { accepted, readd } : { accepted } });
  },
  /** One step from a listing: the job (or the one already made for that posting) and a tailoring proposal. */
  tailorFromListing(body: ReturnType<typeof toCreateBody> & { pageTarget?: number | null; applyUrl?: string | null; source?: string | null; /** The listing it was made from, so opening that listing again leads to this job. */ listingId?: string | null }) {
    return request<ListingTailor>("POST", "/positions/from-listing", { body });
  },
  /** Saves the ticked gaps to the profile as skills and returns the analysis scored again. */
  confirmExperience(id: string, have: string[]) {
    return request<JobAnalysis>("POST", `/positions/${id}/analysis/confirm`, { body: { have } });
  },
  analyzePosition(id: string, signal?: AbortSignal) {
    return request<JobAnalysis>("POST", `/positions/${id}/analysis`, { signal });
  },
  artifactUrl(id: string, inline = false) {
    return `${BASE}/artifacts/${id}/download${inline ? "?inline=1" : ""}`;
  },
};

/** Human-readable message for any thrown value. */
/** The server is asking this person to slow down (opening and dismissing listings are limited per minute). */
export const isRateLimited = (e: unknown): boolean => e instanceof ApiError && (e.status === 429 || e.code === "rate_limited");
export const SLOW_DOWN = "Too many at once. Try again in a minute.";

export function describeError(e: unknown): string {
  if (e instanceof ApiError || e instanceof NetworkError) return e.message;
  return COULD_NOT_FINISH;
}
