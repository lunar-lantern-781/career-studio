// Downloading a resume as a file. The server makes the file on request; nothing is stored.
import { NetworkError, parseProblem } from "./api";

export type DownloadFormat = "docx" | "pdf";

/** Word comes first and is the default: it is what recruiters and applicant tracking systems handle best. */
export const DOWNLOAD_FORMATS: { value: DownloadFormat; label: string; hint: string }[] = [
  { value: "docx", label: "Word (.docx)", hint: "Best for job applications" },
  { value: "pdf", label: "PDF", hint: "Looks the same everywhere" },
];

export const DEFAULT_FORMAT: DownloadFormat = "docx";

export const formatName = (format: DownloadFormat) => (format === "pdf" ? "PDF" : "Word");

export const downloadUrl = (resumeId: string, format: DownloadFormat) => `/api/v1/resumes/${resumeId}/download?format=${format}`;

/** The person's own Word file kept with a resume, whose formatting Word downloads of it keep. */
export type FileKind = "docx" | "pdf";

/** The kind of a chosen file, from its name; null for anything that is not a Word or PDF file. */
export const fileKindOf = (name: string): FileKind | null => {
  const lower = name.toLowerCase();
  return lower.endsWith(".docx") ? "docx" : lower.endsWith(".pdf") ? "pdf" : null;
};

/** Links inside a previewed document stay clickable only if they are ordinary web or mail links. */
export const isSafePreviewLink = (href: string | null) => !!href && /^(https?:\/\/|mailto:)/i.test(href.trim());

export const sourceFileContentUrl = (resumeId: string) => `/api/v1/resumes/${resumeId}/source-file/content`;

/** Fetches the kept file so it can be shown. */
export async function fetchSourceFile(resumeId: string): Promise<Blob> {
  let response: Response;
  try {
    response = await fetch(sourceFileContentUrl(resumeId), { cache: "no-store" });
  } catch {
    throw new NetworkError();
  }
  if (!response.ok) {
    const isJson = (response.headers.get("content-type") ?? "").includes("json");
    if (!isJson && response.status >= 500) throw new NetworkError("The server is unavailable.");
    throw parseProblem(response.status, isJson ? await response.json().catch(() => null) : null);
  }
  return response.blob();
}

export interface SourceFile {
  fileName: string;
  /** Only a Word file can be edited, so only it lets tailored copies keep the formatting. */
  kind: FileKind;
  /** False once the resume has been changed since the file was attached: the file is then no longer used. */
  current: boolean;
  createdAt: string;
  /** Only when just attached: how many parts of the resume were found in the file. */
  found?: number | null;
  total?: number | null;
}

/** What to tell the person about the formatting tailored copies of a base resume will have. */
export function sourceFileStatus(file: SourceFile | null): { title: string; detail: string } {
  if (!file)
    return {
      title: "Formatting: standard layout.",
      detail: "No file is kept with your base resume. Attach the Word (.docx) file you made it from and tailored copies will keep its fonts, spacing and layout.",
    };
  if (file.kind === "pdf")
    return {
      title: "Formatting: standard layout.",
      detail: `${file.fileName} is kept so you can look at it and download it, but a PDF cannot be edited. Upload the Word version instead and tailored copies will keep its formatting.`,
    };
  if (!file.current)
    return {
      title: "Formatting: standard layout.",
      detail: `${file.fileName} no longer matches your base resume, which has changed since. Attach the current version to keep its formatting.`,
    };
  return { title: "Formatting: your own.", detail: `${file.fileName} is kept. Tailored copies downloaded as Word keep its fonts, spacing and layout.` };
}

/** One line under the format question saying which layout each format will have for this resume. */
export const layoutNote = (file: SourceFile | null | undefined) =>
  !file?.current
    ? null
    : file.kind === "pdf"
      ? "PDF is your own file, exactly as uploaded. Word uses the standard layout."
      : "Word keeps the formatting of your own file. PDF uses the standard layout.";

/** After a tailored resume is created: whether its Word file kept the uploaded file's formatting. */
export function originalFormatNote(originalFormat: boolean | null | undefined): string | null {
  if (originalFormat === true) return "The Word file keeps the formatting of the resume you uploaded.";
  if (originalFormat === false)
    return "The formatting of your uploaded file could not be kept, because a change could not be placed in it with certainty. This resume uses the standard layout instead.";
  return null;
}

/** The file name from a Content-Disposition header: the UTF-8 form if present, else the plain one. */
export function fileNameFromDisposition(header: string | null): string | null {
  if (!header) return null;
  const star = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(header);
  if (star?.[1]) {
    try {
      return decodeURIComponent(star[1].trim());
    } catch {
      // fall through to the plain form
    }
  }
  const plain = /filename\s*=\s*("([^"]*)"|[^;]+)/i.exec(header);
  const name = (plain?.[2] ?? plain?.[1] ?? "").trim();
  return name || null;
}

/** Fetches the file and hands it to the browser to save. Returns the file name used. */
export async function downloadResume(resumeId: string, format: DownloadFormat): Promise<string> {
  let response: Response;
  try {
    response = await fetch(downloadUrl(resumeId, format), { cache: "no-store" });
  } catch {
    throw new NetworkError();
  }
  if (!response.ok) {
    const isJson = (response.headers.get("content-type") ?? "").includes("json");
    if (!isJson && response.status >= 500) throw new NetworkError("The server is unavailable.");
    throw parseProblem(response.status, isJson ? await response.json().catch(() => null) : null);
  }

  const name = fileNameFromDisposition(response.headers.get("content-disposition")) ?? `Resume.${format}`;
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return name;
}
