import { describe, expect, it } from "vitest";
import { DEFAULT_FORMAT, DOWNLOAD_FORMATS, downloadUrl, fileNameFromDisposition, formatName, fileKindOf, isSafePreviewLink, layoutNote, originalFormatNote, sourceFileStatus } from "./download";

describe("download formats", () => {
  it("offers Word first and as the default", () => {
    expect(DOWNLOAD_FORMATS.map((f) => f.value)).toEqual(["docx", "pdf"]);
    expect(DEFAULT_FORMAT).toBe("docx");
    expect([formatName("docx"), formatName("pdf")]).toEqual(["Word", "PDF"]);
  });

  it("builds the download address", () => {
    expect(downloadUrl("abc", "pdf")).toBe("/api/v1/resumes/abc/download?format=pdf");
  });
});

describe("fileNameFromDisposition", () => {
  it("prefers the UTF-8 name", () => {
    expect(fileNameFromDisposition("attachment; filename=\"R_sum_.docx\"; filename*=UTF-8''R%C3%A9sum%C3%A9%20one.docx")).toBe("Résumé one.docx");
  });

  it("reads quoted and bare names", () => {
    expect(fileNameFromDisposition('attachment; filename="Base resume.pdf"')).toBe("Base resume.pdf");
    expect(fileNameFromDisposition("attachment; filename=Base.pdf")).toBe("Base.pdf");
  });

  it("falls back when the UTF-8 name is malformed, and returns null when there is none", () => {
    expect(fileNameFromDisposition("attachment; filename=\"ok.pdf\"; filename*=UTF-8''%E0%A4%A")).toBe("ok.pdf");
    expect(fileNameFromDisposition("attachment")).toBeNull();
    expect(fileNameFromDisposition(null)).toBeNull();
  });
});

describe("original formatting", () => {
  const kept = { fileName: "My resume.docx", kind: "docx" as const, current: true, createdAt: "2026-12-01T00:00:00Z" };

  it("says which formatting tailored copies will have", () => {
    expect(sourceFileStatus(kept)).toMatchObject({ title: "Formatting: your own." });
    expect(sourceFileStatus(kept).detail).toContain("My resume.docx is kept");
    expect(sourceFileStatus(null).title).toBe("Formatting: standard layout.");
    expect(sourceFileStatus(null).detail).toContain("Attach the Word (.docx) file");
    expect(sourceFileStatus({ ...kept, current: false }).detail).toContain("no longer matches your base resume");
  });

  it("notes the layout of each format only when the person's own file is in use", () => {
    expect(layoutNote(kept)).toBe("Word keeps the formatting of your own file. PDF uses the standard layout.");
    expect(layoutNote({ ...kept, current: false })).toBeNull();
    expect(layoutNote(null)).toBeNull();
  });

  it("reports whether a tailored resume kept the formatting", () => {
    expect(originalFormatNote(true)).toContain("keeps the formatting of the resume you uploaded");
    expect(originalFormatNote(false)).toContain("uses the standard layout instead");
    expect(originalFormatNote(null)).toBeNull();
    expect(originalFormatNote(undefined)).toBeNull();
  });
});

describe("kept PDF files and previews", () => {
  const pdf = { fileName: "My resume.pdf", kind: "pdf" as const, current: true, createdAt: "2026-12-01T00:00:00Z" };

  it("says a kept PDF can be viewed but cannot carry formatting", () => {
    expect(sourceFileStatus(pdf).title).toBe("Formatting: standard layout.");
    expect(sourceFileStatus(pdf).detail).toContain("a PDF cannot be edited");
    expect(layoutNote(pdf)).toBe("PDF is your own file, exactly as uploaded. Word uses the standard layout.");
  });

  it("recognises Word and PDF files by name", () => {
    expect([fileKindOf("a.DOCX"), fileKindOf("b.pdf"), fileKindOf("c.doc"), fileKindOf("docx")]).toEqual(["docx", "pdf", null, null]);
  });

  it("keeps only web and mail links clickable in a preview", () => {
    for (const ok of ["https://example.com", "HTTP://example.com/x", "mailto:avery@example.com"]) expect(isSafePreviewLink(ok)).toBe(true);
    for (const bad of ["javascript:alert(1)", "data:text/html,x", "file:///etc/passwd", "#top", "", null]) expect(isSafePreviewLink(bad)).toBe(false);
  });
});
