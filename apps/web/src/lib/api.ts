import type {
  ExportJob,
  Issue,
  Paged,
  Resume,
  ResumeContent,
  ResumeDesign,
  ResumeSummary,
  SaveResult,
  Template,
} from "./types";
import type { ResumeLinks } from "./library";
import type { SourceFile } from "./download";
import type { ClientBrief, JobAnalysis, JobExperience, Position, PositionSummary, Tailoring, toCreateBody } from "./jobs";
import type { ImportOptions, ProfileDto, RelatedSkill, ResumeImport, RoleMatch, RoleSkills, toSaveBody } from "./profile";

/** A response the server produced (RFC 7807 problem). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly errors: Record<string, string[]> = {},
    readonly issues: Issue[] = [],
    readonly traceId?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** The request never produced a usable response (offline, server down, proxy error). */
export class NetworkError extends Error {
  constructor(message = "Could not reach the server.") {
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
}

const BASE = "/api/v1";

export function parseProblem(status: number, body: unknown): ApiError {
  const p = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const code = typeof p.code === "string" ? p.code : "unexpected_error";
  const message =
    typeof p.detail === "string" ? p.detail : typeof p.title === "string" ? p.title : "Something went wrong. Try again.";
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
    if (!isJson && response.status >= 500) throw new NetworkError("The server is unavailable.");
    const body: unknown = isJson ? await response.json().catch(() => null) : null;
    throw parseProblem(response.status, body);
  }

  const data = response.status === 204 || !isJson ? (undefined as T) : ((await response.json()) as T);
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

export interface AiUsage {
  calls: AiCall[];
  totals: { task: string; model: string; calls: number; averageSeconds: number; inputTokens: number; outputTokens: number; cost: number | null }[];
}

export const api = {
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
  /** Which resume is the base one, and which job each tailored or uploaded resume belongs to. */
  resumeLinks(signal?: AbortSignal) {
    return request<ResumeLinks>("GET", "/resume-links", { signal });
  },
  getProfile(signal?: AbortSignal) {
    return request<ProfileDto>("GET", "/profile", { signal });
  },
  saveProfile(body: ReturnType<typeof toSaveBody>, etag: string) {
    return request<ProfileDto>("PUT", "/profile", { body, ifMatch: etag });
  },
  searchRoles(search: string, signal?: AbortSignal) {
    return request<{ items: RoleMatch[] }>("GET", `/roles?search=${encodeURIComponent(search)}`, { signal });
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
  createPosition(body: ReturnType<typeof toCreateBody> & { pageTarget?: number | null }) {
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
  /** Sets how many pages the tailored resume should be; null for the same as the resume it is tailored from. */
  setPageTarget(positionId: string, pages: number | null) {
    return request<Position>("PUT", `/positions/${positionId}/page-target`, { body: { pages } });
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
  deletePosition(id: string, withResumes = false) {
    return request<void>("DELETE", `/positions/${id}${withResumes ? "?resumes=true" : ""}`);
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
  applyTailoring(positionId: string, tailoringId: string, accepted: string[]) {
    return request<Tailoring>("POST", `/positions/${positionId}/tailoring/${tailoringId}/apply`, { body: { accepted } });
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
export function describeError(e: unknown): string {
  if (e instanceof ApiError || e instanceof NetworkError) return e.message;
  return "Something went wrong. Try again.";
}
