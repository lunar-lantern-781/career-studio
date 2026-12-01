// Positions (jobs being considered) and their analysis. Pure helpers; mirrors docs/contracts/api-v1.md.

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
}

/** Only ordinary web links are ever rendered as links, whatever the server sent. */
export const isWebLink = (url: string) => /^https?:\/\//i.test(url);

export const POSITION_LIMITS = { maxTitle: 200, maxClient: 200, minDescription: 50, maxDescription: 20_000 } as const;

export interface PositionForm {
  title: string;
  clientName: string;
  description: string;
}

export type PositionErrors = Partial<Record<keyof PositionForm, string>>;

export function validatePosition(form: PositionForm): PositionErrors {
  const errors: PositionErrors = {};
  const title = form.title.trim();
  const description = form.description.trim();
  if (!title) errors.title = "Enter the job title.";
  else if (title.length > POSITION_LIMITS.maxTitle) errors.title = `Job title must be ${POSITION_LIMITS.maxTitle} characters or fewer.`;
  if (form.clientName.trim().length > POSITION_LIMITS.maxClient)
    errors.clientName = `Client name must be ${POSITION_LIMITS.maxClient} characters or fewer.`;
  if (description.length < POSITION_LIMITS.minDescription) errors.description = "Paste the job description (at least a few sentences).";
  else if (description.length > POSITION_LIMITS.maxDescription)
    errors.description = `The job description must be ${POSITION_LIMITS.maxDescription.toLocaleString("en-US")} characters or fewer.`;
  return errors;
}

export const toCreateBody = (form: PositionForm) => ({
  title: form.title.trim(),
  clientName: form.clientName.trim() || null,
  description: form.description.trim(),
});

/** Server field errors (keyed like the request body) onto the form's fields; anything else is returned as general messages. */
export function mapPositionErrors(server: Record<string, string[]>): { errors: PositionErrors; other: string[] } {
  const errors: PositionErrors = {};
  const other: string[] = [];
  for (const [path, messages] of Object.entries(server)) {
    const message = messages[0] ?? "Invalid value.";
    if (path === "title" || path === "clientName" || path === "description") errors[path] = message;
    else other.push(message);
  }
  return { errors, other };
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
  analysis.method === "ai" ? `Analysed by the AI agent${analysis.model ? ` (${analysis.model})` : ""}` : "Basic analysis (named skills only)";
