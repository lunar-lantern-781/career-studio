using CareerStudio.Modules.Jobs.BusinessObjects;

namespace CareerStudio.Modules.Jobs.ExternalServices;

/// <summary>Looks an organisation up on the web. Implementations send the organisation name and job title outside this system.</summary>
public interface IClientResearcher
{
    bool IsConfigured { get; }
    string ModelName { get; }

    /// <summary>Returns the raw findings; callers must pass them through <see cref="ClientBriefRules.Clean"/>.</summary>
    Task<(string? Text, IReadOnlyList<(string? Title, string? Url)> Sources)> ResearchAsync(string clientName, string jobTitle, CancellationToken ct);
}
