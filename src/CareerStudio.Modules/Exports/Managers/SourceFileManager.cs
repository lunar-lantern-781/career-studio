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
        var row = await db.ResumeSourceFiles.AsNoTracking().FirstOrDefaultAsync(f => f.ResumeId == resumeId, ct) ?? throw new NotFoundException("File");
        // The type is decided from the bytes, never from the stored name.
        return new SourceFileContent(row.Content, SourceFileKinds.Of(row.Content) == SourceFileKinds.Pdf ? PdfWriter.ContentType : DocxWriter.ContentType, row.FileName);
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
        catch (Exception e) when (e is not OperationCanceledException) { throw new UnreadableFileException("This file could not be read."); }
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
    public async Task<bool?> CarryOverAsync(ResumeDto baseResume, ResumeDto tailored, CancellationToken ct)
    {
        if (await CurrentAsync(baseResume, SourceFileKinds.Docx, ct) is not { } source) return null;
        DocxTailor.Result result;
        try { result = DocxTailor.Apply(source.Content, baseResume.Content, tailored.Content); }
        catch (Exception e) when (e is not OperationCanceledException) { return false; }
        if (result.File is null) return false;
        await StoreAsync(tailored.Id, tailored.RevisionId, result.File, source.FileName, ct);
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
