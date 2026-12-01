namespace CareerStudio.Modules.Jobs.DataObjects;

/// <param name="Keywords">Optional words the tailored resume should cover where it truthfully can.</param>
/// <param name="Notes">Optional notes on what to emphasise.</param>
public sealed record CreatePositionRequest(string? Title, string? ClientName, string? Description, List<string?>? Keywords = null, string? Notes = null);

public sealed record PositionSummaryDto(Guid Id, string Title, string? ClientName, DateTime CreatedAt, AnalysisSummaryDto? Analysis);

public sealed record AnalysisSummaryDto(int MatchScore, string Method, DateTime CreatedAt);

public sealed record PositionDto(Guid Id, string Title, string? ClientName, string Description, DateTime CreatedAt, JobAnalysisDto? Analysis, ClientBriefDto? ClientBrief = null)
{
    public IReadOnlyList<string> Keywords { get; init; } = [];
    public string? Notes { get; init; }
}

/// <summary>What the web says about the client. Research, not fact checked by the application; sources are listed so it can be verified.</summary>
public sealed record ClientBriefDto(string Summary, IReadOnlyList<ClientSourceDto> Sources, string? Model, DateTime CreatedAt);

public sealed record ClientSourceDto(string Title, string Url);

/// <summary>How a position compares with the person's profile.</summary>
/// <param name="MatchScore">0–100, calculated by the application from <paramref name="Requirements"/> (never by the model).</param>
/// <param name="Method"><c>ai</c> or <c>basic</c>.</param>
public sealed record JobAnalysisDto(
    Guid Id,
    int MatchScore,
    string Summary,
    IReadOnlyList<RequirementDto> Requirements,
    IReadOnlyList<string> StrengthsToLead,
    IReadOnlyList<string> Keywords,
    string Method,
    string? Model,
    DateTime CreatedAt,
    IReadOnlyList<string> Warnings);

/// <param name="Importance"><c>must</c> or <c>nice</c>.</param>
/// <param name="Status"><c>have</c> when the profile contains it, otherwise <c>missing</c>. Decided by the application.</param>
/// <param name="ProfileSkill">The profile skill that covers it, exactly as the person named it; null when missing.</param>
/// <param name="Evidence">The words in the description this came from, or empty.</param>
public sealed record RequirementDto(string Skill, string Importance, string Status, string? ProfileSkill, string Evidence);
