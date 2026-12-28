using CareerStudio.Modules.Profiles.BusinessObjects;
using CareerStudio.Modules.Profiles.DataObjects;
using CareerStudio.Modules.Profiles.ExternalServices;
using CareerStudio.Modules.Shared;
using Microsoft.Extensions.Logging;

namespace CareerStudio.Modules.Profiles.Managers;

/// <summary>
/// Reads an uploaded resume and proposes profile values. It stores nothing: the file is processed in
/// memory and the result goes back to the person to review; only saving the profile persists anything.
/// </summary>
public sealed class ResumeImportManager(
    IResumeAiExtractor ai,
    RuleBasedResumeExtractor rules,
    RelatedSkills related,
    ILogger<ResumeImportManager> logger,
    Ai.Managers.AiBudget? aiBudget = null,
    ProfileManager? profiles = null)
{
    public const string MethodAi = "ai";
    public const string MethodBasic = "basic";

    public ResumeImportOptionsDto Options => new(ai.IsConfigured, ResumeTextReader.MaxBytes, ResumeTextReader.AcceptedExtensions);

    public async Task<ResumeImportDto> ReadAsync(byte[] content, CancellationToken ct)
    {
        if (content.Length == 0) throw ValidationFailedException.For("file", "That file is empty. Choose your resume file again.");
        if (content.Length > ResumeTextReader.MaxBytes) throw new FileTooLargeException(ResumeTextReader.MaxBytes);
        var kind = ResumeTextReader.Detect(content)
            ?? throw new UnsupportedFileException("Upload a Word document (.docx) or a PDF.");

        var text = ResumeTextReader.Read(content, kind);
        var warnings = new List<string>();
        var method = MethodBasic;
        ResumeExtraction? extraction = null;

        if (ai.IsConfigured && (aiBudget is null || await aiBudget.AllowAsync(warnings, ct)))
        {
            try
            {
                extraction = await ai.ExtractAsync(text, ct);
                method = MethodAi;
            }
            catch (AiExtractionException e)
            {
                if (aiBudget is not null && e.NotCharged) await aiBudget.RefundAsync(ct);
                // The message is ours (no resume text, no key); the provider's own response is not logged.
                logger.LogWarning("AI resume extraction failed, using basic extraction instead: {Reason}", e.Message);
                warnings.Add("The AI reader was not available, so basic reading was used. Check the results carefully.");
            }
        }

        extraction = ResumeExtractionRules.Clean(extraction ?? rules.Extract(text), related);

        if (extraction.Skills.Count == 0) warnings.Add("No skills were recognized. You can add them by hand.");
        if (method == MethodBasic && (extraction.FullName is null || extraction.CurrentTitle is null || extraction.CurrentClient is null))
            warnings.Add("Some details could not be found. Fill in the empty fields yourself.");

        var built = ImportedResumeBuilder.Build(extraction.FullName, extraction.Resume);
        warnings.AddRange(built.Warnings);

        var records = await ProposeRecordsAsync(extraction, text, method, ct);
        return new ResumeImportDto(extraction.FullName, extraction.CurrentTitle, extraction.CurrentClient, extraction.Skills, method, warnings, built.Content, records);
    }

    /// <summary>
    /// The jobs, projects, education, certifications and links the resume holds, as a proposal marked new, same or changed against
    /// the profile (ADR 0054). The AI reader supplies them all; the built-in reader supplies the links and says what it could not read.
    /// </summary>
    private async Task<ImportedRecordsDto> ProposeRecordsAsync(ResumeExtraction extraction, string text, string method, CancellationToken ct)
    {
        ImportedRecordsDto records;
        if (extraction.Resume is { } imported)
        {
            var mapped = ProfileImportRecords.FromImported(imported, t => rules.FindMentions(t).Select(m => m.Name).ToList());
            records = mapped.Records with { Notes = mapped.Warnings };
        }
        else
        {
            records = new ImportedRecordsDto(ProfileImportRecords.LinksIn(text), [], [], [], []);
            if (method == MethodBasic)
                records = records with { Notes = ["The built-in reader cannot read work history or projects. Use the AI reader or \"Fill from my base resume\", or type them in."] };
        }
        return profiles is null ? records : ProfileImportRecords.Mark(records, (await profiles.GetAsync(ct)).Value);
    }
}
