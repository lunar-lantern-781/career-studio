using CareerStudio.Modules.Profiles.DataObjects;
using CareerStudio.Modules.Resumes.BusinessObjects;
using CareerStudio.Modules.Shared;

namespace CareerStudio.Modules.Profiles.BusinessObjects;

public static class ProjectKinds
{
    public const string Freelance = "freelance";
    public const string Personal = "personal";
    public const string Academic = "academic";
    public const string OpenSource = "open-source";
    public static readonly IReadOnlyList<string> All = [Freelance, Personal, Academic, OpenSource];
}

/// <summary>Where a record came from, so the origin stays visible.</summary>
public static class RecordSources
{
    public const string Manual = "manual";
    public const string Resume = "resume";
    public const string BaseResume = "base-resume";
}

public static class ProfileRecordLimits
{
    public const int MaxExperience = 60;
    public const int MaxProjects = 60;
    public const int MaxEducation = 30;
    public const int MaxCertifications = 60;
    public const int MaxBullets = 40;
    public const int MaxBullet = 1000;
    public const int MaxSkillsPerRecord = 40;
    public const int MaxLine = 200;
    public const int MaxHonors = 300;
    public const int MaxDescription = 4000;
}

/// <summary>Cleans and checks one record of the profile. Pure; error paths are relative to the request body.</summary>
public static class ProfileRecordRules
{
    public static (SaveExperienceRequest Clean, ValidationErrors Errors) Experience(SaveExperienceRequest r, YearMonth today)
    {
        var errors = new ValidationErrors();
        var clean = new SaveExperienceRequest(
            Line(r.Employer, "employer", "Employer", errors, true), Line(r.Client, "client", "Client", errors),
            Line(r.Title, "title", "Title", errors, true), Line(r.Location, "location", "Location", errors),
            null, null, r.Current, Bullets(r.Bullets, errors), Skills(r.Skills, errors));
        var (start, end) = Range(r.Start, r.End, r.Current, today, errors, "start", "end", futureCheck: true);
        return (clean with { Start = start, End = end }, errors);
    }

    public static (SaveProjectRequest Clean, ValidationErrors Errors) Project(SaveProjectRequest r, YearMonth today)
    {
        var errors = new ValidationErrors();
        var kind = r.Kind?.Trim().ToLowerInvariant();
        if (kind is null or "") errors.Add("kind", "Choose the type of project.");
        else if (!ProjectKinds.All.Contains(kind)) errors.Add("kind", "Choose freelance, personal, academic or open source.");
        var description = TextSanitizer.MultiLine(r.Description).Trim();
        if (description.Length > ProfileRecordLimits.MaxDescription)
            errors.Add("description", $"Description must be {ProfileRecordLimits.MaxDescription} characters or fewer.");
        var (repo, repoError) = WebAddresses.Normalize(r.RepositoryUrl, "Repository link");
        if (repoError is not null) errors.Add("repositoryUrl", repoError);
        var (live, liveError) = WebAddresses.Normalize(r.LiveUrl, "Live link");
        if (liveError is not null) errors.Add("liveUrl", liveError);
        var clean = new SaveProjectRequest(kind, Line(r.Title, "title", "Name", errors, true), Line(r.Role, "role", "Role", errors),
            description.Length == 0 ? null : description, null, null, r.Current, repo, live, r.ExperienceId, Skills(r.Skills, errors))
        { Client = Line(r.Client, "client", "Client", errors) };
        var (start, end) = Range(r.Start, r.End, r.Current, today, errors, "start", "end", futureCheck: true);
        return (clean with { Start = start, End = end }, errors);
    }

    public static (SaveEducationRequest Clean, ValidationErrors Errors) Education(SaveEducationRequest r)
    {
        var errors = new ValidationErrors();
        var start = Month(r.Start, "start", "Start", errors);
        var graduation = Month(r.Graduation, "graduation", "Graduation", errors);
        if (start is not null && graduation is not null && string.CompareOrdinal(graduation, start) < 0)
            errors.Add("graduation", "Graduation cannot be before the start.");
        var honors = Line(r.Honors, "honors", "Honors", errors, max: ProfileRecordLimits.MaxHonors);
        return (new SaveEducationRequest(Line(r.Institution, "institution", "Institution", errors, true), Line(r.Degree, "degree", "Degree", errors),
            Line(r.Field, "field", "Field of study", errors), start, graduation, honors), errors);
    }

    public static (SaveCertificationRequest Clean, ValidationErrors Errors) Certification(SaveCertificationRequest r)
    {
        var errors = new ValidationErrors();
        var earned = Month(r.Earned, "earned", "Earned", errors);
        var expires = Month(r.Expires, "expires", "Expires", errors);
        if (earned is not null && expires is not null && string.CompareOrdinal(expires, earned) < 0)
            errors.Add("expires", "Expiry cannot be before the date earned.");
        var (url, urlError) = WebAddresses.Normalize(r.CredentialUrl, "Credential link");
        if (urlError is not null) errors.Add("credentialUrl", urlError);
        return (new SaveCertificationRequest(Line(r.Name, "name", "Name", errors, true), Line(r.Issuer, "issuer", "Issuer", errors), earned, expires, url), errors);
    }

    /// <summary>The four links of the profile. Empty means not set (null); LinkedIn and GitHub must be on their own sites.</summary>
    public static (ProfileLinksDto Clean, ValidationErrors Errors) Links(ProfileLinksDto r)
    {
        var errors = new ValidationErrors();
        string? One(string? v, string path, string label, string? host)
        {
            var (value, error) = WebAddresses.Normalize(v, label, host);
            if (error is not null) errors.Add(path, error);
            return value;
        }
        return (new ProfileLinksDto(One(r.Linkedin, "links.linkedin", "LinkedIn link", "linkedin.com"), One(r.Github, "links.github", "GitHub link", "github.com"),
            One(r.Portfolio, "links.portfolio", "Portfolio link", null), One(r.Website, "links.website", "Website link", null)), errors);
    }

    /// <summary>The month text for a stored date, or null. Used by the import mapper so a wrong month is dropped, never guessed.</summary>
    public static string? MonthOrNull(string? value) => YearMonth.TryParse(value?.Trim(), out var ym) ? ym.ToString() : null;

    private static string? Line(string? value, string path, string label, ValidationErrors errors, bool required = false, int max = ProfileRecordLimits.MaxLine)
    {
        var clean = ProfileRules.CleanLine(value);
        if (clean is null)
        {
            if (required) errors.Add(path, $"Enter the {label.ToLowerInvariant()}.");
            return null;
        }
        if (clean.Length > max) errors.Add(path, $"{label} must be {max} characters or fewer.");
        return clean;
    }

    private static string? Month(string? value, string path, string label, ValidationErrors errors)
    {
        var text = (value ?? "").Trim();
        if (text.Length == 0) return null;
        if (YearMonth.TryParse(text, out var ym)) return ym.ToString();
        errors.Add(path, $"{label} must be a month such as 2024-03.");
        return null;
    }

    private static (string? Start, string? End) Range(string? startText, string? endText, bool current, YearMonth today, ValidationErrors errors,
        string startPath, string endPath, bool futureCheck)
    {
        var start = Month(startText, startPath, "Start", errors);
        var end = current ? null : Month(endText, endPath, "End", errors);
        if (start is not null && end is not null && string.CompareOrdinal(end, start) < 0) errors.Add(endPath, "The end cannot be before the start.");
        if (futureCheck)
        {
            // A month ahead is allowed: someone east of UTC is already in it for part of a day.
            var limit = today.Month == 12 ? new YearMonth(today.Year + 1, 1) : new YearMonth(today.Year, today.Month + 1);
            if (start is not null && YearMonth.TryParse(start, out var s) && s > limit) errors.Add(startPath, "The start cannot be in the future.");
            if (end is not null && YearMonth.TryParse(end, out var e) && e > limit) errors.Add(endPath, "The end cannot be in the future. Choose \"I work here now\" for ongoing work.");
        }
        return (start, end);
    }

    private static List<string?> Bullets(List<string?>? bullets, ValidationErrors errors)
    {
        var clean = new List<string?>();
        var sent = -1;
        foreach (var b in bullets ?? [])
        {
            sent++;
            var text = ProfileRules.CleanLine(b) ?? "";
            if (text.Length == 0) continue;
            if (text.Length > ProfileRecordLimits.MaxBullet) errors.Add($"bullets[{sent}]", $"Each point must be {ProfileRecordLimits.MaxBullet} characters or fewer.");
            clean.Add(text);
        }
        if (clean.Count > ProfileRecordLimits.MaxBullets) errors.Add("bullets", $"Add at most {ProfileRecordLimits.MaxBullets} points.");
        return clean;
    }

    private static List<string?> Skills(List<string?>? names, ValidationErrors errors)
    {
        var clean = new List<string?>();
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var n in names ?? [])
        {
            var name = ProfileRules.CleanLine(n);
            if (name is null || !seen.Add(name)) continue;
            if (name.Length > ProfileLimits.MaxSkillName) errors.Add($"skills[{clean.Count}]", $"Skill name must be {ProfileLimits.MaxSkillName} characters or fewer.");
            clean.Add(name);
        }
        if (clean.Count > ProfileRecordLimits.MaxSkillsPerRecord) errors.Add("skills", $"Name at most {ProfileRecordLimits.MaxSkillsPerRecord} skills.");
        return clean;
    }
}
