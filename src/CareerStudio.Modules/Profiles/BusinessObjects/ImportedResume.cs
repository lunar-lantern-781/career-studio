using CareerStudio.Modules.Resumes.BusinessObjects;

namespace CareerStudio.Modules.Profiles.BusinessObjects;

/// <summary>The whole resume as an extractor read it: wording copied, not rewritten. Unchecked until built into content.</summary>
public sealed record ImportedResume(
    string? Email, string? Phone, string? Location, string? Linkedin, string? Portfolio, string? Summary,
    IReadOnlyList<ImportedJob>? Experience,
    IReadOnlyList<ImportedEducation>? Education,
    IReadOnlyList<ImportedCertification>? Certifications,
    IReadOnlyList<ImportedSkillGroup>? SkillGroups,
    string? Github = null, string? Website = null,
    IReadOnlyList<ImportedProject>? Projects = null);

/// <summary>A project the resume lists apart from a job. <c>Kind</c> is one of <see cref="ProjectKinds"/>, else it is treated as personal.</summary>
public sealed record ImportedProject(
    string? Title, string? Role, string? Kind, string? Description, string? Start, string? End, bool Current, string? Url, IReadOnlyList<string?>? Technologies);

public sealed record ImportedJob(
    string? Employer, string? Client, string? Title, string? Location, string? Start, string? End, bool Current, IReadOnlyList<string?>? Bullets);

public sealed record ImportedEducation(string? Institution, string? Degree, string? Field, string? Graduation, string? Honors);

public sealed record ImportedCertification(string? Name, string? Issuer, string? Earned);

public sealed record ImportedSkillGroup(string? Name, IReadOnlyList<string?>? Items);

/// <summary>
/// Turns an imported resume into the application's own resume content. Everything is cleaned and cut to
/// the content limits; dates that are not a real year and month are left blank rather than guessed; the
/// result is then normalised and validated like any other resume.
/// </summary>
public static class ImportedResumeBuilder
{
    public sealed record Result(ResumeContent? Content, IReadOnlyList<string> Warnings);

    public static Result Build(string? fullName, ImportedResume? imported)
    {
        if (imported is null) return new Result(null, []);
        var warnings = new List<string>();
        var blankDates = 0;

        string Month(string? value)
        {
            var clean = Line(value, 7);
            if (clean.Length == 0) return "";
            if (YearMonth.TryParse(clean, out var ym)) return ym.ToString();
            blankDates++;
            return "";
        }

        var content = new ResumeContent
        {
            Contact = new ContactInfo
            {
                FullName = Line(fullName), Email = Line(imported.Email), Phone = Line(imported.Phone),
                Location = Line(imported.Location), Linkedin = Line(imported.Linkedin), Portfolio = Line(imported.Portfolio),
            },
        };

        var summary = ContentFactory.NewSection(SectionTypes.Summary);
        var summaryText = Multi(imported.Summary);
        if (summaryText.Length > 0) summary.Entries.Add(Entry(new() { [SectionTypes.Fields.Text] = summaryText }));

        var skills = ContentFactory.NewSection(SectionTypes.Skills);
        foreach (var group in (imported.SkillGroups ?? []).Where(g => g is not null).Take(ContentLimits.MaxEntriesPerSection))
        {
            var items = Bullets(group.Items);
            if (items.Count == 0) continue;
            skills.Entries.Add(Entry(new() { [SectionTypes.Fields.Name] = Line(group.Name) }, items));
        }

        var experience = ContentFactory.NewSection(SectionTypes.Experience);
        foreach (var job in (imported.Experience ?? []).Where(j => j is not null).Take(ContentLimits.MaxEntriesPerSection))
        {
            var fields = new Dictionary<string, string>
            {
                [SectionTypes.Fields.Employer] = Line(job.Employer),
                [SectionTypes.Fields.Client] = Line(job.Client),
                [SectionTypes.Fields.Title] = Line(job.Title),
                [SectionTypes.Fields.Location] = Line(job.Location),
                [SectionTypes.Fields.Start] = Month(job.Start),
                [SectionTypes.Fields.End] = job.Current ? "" : Month(job.End),
            };
            if (job.Current) fields[SectionTypes.Fields.Current] = "true";
            var entry = Entry(Drop(fields), Bullets(job.Bullets));
            if (!entry.IsBlank()) experience.Entries.Add(entry);
        }

        var education = ContentFactory.NewSection(SectionTypes.Education);
        foreach (var e in (imported.Education ?? []).Where(e => e is not null).Take(ContentLimits.MaxEntriesPerSection))
        {
            var entry = Entry(Drop(new()
            {
                [SectionTypes.Fields.Institution] = Line(e.Institution), [SectionTypes.Fields.Degree] = Line(e.Degree),
                [SectionTypes.Fields.FieldOfStudy] = Line(e.Field), [SectionTypes.Fields.Graduation] = Month(e.Graduation),
                [SectionTypes.Fields.Honors] = Line(e.Honors),
            }));
            if (!entry.IsBlank()) education.Entries.Add(entry);
        }

        content.Sections = [summary, skills, experience, education];

        var certifications = ContentFactory.NewSection(SectionTypes.Certifications);
        foreach (var c in (imported.Certifications ?? []).Where(c => c is not null).Take(ContentLimits.MaxEntriesPerSection))
        {
            var entry = Entry(Drop(new()
            {
                [SectionTypes.Fields.Name] = Line(c.Name), [SectionTypes.Fields.Issuer] = Line(c.Issuer), [SectionTypes.Fields.Earned] = Month(c.Earned),
            }));
            if (!entry.IsBlank()) certifications.Entries.Add(entry);
        }
        if (certifications.Entries.Count > 0) content.Sections.Add(certifications);

        if (experience.Entries.Count == 0)
            return new Result(null, ["No work history was found in the resume, so a base resume was not prepared."]);

        content = ContentNormalizer.Normalize(content);
        if (!ContentValidator.Validate(content).IsValid)
            return new Result(null, ["The work history could not be turned into a resume. You can still use the details and skills."]);

        if (blankDates > 0)
            warnings.Add($"{blankDates} {(blankDates == 1 ? "date" : "dates")} did not include a month and {(blankDates == 1 ? "was" : "were")} left blank. Months are never guessed.");
        return new Result(content, warnings);
    }

    private static ResumeEntry Entry(Dictionary<string, string> fields, List<ResumeBullet>? bullets = null) =>
        new() { Id = ContentFactory.NewId("ent"), Fields = fields, Bullets = bullets ?? [] };

    private static List<ResumeBullet> Bullets(IReadOnlyList<string?>? items) =>
        (items ?? []).Select(i => Line(i, ContentLimits.MaxBulletLength)).Where(t => t.Length > 0)
            .Take(ContentLimits.MaxBulletsPerEntry)
            .Select(t => new ResumeBullet { Id = ContentFactory.NewId("bul"), Text = t }).ToList();

    private static Dictionary<string, string> Drop(Dictionary<string, string> fields) =>
        fields.Where(f => f.Value.Length > 0).ToDictionary(f => f.Key, f => f.Value);

    private static string Line(string? value, int max = ContentLimits.MaxFieldLength)
    {
        var clean = ProfileRules.CleanLine(value) ?? "";
        return clean.Length <= max ? clean : clean[..max].TrimEnd();
    }

    private static string Multi(string? value)
    {
        var clean = TextSanitizer.MultiLine(value);
        return clean.Length <= ContentLimits.MaxMultilineLength ? clean : clean[..ContentLimits.MaxMultilineLength].TrimEnd();
    }
}
