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
public sealed record SourceFileDto(string FileName, bool Current, DateTime CreatedAt, int? Found = null, int? Total = null);

/// <summary>
/// The person's own Word file kept alongside a resume, so tailored copies can keep its formatting.
/// Every operation goes through <see cref="ResumeManager"/> first, so someone else's resume is a 404.
/// </summary>
public sealed class SourceFileManager(ICareerStudioDb db, ResumeManager resumes, TimeProvider clock)
{
    public async Task<SourceFileDto?> GetAsync(Guid resumeId, CancellationToken ct)
    {
        var resume = (await resumes.GetAsync(resumeId, ct)).Value;
        return await db.ResumeSourceFiles.AsNoTracking().Where(f => f.ResumeId == resumeId)
            .Select(f => new SourceFileDto(f.FileName, f.RevisionId == resume.RevisionId, f.CreatedAt, null, null)).FirstOrDefaultAsync(ct);
    }

    /// <summary>The file, if there is one and it still matches the resume's current content.</summary>
    public async Task<ResumeSourceFile?> CurrentAsync(ResumeDto resume, CancellationToken ct) =>
        await db.ResumeSourceFiles.AsNoTracking().FirstOrDefaultAsync(f => f.ResumeId == resume.Id && f.RevisionId == resume.RevisionId, ct);

    /// <summary>Keeps an uploaded Word file as the resume's source of formatting, replacing any earlier one.</summary>
    public async Task<SourceFileDto> AttachAsync(Guid resumeId, byte[] content, string? fileName, CancellationToken ct)
    {
        var resume = (await resumes.GetAsync(resumeId, ct)).Value;
        if (content.Length > ResumeTextReader.MaxBytes) throw new FileTooLargeException(ResumeTextReader.MaxBytes);
        if (ResumeTextReader.Detect(content) != ResumeFileKind.Docx)
            throw new UnsupportedFileException("Only a Word (.docx) file can be kept for its formatting. A PDF cannot be edited, so tailored copies of a PDF use the standard layout.");
        ResumeTextReader.Read(content, ResumeFileKind.Docx); // refuses damaged files and oversized archives

        (int Found, int Total) recognised;
        try { recognised = DocxTailor.Recognise(content, resume.Content); }
        catch (Exception e) when (e is not OperationCanceledException) { throw new UnreadableFileException("This Word file could not be read."); }
        if (recognised.Total > 0 && recognised.Found == 0)
            throw ValidationFailedException.For("file", "None of this resume's bullet points were found in that file. Attach the same resume you uploaded.");

        await StoreAsync(resume.Id, resume.RevisionId, content, CleanName(fileName), ct);
        return new SourceFileDto(CleanName(fileName), true, clock.GetUtcNow().UtcDateTime, recognised.Found, recognised.Total);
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
        if (await CurrentAsync(baseResume, ct) is not { } source) return null;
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

    private static string CleanName(string? fileName)
    {
        var name = DownloadManager.FileName(Path.GetFileNameWithoutExtension(fileName ?? ""));
        return name + ".docx";
    }
}
