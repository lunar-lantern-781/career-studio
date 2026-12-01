using CareerStudio.Modules.Profiles.DataObjects;

namespace CareerStudio.Modules.Profiles.BusinessObjects;

/// <summary>What an extractor (rules or AI) found in resume text, before it is cleaned for display.</summary>
/// <param name="Resume">The full resume content, when the extractor can read it (the basic reader cannot).</param>
public sealed record ResumeExtraction(string? FullName, string? CurrentTitle, string? CurrentClient, IReadOnlyList<ImportedSkillDto> Skills, ImportedResume? Resume = null);

public static class ResumeExtractionRules
{
    public const int MaxSkills = 60;

    /// <summary>
    /// Makes any extractor's output safe and consistent: tidy single-line text within the profile's limits,
    /// preferred skill spellings, no duplicates (under any alias), valid kinds, and a cap on the count.
    /// AI output is untrusted, so it passes through here exactly like everything else.
    /// </summary>
    public static ResumeExtraction Clean(ResumeExtraction raw, RelatedSkills related)
    {
        var seen = new HashSet<string>(StringComparer.Ordinal);
        var skills = new List<ImportedSkillDto>();
        foreach (var skill in raw.Skills ?? [])
        {
            if (skills.Count >= MaxSkills) break;
            var name = ProfileRules.CleanLine(skill?.Name);
            if (name is null || name.Length > ProfileLimits.MaxSkillName) continue;
            name = related.Display(name);
            if (!seen.Add(related.Canonical(name))) continue;
            var kind = skill!.Kind?.Trim().ToLowerInvariant();
            skills.Add(new ImportedSkillDto(name, SkillKinds.All.Contains(kind ?? "") ? kind! : SkillKinds.Technology));
        }

        return new ResumeExtraction(Line(raw.FullName), Line(raw.CurrentTitle), Line(raw.CurrentClient), skills, raw.Resume);
    }

    private static string? Line(string? value)
    {
        var clean = ProfileRules.CleanLine(value);
        if (clean is null) return null;
        return clean.Length <= ProfileLimits.MaxPersonText ? clean : clean[..ProfileLimits.MaxPersonText].TrimEnd();
    }
}
