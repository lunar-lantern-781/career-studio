// Mirrors docs/contracts/api-v1.md and database-schema.md (content/design schemas).

export type SectionType =
  | "summary"
  | "experience"
  | "education"
  | "skills"
  | "projects"
  | "certifications"
  | "custom";

export interface Bullet {
  id: string;
  text: string;
}

export interface Entry {
  id: string;
  fields: Record<string, string>;
  bullets: Bullet[];
}

export interface Section {
  id: string;
  type: SectionType;
  title: string;
  visible: boolean;
  entries: Entry[];
}

export interface Contact {
  fullName: string;
  email: string;
  phone: string;
  location: string;
  linkedin: string;
  portfolio: string;
}

export interface ResumeContent {
  schemaVersion: number;
  contact: Contact;
  sections: Section[];
}

export interface ResumeDesign {
  templateId: string;
  templateVersion: number;
  paperSize: "letter" | "a4";
  fontFamily: string;
  bodyPt: number;
  headingPt: number;
  marginsIn: number;
  lineSpacing: number;
  paragraphSpacingPt: number;
  sectionOrder: string[];
  accentColor: string;
  pageTarget: 1 | 2 | null;
}

export interface Issue {
  code: string;
  severity: "error" | "warning";
  message: string;
  sectionId?: string | null;
  entryId?: string | null;
  field?: string | null;
}

export interface Resume {
  id: string;
  name: string;
  targetRole: string | null;
  status: "draft" | "archived";
  revisionId: string;
  revisionNo: number;
  updatedAt: string;
  content: ResumeContent;
  design: ResumeDesign;
  issues: Issue[];
}

export interface ArtifactRef {
  id: string;
  format: "docx" | "pdf";
}

export interface ResumeSummary {
  id: string;
  name: string;
  targetRole: string | null;
  status: "draft" | "archived";
  revisionNo: number;
  updatedAt: string;
  etag: string;
  latestExport: { jobId: string; revisionNo: number; pageCount: number | null; artifacts: ArtifactRef[] } | null;
}

export interface Paged<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

export interface Template {
  key: string;
  version: number;
  name: string;
  defaults: ResumeDesign;
}

export interface RevisionSummary {
  id: string;
  revisionNo: number;
  createdAt: string;
  createdBy: string;
}

/** One earlier version in full. */
export interface RevisionContent {
  id: string;
  revisionNo: number;
  createdAt: string;
  content: ResumeContent;
  design: ResumeDesign;
}

export interface SaveResult {
  revisionId: string;
  revisionNo: number;
  updatedAt: string;
  design: ResumeDesign;
  issues: Issue[];
}

export interface ExportArtifact {
  id: string;
  format: "docx" | "pdf" | "png";
  pageNo: number | null;
  fileName: string;
  bytes: number;
  downloadUrl: string;
}

export interface ExportJob {
  id: string;
  resumeId: string;
  revisionId: string;
  revisionNo: number;
  isCurrentRevision: boolean;
  status: "queued" | "running" | "ready" | "failed" | "cancelled";
  errorCode: string | null;
  pageCount: number | null;
  pageTarget: number | null;
  overflow: boolean;
  overflowAccepted: boolean;
  warnings: { code: string; message: string }[];
  artifacts: ExportArtifact[];
}
