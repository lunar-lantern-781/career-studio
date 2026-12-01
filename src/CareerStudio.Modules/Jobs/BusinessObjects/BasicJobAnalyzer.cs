using System.Text.RegularExpressions;
using CareerStudio.Modules.Profiles.BusinessObjects;

namespace CareerStudio.Modules.Jobs.BusinessObjects;

/// <summary>
/// Analyses a job description without AI: finds the skills it names (using the vocabulary the application
/// already has) and treats a skill as "nice to have" when its line says so. It cannot understand
/// requirements that are not named skills (years of experience, degrees, soft requirements).
/// </summary>
public sealed partial class BasicJobAnalyzer(RuleBasedResumeExtractor reader)
{
    public RawAnalysis Analyze(string description, IReadOnlyList<(string Name, bool TopStrength)> profileSkills, RelatedSkills related)
    {
        var mentions = reader.FindMentions(description);
        var optionalFromLine = OptionalSectionStart(description);

        var requirements = mentions.Select(m =>
        {
            var optional = NiceToHave().IsMatch(m.Line) || (optionalFromLine is { } start && description.IndexOf(m.Line, StringComparison.Ordinal) >= start);
            return new RawRequirement(m.Name, optional ? JobAnalysisRules.Nice : JobAnalysisRules.Must, null, m.Line);
        }).ToList();

        var named = mentions.Select(m => related.Canonical(m.Name)).ToHashSet(StringComparer.Ordinal);
        var matched = profileSkills.Where(s => named.Contains(related.Canonical(s.Name))).ToList();
        var strengths = matched.OrderByDescending(s => s.TopStrength).Select(s => (string?)s.Name).ToList();

        var summary = mentions.Count == 0
            ? "No skills from the application's lists were recognised in this description, so there is nothing to compare."
            : $"The description names {mentions.Count} recognised {(mentions.Count == 1 ? "skill" : "skills")}; {matched.Count} {(matched.Count == 1 ? "is" : "are")} in your profile.";

        return new RawAnalysis(summary, requirements, strengths, mentions.Select(m => (string?)m.Name).ToList());
    }

    /// <summary>Where a "Nice to have" style section begins, if the description has one (everything after it is optional).</summary>
    private static int? OptionalSectionStart(string description)
    {
        var match = OptionalHeading().Match(description);
        return match.Success ? match.Index : null;
    }

    [GeneratedRegex(@"nice[\s-]to[\s-]have|preferred|a plus\b|\bbonus\b|desirable|desired|\boptional\b|good to have|advantage", RegexOptions.IgnoreCase)]
    private static partial Regex NiceToHave();

    [GeneratedRegex(@"^\s*(?:nice[\s-]to[\s-]haves?|preferred(?:\s+qualifications|\s+skills)?|bonus(?:\s+points|\s+skills)?|good to have|desirable(?:\s+skills)?)\s*:?\s*$", RegexOptions.IgnoreCase | RegexOptions.Multiline)]
    private static partial Regex OptionalHeading();
}
