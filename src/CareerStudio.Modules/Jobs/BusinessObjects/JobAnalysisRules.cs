using CareerStudio.Modules.Jobs.DataObjects;
using CareerStudio.Modules.Profiles.BusinessObjects;
using CareerStudio.Modules.Resumes.BusinessObjects;

namespace CareerStudio.Modules.Jobs.BusinessObjects;

public static class PositionLimits
{
    public const int MaxTitle = 200;
    public const int MaxClient = 200;
    public const int MinDescription = 50;
    public const int MaxDescription = 20_000;
    public const int MaxPositions = 200;
    public const int MaxKeywords = 25;
    public const int MaxKeyword = 60;
    public const int MaxNotes = 1_000;
    /// <summary>The longest posting address kept with a job.</summary>
    public const int MaxApplyUrl = 2_000;
    /// <summary>The longest "where it was found" kept with a job.</summary>
    public const int MaxSource = 100;
}

/// <summary>What an analyser (the agent or the basic reader) claims, before the application checks it.</summary>
public sealed record RawAnalysis(string? Summary, IReadOnlyList<RawRequirement> Requirements, IReadOnlyList<string?> StrengthsToLead, IReadOnlyList<string?> Keywords);

public sealed record RawRequirement(string? Skill, string? Importance, string? ProfileSkill, string? Evidence);

/// <summary>The checked result: everything in a <see cref="JobAnalysisDto"/> that does not depend on storage.</summary>
public sealed record CheckedAnalysis(int MatchScore, string Summary, IReadOnlyList<RequirementDto> Requirements, IReadOnlyList<string> StrengthsToLead, IReadOnlyList<string> Keywords);

/// <summary>
/// The rules the application enforces on any analysis, whoever produced it. The model's word is never
/// taken for what the person can do:
/// <list type="bullet">
/// <item>A requirement counts as met only if the profile really contains the skill (under any known alias), or
/// the resume used for the position states it.</item>
/// <item>Strengths to lead with must be skills in the profile.</item>
/// <item>Evidence must be words that actually appear in the job description.</item>
/// <item>The match score is calculated here.</item>
/// </list>
/// </summary>
public static class JobAnalysisRules
{
    public const int MaxRequirements = 40;
    public const int MaxStrengths = 8;
    public const int MaxKeywords = 25;
    public const int MaxSummary = 700;
    public const int MaxEvidence = 200;
    public const string Must = "must";
    public const string Nice = "nice";
    public const string Have = "have";
    public const string Missing = "missing";

    /// <param name="inResume">Whether the resume used for this position states a requirement, if there is one to check.</param>
    public static CheckedAnalysis Enforce(RawAnalysis raw, IReadOnlyList<string> profileSkills, string description, RelatedSkills related, Func<string, bool>? inResume = null)
    {
        // The person's own skills by canonical name, keeping their spelling.
        var owned = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var name in profileSkills) owned.TryAdd(related.Canonical(name), name);

        var requirements = new List<RequirementDto>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var r in raw.Requirements ?? [])
        {
            if (requirements.Count >= MaxRequirements) break;
            var skill = ProfileRules.CleanLine(r?.Skill);
            if (skill is null || skill.Length > ProfileLimits.MaxSkillName) continue;
            if (!seen.Add(related.Canonical(skill))) continue;

            // Met if the profile has this skill, or the profile skill the analyser pointed to really exists.
            string? covering = null;
            if (owned.TryGetValue(related.Canonical(skill), out var direct)) covering = direct;
            else if (ProfileRules.CleanLine(r!.ProfileSkill) is { } claimed && owned.TryGetValue(related.Canonical(claimed), out var mapped)) covering = mapped;

            var importance = r!.Importance?.Trim().ToLowerInvariant() == Nice ? Nice : Must;
            var met = covering is not null || inResume?.Invoke(skill) == true;
            requirements.Add(new RequirementDto(skill, importance, met ? Have : Missing, covering, Evidence(r.Evidence, description)));
        }

        var strengths = (raw.StrengthsToLead ?? [])
            .Select(ProfileRules.CleanLine).Where(s => s is not null)
            .Select(s => owned.GetValueOrDefault(related.Canonical(s!))).Where(s => s is not null)
            .Distinct(StringComparer.Ordinal).Take(MaxStrengths).Select(s => s!).ToList();

        var keywords = (raw.Keywords ?? [])
            .Select(ProfileRules.CleanLine).Where(k => k is { Length: > 0 and <= 60 })
            .Distinct(StringComparer.OrdinalIgnoreCase).Take(MaxKeywords).Select(k => k!).ToList();

        var summary = TextSanitizer.MultiLine(raw.Summary);
        if (summary.Length > MaxSummary) summary = summary[..MaxSummary].TrimEnd() + "…";

        return new CheckedAnalysis(Score(requirements), summary, requirements, strengths, keywords);
    }

    /// <summary>Share of requirements met, with must-haves counting double. 0 when the description names none.</summary>
    public static int Score(IReadOnlyList<RequirementDto> requirements)
    {
        static int Weight(RequirementDto r) => r.Importance == Must ? 2 : 1;
        var total = requirements.Sum(Weight);
        return total == 0 ? 0 : (int)Math.Round(100.0 * requirements.Where(r => r.Status == Have).Sum(Weight) / total, MidpointRounding.AwayFromZero);
    }

    /// <summary>Keeps evidence only if those words are in the description (ignoring case and spacing); otherwise it is dropped.</summary>
    private static string Evidence(string? evidence, string description)
    {
        var clean = ProfileRules.CleanLine(evidence);
        if (clean is null) return "";
        if (clean.Length > MaxEvidence) clean = clean[..MaxEvidence].TrimEnd();
        return Squash(description).Contains(Squash(clean), StringComparison.OrdinalIgnoreCase) ? clean : "";
    }

    private static string Squash(string text) => string.Join(' ', text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
}
