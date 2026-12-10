using CareerStudio.Modules.Profiles.BusinessObjects;

namespace CareerStudio.Modules.Profiles.ExternalServices;

/// <summary>An AI provider that reads resume text. Implementations send the text outside this system.</summary>
public interface IResumeAiExtractor
{
    /// <summary>False when no provider is configured; callers then use the built-in rules.</summary>
    bool IsConfigured { get; }

    /// <summary>Throws <see cref="AiExtractionException"/> when the provider fails or answers unusably.</summary>
    Task<ResumeExtraction> ExtractAsync(string resumeText, CancellationToken ct);
}

public sealed class AiExtractionException(string message, Exception? inner = null) : Exception(message, inner)
{
    /// <summary>True only when the provider did no work it charges for (not configured, unreachable, or it turned the request away).</summary>
    public bool NotCharged { get; init; }
}
