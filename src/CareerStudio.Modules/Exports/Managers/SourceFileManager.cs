using CareerStudio.Modules.Exports.BusinessObjects;
using CareerStudio.Modules.Profiles.BusinessObjects;
using CareerStudio.Modules.Resumes.BusinessObjects;
using CareerStudio.Modules.Resumes.DataObjects;
using CareerStudio.Modules.Resumes.Managers;
using CareerStudio.Modules.Shared;
using CareerStudio.Modules.Shared.Persistence;
using Microsoft.EntityFrameworkCore;

namespace CareerStudio.Modules.Exports.Managers;

/// <param name="Current">False when the resume has been changed since the file was attached, so the file is no longer used.</param>
/// <param name="Found">How many of the resume's bullet points and summary were found in the file when it was attached.</param>
/// <param name="Kind"><c>docx</c> or <c>pdf</c>. Only a Word file can be edited, so only it lets tailored copies keep the formatting.</param>
public sealed record SourceFileDto(string FileName, bool Current, DateTime CreatedAt, int? Found = null, int? Total = null, string Kind = SourceFileKinds.Docx);

public static class SourceFileKinds
{
    public const string Docx = "docx";
    public const string Pdf = "pdf";

    public static string Of(byte[] content) => ResumeTextReader.Detect(content) == ResumeFileKind.Pdf ? Pdf : Docx;
}

public sealed record SourceFileContent(byte[] Bytes, string ContentType, string FileName);

/// <summary>
/// The person's own Word file kept alongside a resume, so tailored copies can keep its formatting.
/// Every operation goes through <see cref="ResumeManager"/> first, so someone else's resume is a 404.
/// </summary>
public sealed class SourceFileManager(ICareerStudioDb db, ResumeManager resumes, TimeProvider clock)
{
    public async Task<SourceFileDto?> GetAsync(Guid resumeId, CancellationToken ct)
    {
        var resume = (await resumes.GetAsync(resumeId, ct)).Value;
        var row = await db.ResumeSourceFiles.AsNoTracking().Where(f => f.ResumeId == resumeId)
            .Select(f => new { f.FileName, f.RevisionId, f.CreatedAt }).FirstOrDefaultAsync(ct);
        return row is null ? null : new SourceFileDto(row.FileName, row.RevisionId == resume.RevisionId, row.CreatedAt, null, null, KindOfName(row.FileName));
    }

    /// <summary>The kept file itself, for showing to its owner. Returned whether or not it still matches the resume.</summary>
    public async Task<SourceFileContent> ContentAsync(Guid resumeId, CancellationToken ct)
    {
        await resumes.GetAsync(resumeId, ct);
        var row = await db.ResumeSourceFiles.AsNoTracking().FirstOrDefaultAsync(f => f.ResumeId == resumeId, ct) ?? throw new NotFoundException("That file");
        // The type is decided from the bytes, never from the stored name.
        return new SourceFileContent(row.Content, SourceFileKinds.Of(row.Content) == SourceFileKinds.Pdf ? PdfWriter.ContentType : DocxWriter.ContentType, row.FileName);
    }

    /// <summary>
    /// How many pages a resume is: of its own file when one is kept for the current content (a PDF's page count,
    /// or the count Word recorded in a Word file when it was last saved), otherwise of the standard layout.
    /// </summary>
    public async Task<int> PagesAsync(ResumeDto resume, CancellationToken ct)
    {
        var row = await db.ResumeSourceFiles.AsNoTracking().FirstOrDefaultAsync(f => f.ResumeId == resume.Id && f.RevisionId == resume.RevisionId, ct);
        if (row is not null && FilePages(row.Content) is { } pages) return pages;
        return PageFit.Measure(ResumeLayout.Build(resume.Content, resume.Design), resume.Design).Pages;
    }

    /// <summary>Whether a file is kept for the resume's current content: its layout is then the person's own, not the standard one.</summary>
    public Task<bool> HasCurrentAsync(ResumeDto resume, CancellationToken ct) =>
        db.ResumeSourceFiles.AsNoTracking().AnyAsync(f => f.ResumeId == resume.Id && f.RevisionId == resume.RevisionId, ct);

    private static byte[] FillLastPage(byte[] copy, int pages)
    {
        using var stream = new MemoryStream();
        stream.Write(copy);
        using (var now = DocumentFormat.OpenXml.Packaging.WordprocessingDocument.Open(stream, true))
            if (DocxPages.Fill(now, pages) <= 0) return copy;
        return stream.ToArray();
    }

    /// <summary>
    /// For a resume with its own Word file: a way to tell how much too long a version of its content would be
    /// in that file, in points, for a number of pages (zero or less means it fits). It makes the tailored copy
    /// in memory and estimates its length from the file's own layout, which is far closer than counting lines in
    /// the standard layout. Null when there is no Word file, and the measure
    /// itself returns null for a version that cannot be written into the file.
    /// </summary>
    public async Task<Func<ResumeContent, double?>?> OwnFileExcessAsync(ResumeDto resume, int pages, CancellationToken ct)
    {
        if (await CurrentAsync(resume, SourceFileKinds.Docx, ct) is not { } source || FilePages(source.Content) is not { } ownPages) return null;
        var bytes = source.Content;
        var original = resume.Content;
        double? Height(ResumeContent content, out double pageHeight, out double line)
        {
            pageHeight = line = 0;
            try
            {
                if (DocxTailor.Apply(bytes, original, content).File is not { } file) return null;
                using var doc = DocumentFormat.OpenXml.Packaging.WordprocessingDocument.Open(new MemoryStream(file, writable: false), false);
                if (DocxPages.Measure(doc) is not { } size) return null;
                (pageHeight, line) = (size.PageHeight, size.Line);
                return size.Height;
            }
            catch (Exception e) when (e is not OperationCanceledException) { return null; }
        }

        if (Height(original, out var page, out var lineHeight) is not { } own) return null;
        // A line is held back. The original's own length is not taken as proof of anything: a file can run a few
        // lines past the pages it was meant for, and one that does must not set the limit for its copies.
        var allowed = pages * page - lineHeight;
        _ = (own, ownPages);
        return content => Height(content, out _, out _) is { } height ? height - allowed : null;
    }

    /// <summary>
    /// About how many characters a bullet point may have to stay within two lines: worked out from the resume's
    /// own Word file when one is kept, otherwise from the standard layout of its design.
    /// </summary>
    public async Task<int> TwoLineCharsAsync(ResumeDto resume, CancellationToken ct)
    {
        if (await CurrentAsync(resume, SourceFileKinds.Docx, ct) is { } source)
        {
            try
            {
                using var doc = DocumentFormat.OpenXml.Packaging.WordprocessingDocument.Open(new MemoryStream(source.Content, writable: false), false);
                if (DocxPages.TwoLineChars(doc) is { } own) return own;
            }
            catch (Exception e) when (e is not OperationCanceledException) { }
        }
        return PageFit.TwoLineChars(resume.Design);
    }

    /// <summary>
    /// For a resume with its own Word file: how many more lines the file's last page could hold, by the estimate.
    /// Null when there is no Word file for the current content.
    /// </summary>
    public async Task<int?> FreeLinesAsync(ResumeDto resume, CancellationToken ct)
    {
        if (await CurrentAsync(resume, SourceFileKinds.Docx, ct) is not { } source || FilePages(source.Content) is not { } pages) return null;
        try
        {
            using var doc = DocumentFormat.OpenXml.Packaging.WordprocessingDocument.Open(new MemoryStream(source.Content, writable: false), false);
            return Math.Max(0, DocxPages.FreeLines(doc, pages));
        }
        catch (Exception e) when (e is not OperationCanceledException) { return null; }
    }

    internal static int? FilePages(byte[] content)
    {
        try
        {
            if (SourceFileKinds.Of(content) == SourceFileKinds.Pdf)
            {
                using var pdf = UglyToad.PdfPig.PdfDocument.Open(content);
                return Math.Max(1, pdf.NumberOfPages);
            }
            using var doc = DocumentFormat.OpenXml.Packaging.WordprocessingDocument.Open(new MemoryStream(content, writable: false), false);
            // The count Word stored is used only when it says more than one page: "1" is what a stale or missing count looks like.
            var stored = int.TryParse(doc.ExtendedFilePropertiesPart?.Properties?.Pages?.Text, out var count) && count is > 1 and <= 50 ? count : (int?)null;
            return stored ?? DocxPages.Estimate(doc);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            return null;
        }
    }

    /// <summary>The file, if there is one of this kind and it still matches the resume's current content.</summary>
    public async Task<ResumeSourceFile?> CurrentAsync(ResumeDto resume, string kind, CancellationToken ct)
    {
        var row = await db.ResumeSourceFiles.AsNoTracking().FirstOrDefaultAsync(f => f.ResumeId == resume.Id && f.RevisionId == resume.RevisionId, ct);
        return row is not null && SourceFileKinds.Of(row.Content) == kind ? row : null;
    }

    /// <summary>
    /// Keeps the uploaded file with the resume, replacing any earlier one. A Word file is also the source of
    /// formatting for tailored copies; a PDF is kept to be looked at and downloaded as it is.
    /// </summary>
    public async Task<SourceFileDto> AttachAsync(Guid resumeId, byte[] content, string? fileName, CancellationToken ct)
    {
        var resume = (await resumes.GetAsync(resumeId, ct)).Value;
        if (content.Length > ResumeTextReader.MaxBytes) throw new FileTooLargeException(ResumeTextReader.MaxBytes);
        if (ResumeTextReader.Detect(content) is not { } kind)
            throw new UnsupportedFileException("Only a Word (.docx) or PDF file can be kept.");
        var text = ResumeTextReader.Read(content, kind); // refuses damaged files and oversized archives

        (int Found, int Total) recognised;
        try { recognised = kind == ResumeFileKind.Docx ? DocxTailor.Recognise(content, resume.Content) : DocxTailor.Recognise(text, resume.Content); }
        catch (Exception e) when (e is not OperationCanceledException) { throw new UnreadableFileException("This file could not be read. It may be damaged or password-protected. Save it again as .docx or PDF and try again."); }
        if (recognised.Total > 0 && recognised.Found == 0)
            throw ValidationFailedException.For("file", "None of this resume's bullet points were found in that file. Attach the same resume you uploaded.");

        var kindName = SourceFileKinds.Of(content);
        var name = CleanName(fileName, kindName);
        await StoreAsync(resume.Id, resume.RevisionId, content, name, ct);
        return new SourceFileDto(name, true, clock.GetUtcNow().UtcDateTime, recognised.Found, recognised.Total, kindName);
    }

    public async Task RemoveAsync(Guid resumeId, CancellationToken ct)
    {
        await resumes.GetAsync(resumeId, ct);
        await db.ResumeSourceFiles.Where(f => f.ResumeId == resumeId).ExecuteDeleteAsync(ct);
    }

    /// <summary>
    /// Makes the tailored copy of a base resume's file and keeps it with the tailored resume. Returns true when the
    /// original formatting was kept, false when a change could not be placed in the file, null when the base
    /// resume has no usable file.
    /// </summary>
    /// <param name="pages">The number of pages the tailored resume was made for, when known: the copy is then spaced to end where the original did.</param>
    public async Task<bool?> CarryOverAsync(ResumeDto baseResume, ResumeDto tailored, CancellationToken ct, int? pages = null)
    {
        if (await CurrentAsync(baseResume, SourceFileKinds.Docx, ct) is not { } source) return null;
        DocxTailor.Result result;
        try { result = DocxTailor.Apply(source.Content, baseResume.Content, tailored.Content); }
        catch (Exception e) when (e is not OperationCanceledException) { return false; }
        if (result.File is null) return false;
        var file = result.File;
        if (pages is { } wanted)
        {
            // Best effort: if the spacing cannot be worked out the copy is kept as it is.
            try { file = FillLastPage(file, wanted); }
            catch (Exception e) when (e is not OperationCanceledException) { }
        }
        await StoreAsync(tailored.Id, tailored.RevisionId, file, source.FileName, ct);
        return true;
    }

    private async Task StoreAsync(Guid resumeId, Guid revisionId, byte[] content, string fileName, CancellationToken ct)
    {
        var row = await db.ResumeSourceFiles.FirstOrDefaultAsync(f => f.ResumeId == resumeId, ct);
        if (row is null) db.ResumeSourceFiles.Add(row = new ResumeSourceFile { ResumeId = resumeId });
        row.RevisionId = revisionId;
        row.Content = content;
        row.FileName = fileName;
        row.CreatedAt = clock.GetUtcNow().UtcDateTime;
        await db.SaveChangesAsync(ct);
    }

    private static string CleanName(string? fileName, string kind) =>
        DownloadManager.FileName(Path.GetFileNameWithoutExtension(fileName ?? "")) + "." + kind;

    private static string KindOfName(string fileName) =>
        fileName.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase) ? SourceFileKinds.Pdf : SourceFileKinds.Docx;
}
