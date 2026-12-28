using CareerStudio.Modules.Profiles.DataObjects;
using CareerStudio.Modules.Resumes.BusinessObjects;
using CareerStudio.Modules.Shared;

namespace CareerStudio.Modules.Profiles.BusinessObjects;

public static class SkillLevels
{
    public const string Beginner = "beginner";
    public const string Intermediate = "intermediate";
    public const string Advanced = "advanced";
    public const string Expert = "expert";
    public static readonly IReadOnlyList<string> All = [Beginner, Intermediate, Advanced, Expert];
}

public static class SkillKinds
{
    public const string Technology = "technology";
    public const string Professional = "professional";
    public const string Knowledge = "knowledge";
    public static readonly IReadOnlyList<string> All = [Technology, Professional, Knowledge];
}

/// <summary>Where a skill came from. Imports (later slices) add their own source so the origin stays visible.</summary>
public static class SkillSources
{
    public const string Manual = "manual";
    public const string Role = "role";
    public const string LinkedIn = "linkedin";
    public const string Resume = "resume";
    /// <summary>Picked from the "goes with your skills" suggestions.</summary>
    public const string Related = "related";
    /// <summary>First named on a job or a project (ADR 0054). Such a skill goes when its last use goes.</summary>
    public const string Experience = "experience";
    public const string Project = "project";
    public static readonly IReadOnlyList<string> All = [Manual, Role, LinkedIn, Resume, Related, Experience, Project];
}

public static class Seniorities
{
    public static readonly IReadOnlyList<string> All = ["entry", "mid", "senior", "lead", "principal", "executive"];
}

public static class ProfileLimits
{
    public const int MaxSkills = 200;
    public const int MaxTopStrengths = 10;
    public const int MaxSkillName = 80;
    public const int MaxSkillGroup = 100;
    public const int MaxTargetRole = 200;
    public const int MaxPersonText = 200;
    public const int MaxYears = 60;
}

/// <summary>Normalises and structurally validates a profile save. Pure: no I/O.</summary>
public static class ProfileRules
{
    /// <summary>Trims and sanitises text, lower-cases enum-like values and applies defaults. Returns a new request.</summary>
    public static SaveProfileRequest Normalize(SaveProfileRequest request)
    {
        var skills = (request.Skills ?? []).Select(s => s with
        {
            Name = CollapseSpaces(TextSanitizer.SingleLine(s.Name)),
            Group = NullIfEmpty(CollapseSpaces(TextSanitizer.SingleLine(s.Group))),
            Kind = Token(s.Kind) ?? SkillKinds.Technology,
            Level = Token(s.Level) ?? SkillLevels.Intermediate,
            Source = Token(s.Source) ?? SkillSources.Manual,
        }).ToList();

        return new SaveProfileRequest(
            CleanLine(request.TargetRole),
            NullIfEmpty(request.RoleCode?.Trim()),
            Token(request.Seniority),
            skills)
        {
            FullName = CleanLine(request.FullName),
            CurrentTitle = CleanLine(request.CurrentTitle),
            CurrentClient = CleanLine(request.CurrentClient),
        };
    }

    /// <summary>Validates an already-normalised request. Error paths follow the JSON shape, e.g. <c>skills[2].name</c>.</summary>
    public static ValidationErrors Validate(SaveProfileRequest request)
    {
        var errors = new ValidationErrors();

        if (request.TargetRole is { Length: > ProfileLimits.MaxTargetRole })
            errors.Add("targetRole", $"Target role must be {ProfileLimits.MaxTargetRole} characters or fewer.");
        foreach (var (path, value, label) in new[]
                 {
                     ("fullName", request.FullName, "Name"),
                     ("currentTitle", request.CurrentTitle, "Current position"),
                     ("currentClient", request.CurrentClient, "Current client"),
                 })
        {
            if (value is { Length: > ProfileLimits.MaxPersonText })
                errors.Add(path, $"{label} must be {ProfileLimits.MaxPersonText} characters or fewer.");
        }
        if (request.Seniority is not null && !Seniorities.All.Contains(request.Seniority))
            errors.Add("seniority", "Choose a seniority level from the list.");

        var skills = request.Skills ?? [];
        if (skills.Count > ProfileLimits.MaxSkills)
            errors.Add("skills", $"A profile can hold at most {ProfileLimits.MaxSkills} skills.");
        if (skills.Count(s => s.TopStrength) > ProfileLimits.MaxTopStrengths)
            errors.Add("skills", $"Mark at most {ProfileLimits.MaxTopStrengths} skills as top strengths.");

        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        for (var i = 0; i < skills.Count; i++)
        {
            var s = skills[i];
            var path = $"skills[{i}]";
            var name = s.Name ?? "";
            if (name.Length == 0) errors.Add($"{path}.name", "Enter a skill name.");
            else if (name.Length > ProfileLimits.MaxSkillName)
                errors.Add($"{path}.name", $"Skill name must be {ProfileLimits.MaxSkillName} characters or fewer.");
            else if (!seen.Add(name)) errors.Add($"{path}.name", $"“{name}” is listed more than once.");

            if (s.Group is { Length: > ProfileLimits.MaxSkillGroup })
                errors.Add($"{path}.group", $"Group must be {ProfileLimits.MaxSkillGroup} characters or fewer.");
            if (!SkillKinds.All.Contains(s.Kind)) errors.Add($"{path}.kind", "Choose a kind of skill from the list.");
            if (!SkillLevels.All.Contains(s.Level)) errors.Add($"{path}.level", "Choose a skill level from the list.");
            if (!SkillSources.All.Contains(s.Source)) errors.Add($"{path}.source", "Choose where the skill comes from, from the list.");
            if (s.Years is < 0 or > ProfileLimits.MaxYears)
                errors.Add($"{path}.years", $"Years must be between 0 and {ProfileLimits.MaxYears}.");
        }

        return errors;
    }

    /// <summary>One tidy line of user text, or null when nothing is left.</summary>
    public static string? CleanLine(string? value) => NullIfEmpty(CollapseSpaces(TextSanitizer.SingleLine(value)));

    private static string CollapseSpaces(string value) =>
        string.Join(' ', value.Split(' ', StringSplitOptions.RemoveEmptyEntries));

    private static string? NullIfEmpty(string? value) => string.IsNullOrEmpty(value) ? null : value;

    private static string? Token(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim().ToLowerInvariant();
}
