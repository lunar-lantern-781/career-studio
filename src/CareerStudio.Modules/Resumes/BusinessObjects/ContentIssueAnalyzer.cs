using System.Text.RegularExpressions;

namespace CareerStudio.Modules.Resumes.BusinessObjects;

public static class IssueSeverity
{
    /// <summary>Blocks final export; never blocks saving.</summary>
    public const string Error = "error";
    public const string Warning = "warning";
}

public sealed record ContentIssue(
    string Code,
    string Severity,
    string Message,
    string? SectionId = null,
    string? EntryId = null,
    string? Field = null);

/// <summary>
/// Content-quality rules (spec p.5). Issues are advisory at save time; those with
/// <see cref="IssueSeverity.Error"/> block export. This is the single implementation of
/// these rules — the UI renders what this returns.
/// </summary>
public static partial class ContentIssueAnalyzer
{
    [GeneratedRegex(@"^[^@\s]+@[^@\s.]+(\.[^@\s.]+)+$")]
    private static partial Regex EmailPattern();

    public static IReadOnlyList<ContentIssue> Analyze(ResumeContent content)
    {
        var issues = new List<ContentIssue>();
        AnalyzeContact(content.Contact, issues);

        var experienceEntryIds = content.Sections
            .Where(s => s.Type == SectionTypes.Experience)
            .SelectMany(s => s.Entries.Select(e => e.Id))
            .ToHashSet(StringComparer.Ordinal);

        foreach (var section in content.Sections)
        {
            switch (section.Type)
            {
                case SectionTypes.Experience: AnalyzeExperience(section, issues); break;
                case SectionTypes.Education: AnalyzeEducation(section, issues); break;
                case SectionTypes.Projects: AnalyzeProjects(section, experienceEntryIds, issues); break;
                case SectionTypes.Certifications: AnalyzeCertifications(section, issues); break;
            }
        }

        AnalyzeSkills(content, issues);
        return issues;
    }

    public static bool HasBlockingIssues(IEnumerable<ContentIssue> issues) =>
        issues.Any(i => i.Severity == IssueSeverity.Error);

    private static void AnalyzeContact(ContactInfo c, List<ContentIssue> issues)
    {
        if (c.FullName.Length == 0)
            issues.Add(new("contact.name_required", IssueSeverity.Error, "Add your name before exporting.", Field: "fullName"));
        if (c.Email.Length > 0 && !EmailPattern().IsMatch(c.Email))
            issues.Add(new("contact.email_invalid", IssueSeverity.Warning, "The email address does not look right. Use a format like name@example.com.", Field: "email"));
        if (c.Linkedin.Length > 0 && !IsWebUrl(c.Linkedin))
            issues.Add(new("contact.linkedin_invalid", IssueSeverity.Warning, "The LinkedIn address does not look right. Use a full link like https://www.linkedin.com/in/your-name.", Field: "linkedin"));
        if (c.Portfolio.Length > 0 && !IsWebUrl(c.Portfolio))
            issues.Add(new("contact.portfolio_invalid", IssueSeverity.Warning, "The portfolio address does not look right. Use a full link like https://example.com.", Field: "portfolio"));
    }

    private static void AnalyzeExperience(ResumeSection section, List<ContentIssue> issues)
    {
        var ranges = new List<(ResumeEntry Entry, YearMonth Start, YearMonth? End)>();

        foreach (var e in section.Entries)
        {
            if (e.IsBlank()) continue;

            if (e.Field(SectionTypes.Fields.Employer).Length == 0)
                issues.Add(new("experience.employer_missing", IssueSeverity.Warning, "Add the employer's name.", section.Id, e.Id, SectionTypes.Fields.Employer));
            if (e.Field(SectionTypes.Fields.Title).Length == 0)
                issues.Add(new("experience.title_missing", IssueSeverity.Warning, "Add the job title.", section.Id, e.Id, SectionTypes.Fields.Title));

            var hasStart = YearMonth.TryParse(e.Field(SectionTypes.Fields.Start), out var start);
            var hasEnd = YearMonth.TryParse(e.Field(SectionTypes.Fields.End), out var end);
            var current = e.Field(SectionTypes.Fields.Current) == "true";

            if (!hasStart)
                issues.Add(new("experience.start_missing", IssueSeverity.Warning, "Add the start month.", section.Id, e.Id, SectionTypes.Fields.Start));
            if (!hasEnd && !current)
                issues.Add(new("experience.end_missing", IssueSeverity.Warning, "Add an end month or mark this as your current role.", section.Id, e.Id, SectionTypes.Fields.End));
            if (hasStart && hasEnd && start > end)
                issues.Add(new("dates.start_after_end", IssueSeverity.Error, "Start month is after the end month.", section.Id, e.Id, SectionTypes.Fields.Start));
            else if (hasStart && (hasEnd || current))
                ranges.Add((e, start, hasEnd ? end : null));
        }

        // Concurrent roles are legitimate: flag for review, never reject (spec p.5).
        // Sharing a boundary month (leave in May, start in May) is a normal job change, not an overlap.
        for (var i = 0; i < ranges.Count; i++)
        {
            for (var j = i + 1; j < ranges.Count; j++)
            {
                var a = ranges[i];
                var b = ranges[j];
                var aStartsBeforeBEnds = b.End is null || a.Start < b.End.Value;
                var bStartsBeforeAEnds = a.End is null || b.Start < a.End.Value;
                if (aStartsBeforeBEnds && bStartsBeforeAEnds)
                {
                    issues.Add(new("experience.overlap", IssueSeverity.Warning,
                        $"Dates overlap with \"{Label(a.Entry)}\". Confirm both roles were concurrent.",
                        section.Id, b.Entry.Id, SectionTypes.Fields.Start));
                }
            }
        }
    }

    private static string Label(ResumeEntry e)
    {
        var title = e.Field(SectionTypes.Fields.Title);
        var employer = e.Field(SectionTypes.Fields.Employer);
        return (title, employer) switch
        {
            ({ Length: > 0 }, { Length: > 0 }) => $"{title}, {employer}",
            ({ Length: > 0 }, _) => title,
            (_, { Length: > 0 }) => employer,
            _ => "another role",
        };
    }

    private static void AnalyzeEducation(ResumeSection section, List<ContentIssue> issues)
    {
        foreach (var e in section.Entries.Where(e => !e.IsBlank()))
        {
            if (e.Field(SectionTypes.Fields.Institution).Length == 0)
                issues.Add(new("education.institution_missing", IssueSeverity.Warning, "Add the institution.", section.Id, e.Id, SectionTypes.Fields.Institution));
        }
    }

    private static void AnalyzeProjects(ResumeSection section, HashSet<string> experienceEntryIds, List<ContentIssue> issues)
    {
        foreach (var e in section.Entries.Where(e => !e.IsBlank()))
        {
            if (e.Field(SectionTypes.Fields.Name).Length == 0)
                issues.Add(new("projects.name_missing", IssueSeverity.Warning, "Add the project name.", section.Id, e.Id, SectionTypes.Fields.Name));

            if (YearMonth.TryParse(e.Field(SectionTypes.Fields.Start), out var start)
                && YearMonth.TryParse(e.Field(SectionTypes.Fields.End), out var end) && start > end)
                issues.Add(new("dates.start_after_end", IssueSeverity.Error, "Start month is after the end month.", section.Id, e.Id, SectionTypes.Fields.Start));

            var employment = e.Field(SectionTypes.Fields.EmploymentEntryId);
            if (employment.Length > 0 && !experienceEntryIds.Contains(employment))
                issues.Add(new("projects.employment_missing", IssueSeverity.Warning, "The associated role no longer exists.", section.Id, e.Id, SectionTypes.Fields.EmploymentEntryId));
        }
    }

    private static void AnalyzeCertifications(ResumeSection section, List<ContentIssue> issues)
    {
        foreach (var e in section.Entries.Where(e => !e.IsBlank()))
        {
            if (e.Field(SectionTypes.Fields.Name).Length == 0)
                issues.Add(new("certifications.name_missing", IssueSeverity.Warning, "Add the certification name.", section.Id, e.Id, SectionTypes.Fields.Name));

            if (YearMonth.TryParse(e.Field(SectionTypes.Fields.Earned), out var earned)
                && YearMonth.TryParse(e.Field(SectionTypes.Fields.Expires), out var expires) && earned > expires)
                issues.Add(new("dates.start_after_end", IssueSeverity.Error, "Earned month is after the expiration month.", section.Id, e.Id, SectionTypes.Fields.Earned));

            var url = e.Field(SectionTypes.Fields.CredentialUrl);
            if (url.Length > 0 && !IsWebUrl(url))
                issues.Add(new("certifications.url_invalid", IssueSeverity.Warning, "The credential address does not look right. Use a full link like https://example.com/credential.", section.Id, e.Id, SectionTypes.Fields.CredentialUrl));
        }
    }

    private static void AnalyzeSkills(ResumeContent content, List<ContentIssue> issues)
    {
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var section in content.Sections.Where(s => s.Type == SectionTypes.Skills))
        {
            foreach (var group in section.Entries)
            {
                foreach (var skill in group.Bullets)
                {
                    var text = skill.Text.Trim();
                    if (text.Length == 0) continue;
                    if (!seen.Add(text))
                        issues.Add(new("skills.duplicate", IssueSeverity.Warning, $"\"{text}\" is listed more than once.", section.Id, group.Id, skill.Id));
                }
            }
        }
    }

    /// <summary>Accepts http(s) URLs, with or without the scheme (e.g. "linkedin.com/in/name").</summary>
    public static bool IsWebUrl(string value)
    {
        if (value.Any(char.IsWhiteSpace)) return false;
        var candidate = value.Contains("://", StringComparison.Ordinal) ? value : "https://" + value;
        return Uri.TryCreate(candidate, UriKind.Absolute, out var uri)
            && (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps)
            && uri.Host.Contains('.') && !uri.Host.StartsWith('.') && !uri.Host.EndsWith('.');
    }
}
