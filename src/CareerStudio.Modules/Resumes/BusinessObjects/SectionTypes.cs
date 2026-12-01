using System.Collections.Frozen;

namespace CareerStudio.Modules.Resumes.BusinessObjects;

/// <summary>Section type catalogue: which fields each type allows and how they behave.</summary>
public static class SectionTypes
{
    public const string Summary = "summary";
    public const string Experience = "experience";
    public const string Education = "education";
    public const string Skills = "skills";
    public const string Projects = "projects";
    public const string Certifications = "certifications";
    public const string Custom = "custom";

    public static class Fields
    {
        public const string Text = "text";
        public const string Employer = "employer";
        public const string Client = "client";
        public const string Title = "title";
        public const string Location = "location";
        public const string Start = "start";
        public const string End = "end";
        public const string Current = "current";
        public const string Institution = "institution";
        public const string Degree = "degree";
        public const string FieldOfStudy = "field";
        public const string Graduation = "graduation";
        public const string Honors = "honors";
        public const string Name = "name";
        public const string EmploymentEntryId = "employmentEntryId";
        public const string Description = "description";
        public const string Technologies = "technologies";
        public const string Issuer = "issuer";
        public const string Earned = "earned";
        public const string Expires = "expires";
        public const string Status = "status";
        public const string CredentialUrl = "credentialUrl";
    }

    public sealed record Definition(
        string Type,
        string DefaultTitle,
        FrozenSet<string> AllowedFields,
        bool AllowsBullets,
        bool SingleEntry,
        bool SingleInstance);

    private static Definition Def(string type, string title, bool bullets, bool singleEntry, bool singleInstance, params string[] fields) =>
        new(type, title, fields.ToFrozenSet(StringComparer.Ordinal), bullets, singleEntry, singleInstance);

    public static readonly FrozenDictionary<string, Definition> All = new[]
    {
        Def(Summary, "Summary", bullets: false, singleEntry: true, singleInstance: true, Fields.Text),
        Def(Experience, "Experience", bullets: true, singleEntry: false, singleInstance: true,
            Fields.Employer, Fields.Client, Fields.Title, Fields.Location, Fields.Start, Fields.End, Fields.Current),
        Def(Education, "Education", bullets: false, singleEntry: false, singleInstance: true,
            Fields.Institution, Fields.Degree, Fields.FieldOfStudy, Fields.Graduation, Fields.Honors),
        Def(Skills, "Skills", bullets: true, singleEntry: false, singleInstance: true, Fields.Name),
        Def(Projects, "Projects", bullets: true, singleEntry: false, singleInstance: true,
            Fields.Name, Fields.EmploymentEntryId, Fields.Start, Fields.End, Fields.Description, Fields.Technologies),
        Def(Certifications, "Certifications", bullets: false, singleEntry: false, singleInstance: true,
            Fields.Name, Fields.Issuer, Fields.Earned, Fields.Expires, Fields.Status, Fields.CredentialUrl),
        Def(Custom, "Custom section", bullets: true, singleEntry: false, singleInstance: false, Fields.Text),
    }.ToFrozenDictionary(d => d.Type, StringComparer.Ordinal);

    /// <summary>Fields stored with month precision (YYYY-MM).</summary>
    public static readonly FrozenSet<string> MonthFields =
        new[] { Fields.Start, Fields.End, Fields.Graduation, Fields.Earned, Fields.Expires }.ToFrozenSet(StringComparer.Ordinal);

    /// <summary>Fields in which line breaks are preserved.</summary>
    public static readonly FrozenSet<string> MultilineFields =
        new[] { Fields.Text, Fields.Description }.ToFrozenSet(StringComparer.Ordinal);

    /// <summary>Default presentation order (spec p.5): Summary → Skills → Experience → Education → Certifications.</summary>
    public static readonly IReadOnlyList<string> DefaultOrder =
        [Summary, Skills, Experience, Education, Projects, Certifications, Custom];
}

public static class ContentLimits
{
    public const int MaxSections = 30;
    public const int MaxEntriesPerSection = 60;
    public const int MaxBulletsPerEntry = 40;
    public const int MaxFieldLength = 300;
    public const int MaxMultilineLength = 4000;
    public const int MaxBulletLength = 1000;
    public const int MaxTitleLength = 100;
    public const int MaxIdLength = 64;
    public const int MaxContentBytes = 512 * 1024;
}
