using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using CareerStudio.Modules.Profiles.DataObjects;
using CareerStudio.Modules.Resumes.BusinessObjects;
using CareerStudio.Modules.Shared;

namespace CareerStudio.Modules.Profiles.BusinessObjects;

/// <summary>
/// Turns resume content into a proposal of profile records and marks each item new, same or changed against what the
/// profile already holds (ADR 0054). Deterministic: no AI, nothing stored. Import never deletes.
/// </summary>
public static partial class ProfileImportRecords
{
    public sealed record Mapped(ImportedRecordsDto Records, IReadOnlyList<string> Warnings);

    /// <summary>Names of skills a piece of text mentions, from the existing word scanner. Only these may be linked to a record.</summary>
    public delegate IReadOnlyList<string> SkillScanner(string text);

    public static Mapped FromResume(ResumeContent content, SkillScanner scan)
    {
        var warnings = new List<string>();
        var experience = new List<ProposedItem<SaveExperienceRequest>>();
        var projects = new List<ProposedItem<SaveProjectRequest>>();
        var education = new List<ProposedItem<SaveEducationRequest>>();
        var certifications = new List<ProposedItem<SaveCertificationRequest>>();
        var skipped = 0;

        foreach (var section in content.Sections)
        {
            foreach (var e in section.Entries)
            {
                switch (section.Type)
                {
                    case SectionTypes.Experience when experience.Count < ProfileRecordLimits.MaxExperience:
                    {
                        var current = e.Field(SectionTypes.Fields.Current) == "true";
                        var bullets = e.Bullets.Select(b => Cut(TextSanitizer.SingleLine(b.Text).Trim(), ProfileRecordLimits.MaxBullet)).Where(b => b.Length > 0).Take(ProfileRecordLimits.MaxBullets).ToList();
                        var item = new SaveExperienceRequest(Line(e.Field(SectionTypes.Fields.Employer)), Line(e.Field(SectionTypes.Fields.Client)), Line(e.Field(SectionTypes.Fields.Title)),
                            Line(e.Field(SectionTypes.Fields.Location)), ProfileRecordRules.MonthOrNull(e.Field(SectionTypes.Fields.Start)),
                            current ? null : ProfileRecordRules.MonthOrNull(e.Field(SectionTypes.Fields.End)), current, bullets!, null);
                        if (item.Employer is null || item.Title is null) { skipped++; break; }
                        var text = string.Join('\n', new[] { item.Title, item.Client }.Concat(bullets));
                        experience.Add(new("new", null, e.Id, item with { Skills = Names(scan(text)) }));
                        break;
                    }
                    case SectionTypes.Projects when projects.Count < ProfileRecordLimits.MaxProjects:
                    {
                        var title = Line(e.Field(SectionTypes.Fields.Name));
                        if (title is null) { skipped++; break; }
                        var description = Cut(TextSanitizer.MultiLine(e.Field(SectionTypes.Fields.Description)).Trim(), ProfileRecordLimits.MaxDescription);
                        // The technologies the person listed are their own words; the scanner adds only what the text itself names.
                        var listed = e.Field(SectionTypes.Fields.Technologies).Split([',', ';', '|'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
                        var skills = Names(listed.Concat(scan(title + "\n" + description + "\n" + string.Join('\n', e.Bullets.Select(b => b.Text)))));
                        var link = e.Field(SectionTypes.Fields.EmploymentEntryId);
                        projects.Add(new("new", null, e.Id, new SaveProjectRequest(ProjectKinds.Personal, title, null, description.Length == 0 ? null : description,
                            ProfileRecordRules.MonthOrNull(e.Field(SectionTypes.Fields.Start)), ProfileRecordRules.MonthOrNull(e.Field(SectionTypes.Fields.End)), false, null, null, null, skills),
                            link.Length == 0 ? null : link));
                        break;
                    }
                    case SectionTypes.Education when education.Count < ProfileRecordLimits.MaxEducation:
                    {
                        var institution = Line(e.Field(SectionTypes.Fields.Institution));
                        if (institution is null) { skipped++; break; }
                        education.Add(new("new", null, e.Id, new SaveEducationRequest(institution, Line(e.Field(SectionTypes.Fields.Degree)), Line(e.Field(SectionTypes.Fields.FieldOfStudy)),
                            null, ProfileRecordRules.MonthOrNull(e.Field(SectionTypes.Fields.Graduation)), Line(e.Field(SectionTypes.Fields.Honors), ProfileRecordLimits.MaxHonors))));
                        break;
                    }
                    case SectionTypes.Certifications when certifications.Count < ProfileRecordLimits.MaxCertifications:
                    {
                        var name = Line(e.Field(SectionTypes.Fields.Name));
                        if (name is null) { skipped++; break; }
                        var (url, _) = WebAddresses.Normalize(e.Field(SectionTypes.Fields.CredentialUrl), "Credential link");
                        certifications.Add(new("new", null, e.Id, new SaveCertificationRequest(name, Line(e.Field(SectionTypes.Fields.Issuer)),
                            ProfileRecordRules.MonthOrNull(e.Field(SectionTypes.Fields.Earned)), ProfileRecordRules.MonthOrNull(e.Field(SectionTypes.Fields.Expires)), url)));
                        break;
                    }
                }
            }
        }
        if (skipped > 0) warnings.Add($"{skipped} {(skipped == 1 ? "entry was" : "entries were")} left out because a required detail (employer, title, name or institution) was missing.");

        var (linkedin, _) = WebAddresses.Normalize(content.Contact.Linkedin, "LinkedIn link", "linkedin.com");
        var (portfolio, _) = WebAddresses.Normalize(content.Contact.Portfolio, "Portfolio link");
        var links = linkedin is null && portfolio is null ? null : new ProfileLinksDto(linkedin, null, portfolio, null);
        return new Mapped(new ImportedRecordsDto(links, experience, projects, education, certifications), warnings);
    }

    /// <summary>
    /// A proposal from what the AI reader found in an upload. Every value is untrusted: cut to its limit, months that are not a real
    /// year and month dropped, links kept only when they are ordinary http(s) addresses. A skill is linked to a job or project only
    /// when the word scanner finds it in that record's own text, so the reader cannot invent usage.
    /// </summary>
    public static Mapped FromImported(ImportedResume r, SkillScanner scan)
    {
        var warnings = new List<string>();
        var experience = new List<ProposedItem<SaveExperienceRequest>>();
        var projects = new List<ProposedItem<SaveProjectRequest>>();
        var education = new List<ProposedItem<SaveEducationRequest>>();
        var certifications = new List<ProposedItem<SaveCertificationRequest>>();
        var skipped = 0;

        foreach (var j in (r.Experience ?? []).Where(j => j is not null))
        {
            if (experience.Count >= ProfileRecordLimits.MaxExperience) break;
            var bullets = (j.Bullets ?? []).Select(b => Cut(ProfileRules.CleanLine(b) ?? "", ProfileRecordLimits.MaxBullet)).Where(b => b.Length > 0).Take(ProfileRecordLimits.MaxBullets).ToList();
            var (employer, title) = (Line(j.Employer), Line(j.Title));
            if (employer is null || title is null) { skipped++; continue; }
            var item = new SaveExperienceRequest(employer, Line(j.Client), title, Line(j.Location), ProfileRecordRules.MonthOrNull(j.Start),
                j.Current ? null : ProfileRecordRules.MonthOrNull(j.End), j.Current, bullets!, null);
            experience.Add(new("new", null, $"exp{experience.Count}", item with { Skills = Names(scan(string.Join('\n', new[] { title, item.Client }.Concat(bullets)))) }));
        }
        foreach (var p in (r.Projects ?? []).Where(p => p is not null))
        {
            if (projects.Count >= ProfileRecordLimits.MaxProjects) break;
            var title = Line(p.Title);
            if (title is null) { skipped++; continue; }
            var description = Cut(TextSanitizer.MultiLine(p.Description).Trim(), ProfileRecordLimits.MaxDescription);
            var kind = p.Kind?.Trim().ToLowerInvariant() is { } k && ProjectKinds.All.Contains(k) ? k : ProjectKinds.Personal;
            var (url, _) = WebAddresses.Normalize(p.Url, "Link");
            var onGithub = url is not null && Uri.TryCreate(url, UriKind.Absolute, out var u) && (u.Host == "github.com" || u.Host.EndsWith(".github.com", StringComparison.Ordinal));
            var text = string.Join('\n', new[] { title, description }.Concat((p.Technologies ?? []).Select(t => t ?? "")));
            projects.Add(new("new", null, $"proj{projects.Count}", new SaveProjectRequest(kind, title, Line(p.Role), description.Length == 0 ? null : description,
                ProfileRecordRules.MonthOrNull(p.Start), p.Current ? null : ProfileRecordRules.MonthOrNull(p.End), p.Current,
                onGithub ? url : null, onGithub ? null : url, null, Names(scan(text)))));
        }
        foreach (var e in (r.Education ?? []).Where(e => e is not null))
        {
            if (education.Count >= ProfileRecordLimits.MaxEducation) break;
            var institution = Line(e.Institution);
            if (institution is null) { skipped++; continue; }
            education.Add(new("new", null, $"edu{education.Count}", new SaveEducationRequest(institution, Line(e.Degree), Line(e.Field), null,
                ProfileRecordRules.MonthOrNull(e.Graduation), Line(e.Honors, ProfileRecordLimits.MaxHonors))));
        }
        foreach (var c in (r.Certifications ?? []).Where(c => c is not null))
        {
            if (certifications.Count >= ProfileRecordLimits.MaxCertifications) break;
            var name = Line(c.Name);
            if (name is null) { skipped++; continue; }
            certifications.Add(new("new", null, $"cert{certifications.Count}", new SaveCertificationRequest(name, Line(c.Issuer), ProfileRecordRules.MonthOrNull(c.Earned), null, null)));
        }
        if (skipped > 0) warnings.Add($"{skipped} {(skipped == 1 ? "entry was" : "entries were")} left out because a required detail (employer, title, name or institution) was missing.");

        var links = new ProfileLinksDto(
            WebAddresses.Normalize(r.Linkedin, "LinkedIn link", "linkedin.com").Value, WebAddresses.Normalize(r.Github, "GitHub link", "github.com").Value,
            WebAddresses.Normalize(r.Portfolio, "Portfolio link").Value, WebAddresses.Normalize(r.Website, "Website link").Value);
        var any = links.Linkedin ?? links.Github ?? links.Portfolio ?? links.Website;
        return new Mapped(new ImportedRecordsDto(any is null ? null : links, experience, projects, education, certifications), warnings);
    }

    [GeneratedRegex(@"(?<![\w.-])(?:https?://)?(?:www\.)?linkedin\.com/in/[\w\-%]{2,100}", RegexOptions.IgnoreCase)]
    private static partial Regex LinkedinAddress();

    [GeneratedRegex(@"(?<![\w.-])(?:https?://)?(?:www\.)?github\.com/[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})", RegexOptions.IgnoreCase)]
    private static partial Regex GithubAddress();

    /// <summary>
    /// What the built-in reader can find of the links: a LinkedIn profile and a GitHub profile, by their address pattern.
    /// Null when neither is there. It never reads work history (ADR 0013).
    /// </summary>
    public static ProfileLinksDto? LinksIn(string text)
    {
        var linkedin = LinkedinAddress().Match(text) is { Success: true } l ? WebAddresses.Normalize(l.Value, "LinkedIn link", "linkedin.com").Value : null;
        var github = GithubAddress().Match(text) is { Success: true } g ? WebAddresses.Normalize(g.Value, "GitHub link", "github.com").Value : null;
        return linkedin is null && github is null ? null : new ProfileLinksDto(linkedin, github, null, null);
    }

    /// <summary>The same proposal with each item marked against the current profile. Links already held are dropped from it.</summary>
    public static ImportedRecordsDto Mark(ImportedRecordsDto raw, ProfileDto current)
    {
        var links = raw.Links is null ? null : new ProfileLinksDto(
            Differs(raw.Links.Linkedin, current.Links?.Linkedin), Differs(raw.Links.Github, current.Links?.Github),
            Differs(raw.Links.Portfolio, current.Links?.Portfolio), Differs(raw.Links.Website, current.Links?.Website));
        if (links is { Linkedin: null, Github: null, Portfolio: null, Website: null }) links = null;

        var experience = (current.Experience ?? []);
        var projects = (current.Projects ?? []);
        var education = (current.Education ?? []);
        var certifications = (current.Certifications ?? []);
        static string Skill(string? n) => RelatedSkills.Default.Canonical(n ?? "");
        return new ImportedRecordsDto(links,
            MarkAll(raw.Experience, experience, (e, i) => Same(e.Employer, i.Employer) && Same(e.Title, i.Title) && Compatible(e.Start, i.Start), (e, i) => Eq(e.Start, i.Start) && e.Start is not null,
                (e, i) => Same(e.Client, i.Client) && Same(e.Location, i.Location) && Eq(e.Start, i.Start) && Eq(e.End, i.End) && e.Current == i.Current
                    && e.Bullets.Select(Norm).SequenceEqual((i.Bullets ?? []).Select(Norm))
                    && (i.Skills ?? []).Select(Skill).All(n => e.Skills.Any(s => Skill(s.Name) == n)), e => e.Id),
            MarkAll(raw.Projects, projects, (p, i) => Same(p.Title, i.Title) && (p.RepositoryUrl is null || i.RepositoryUrl is null || Same(p.RepositoryUrl, i.RepositoryUrl)),
                (p, i) => p.RepositoryUrl is not null && Same(p.RepositoryUrl, i.RepositoryUrl),
                (p, i) => Same(p.Description, i.Description) && Eq(p.Start, i.Start) && Eq(p.End, i.End) && Same(p.Role, i.Role)
                    && (i.Skills ?? []).Select(Skill).All(n => p.Skills.Any(s => Skill(s.Name) == n)), p => p.Id),
            MarkAll(raw.Education, education, (e, i) => Same(e.Institution, i.Institution) && Same(e.Degree, i.Degree), (e, i) => Eq(e.Graduation, i.Graduation) && e.Graduation is not null,
                (e, i) => Same(e.Field, i.Field) && Eq(e.Graduation, i.Graduation) && Same(e.Honors, i.Honors), e => e.Id),
            MarkAll(raw.Certifications, certifications, (c, i) => Same(c.Name, i.Name) && Same(c.Issuer, i.Issuer), (c, i) => Eq(c.Earned, i.Earned) && c.Earned is not null,
                (c, i) => Eq(c.Earned, i.Earned) && Eq(c.Expires, i.Expires) && Eq(c.CredentialUrl, i.CredentialUrl), c => c.Id)) { Notes = raw.Notes };
    }

    /// <summary>
    /// Marks each proposed item against the records already held. A held record is claimed by at most one item, an exact match
    /// (same start month, same link) first, so two similar roles are never both "changed" against one record. The rest are new.
    /// </summary>
    private static List<ProposedItem<TReq>> MarkAll<TReq, TCur>(IReadOnlyList<ProposedItem<TReq>> items, IReadOnlyList<TCur> existing,
        Func<TCur, TReq, bool> matches, Func<TCur, TReq, bool> exact, Func<TCur, TReq, bool> same, Func<TCur, Guid> id) where TCur : class
    {
        var claimed = new TCur?[items.Count];
        var taken = new HashSet<Guid>();
        for (var pass = 0; pass < 2; pass++)
            for (var n = 0; n < items.Count; n++)
            {
                if (claimed[n] is not null) continue;
                var found = existing.FirstOrDefault(c => !taken.Contains(id(c)) && matches(c, items[n].Item) && (pass == 1 || exact(c, items[n].Item)));
                if (found is null) continue;
                claimed[n] = found;
                taken.Add(id(found));
            }
        return items.Select((x, n) => Mark(x, claimed[n], same, id)).ToList();
    }

    private static ProposedItem<TReq> Mark<TReq, TCur>(ProposedItem<TReq> item, TCur? match, Func<TCur, TReq, bool> same, Func<TCur, Guid> id) where TCur : class =>
        match is null ? item with { Status = "new", ExistingId = null } : item with { Status = same(match, item.Item) ? "same" : "changed", ExistingId = id(match) };

    private static string? Differs(string? proposed, string? held) => proposed is null || Eq(proposed, held) ? null : proposed;

    /// <summary>Lower case, accents folded, company suffixes and punctuation dropped, spaces collapsed: how two spellings are compared.</summary>
    public static string Norm(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return "";
        var sb = new StringBuilder();
        foreach (var c in value.Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark) continue;
            sb.Append(char.IsLetterOrDigit(c) ? char.ToLowerInvariant(c) : ' ');
        }
        return string.Join(' ', Suffixes().Replace(sb.ToString(), " ").Split(' ', StringSplitOptions.RemoveEmptyEntries));
    }

    private static bool Same(string? a, string? b) => Norm(a) == Norm(b);
    private static bool Eq(string? a, string? b) => string.Equals(a ?? "", b ?? "", StringComparison.OrdinalIgnoreCase);
    private static bool Compatible(string? a, string? b) => a is null || b is null || a == b;

    private static List<string?> Names(IEnumerable<string> names)
    {
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        return names.Select(n => ProfileRules.CleanLine(n)).Where(n => n is { Length: > 0 and <= ProfileLimits.MaxSkillName } && seen.Add(n!)).Take(ProfileRecordLimits.MaxSkillsPerRecord).ToList();
    }

    private static string? Line(string? value, int max = ProfileRecordLimits.MaxLine)
    {
        var clean = ProfileRules.CleanLine(value);
        return clean is null ? null : Cut(clean, max);
    }

    private static string Cut(string value, int max) => value.Length <= max ? value : value[..max].TrimEnd();

    [GeneratedRegex(@"\b(inc|ltd|llc|gmbh|pvt|corp|co)\b")]
    private static partial Regex Suffixes();
}
