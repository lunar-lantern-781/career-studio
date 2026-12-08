using System.Text;
using CareerStudio.Modules.Exports.BusinessObjects;
using CareerStudio.Modules.Resumes.Managers;
using CareerStudio.Modules.Shared;

namespace CareerStudio.Modules.Exports.Managers;

public static class DownloadFormats
{
    public const string Word = "docx";
    public const string Pdf = "pdf";
    /// <summary>Word is the default: it is the format recruiters and applicant tracking systems handle best.</summary>
    public const string Default = Word;
}

public sealed record ResumeFile(byte[] Bytes, string ContentType, string FileName);

/// <summary>Where the number of pages a resume should be comes from, when one was chosen for it.</summary>
public interface IPageTargets
{
    Task<int?> ForResumeAsync(Guid resumeId, CancellationToken ct);
}

/// <summary>
/// Produces a resume as a Word or PDF file, on request, from its current saved revision.
/// A Word download is the person's own file (or the tailored copy of it) when one is kept for this exact
/// revision, so their formatting is preserved; otherwise, and always for PDF, the standard layout is written.
/// The resume is loaded through <see cref="ResumeManager"/>, so someone else's resume is a 404.
/// </summary>
public sealed class DownloadManager(ResumeManager resumes, SourceFileManager sources, IPageTargets targets)
{
    public async Task<ResumeFile> DownloadAsync(Guid resumeId, string? format, CancellationToken ct)
    {
        var chosen = string.IsNullOrWhiteSpace(format) ? DownloadFormats.Default : format.Trim().ToLowerInvariant();
        if (chosen is not (DownloadFormats.Word or DownloadFormats.Pdf))
            throw ValidationFailedException.For("format", "Format must be 'docx' or 'pdf'.");

        var resume = (await resumes.GetAsync(resumeId, ct)).Value;
        var name = FileName(resume.Name);
        // The person's own file in the format asked for, if one is kept for exactly this revision.
        if (await sources.CurrentAsync(resume, chosen, ct) is { } own)
            return new ResumeFile(own.Content, chosen == DownloadFormats.Pdf ? PdfWriter.ContentType : DocxWriter.ContentType, $"{name}.{chosen}");
        var blocks = ResumeLayout.Build(resume.Content, resume.Design);
        var pages = await targets.ForResumeAsync(resume.Id, ct); // the number of pages chosen for the job it was tailored to, if any
        return chosen == DownloadFormats.Pdf
            ? new ResumeFile(PdfWriter.Write(blocks, resume.Design, resume.Name, pages), PdfWriter.ContentType, name + ".pdf")
            : new ResumeFile(DocxWriter.Write(blocks, resume.Design, resume.Name, pages), DocxWriter.ContentType, name + ".docx");
    }

    /// <summary>A file name safe on every system: letters, digits, spaces, dashes and underscores only.</summary>
    public static string FileName(string resumeName)
    {
        var sb = new StringBuilder();
        foreach (var ch in resumeName.Normalize(NormalizationForm.FormKC))
        {
            if (char.IsLetterOrDigit(ch) || ch is '-' or '_') sb.Append(ch);
            else if (ch is '–' or '—') sb.Append('-');
            else if (char.IsWhiteSpace(ch) || ch is '.' or ',' or '/' or '\\' or ':' or '|') sb.Append(' ');
        }
        var name = string.Join(' ', sb.ToString().Split(' ', StringSplitOptions.RemoveEmptyEntries));
        if (name.Length > 80) name = name[..80].TrimEnd();
        return name.Length == 0 ? "Resume" : name;
    }
}
