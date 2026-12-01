using System.Text.RegularExpressions;
using CareerStudio.Modules.Profiles.BusinessObjects;
using CareerStudio.Modules.Resumes.BusinessObjects;

namespace CareerStudio.Modules.Jobs.BusinessObjects;

public static class ChangeTypes
{
    public const string RewriteBullet = "rewrite_bullet";
    public const string RewriteSummary = "rewrite_summary";
    public const string ReorderSkills = "reorder_skills";
    /// <summary>Adds a skill from the profile to the resume's skills. Only ever proposed by the application, never by a tailor.</summary>
    public const string AddSkill = "add_skill";
    /// <summary>
    /// A new bullet point for one position, written by the tailoring agent from the job description. It is a
    /// suggestion of something the person may have done there, not something the resume states, so it is only
    /// proposed when extra points are wanted to fill the page and the person must confirm it.
    /// </summary>
    public const string AddBullet = "add_bullet";
}

public static class ChangeDecisions
{
    public const string Accepted = "accepted";
    public const string Rejected = "rejected";
}

/// <summary>A change as a tailor (the agent or the basic one) proposes it, before the application checks it.</summary>
/// <param name="Text">New wording, for the two rewrite types.</param>
/// <param name="Order">The skill items in their new order, for <see cref="ChangeTypes.ReorderSkills"/>.</param>
public sealed record RawChange(string? Type, string? EntryId, string? BulletId, string? Text, IReadOnlyList<string?>? Order, string? Reason);

/// <summary>A change that passed the checks and can be shown to the person and applied.</summary>
/// <param name="Where">Human-readable location, e.g. "Lead Backend Engineer · Northwind".</param>
/// <param name="Before">Taken from the resume by the application, never from the tailor.</param>
/// <param name="Order">For a reorder: the bullet ids in their new order.</param>
/// <param name="Decision">Null until the person decides, then accepted or rejected.</param>
public sealed record TailoringChange(
    string Id, string Type, string EntryId, string? BulletId, string Where,
    string Before, string After, string Reason, IReadOnlyList<string>? Order, string? Decision = null);

/// <summary>
/// What a tailor may and may not do to a resume. By construction a change can only alter the wording of an
/// existing bullet point, the wording of the summary, or the order of items in a skills group, so employers,
/// titles, dates, education and contact details cannot be touched. On top of that, new wording is refused if it
/// introduces a number that is not in the original, or a recognised skill that is not already in that position
/// (for the summary: in the resume or the profile). The person still approves every change.
/// The one exception is <see cref="ChangeTypes.AddBullet"/>: when extra points are wanted to fill the page, a
/// tailor may suggest new bullet points for a position. Those may not contain any figure the position does not
/// already state, nor a recognised skill that is in neither that position nor the profile, and each is shown
/// to the person as new, to be accepted only if it is true.
/// Separately, the application itself may propose adding a skill to the skills list, and only when the job
/// asks for it and the person's profile lists it (<see cref="ProposeSkills"/>).
/// </summary>
public static partial class TailoringRules
{
    public const int MaxChanges = 30;
    public const int MaxBullet = 500;
    public const int MaxSummary = 1_200;
    public const int MaxReason = 300;
    /// <summary>The most new bullet points that may be suggested for one position.</summary>
    public const int MaxAddedPerEntry = 3;
    public const int MinAddedBullet = 25;

    public sealed record Result(IReadOnlyList<TailoringChange> Changes, int Dropped);

    public static Result Enforce(
        IEnumerable<RawChange?> proposed, ResumeContent resume, IReadOnlyList<string> profileSkills,
        RuleBasedResumeExtractor reader, RelatedSkills related, int extraPointsPerEntry = 0)
    {
        var changes = new List<TailoringChange>();
        var addedTo = new Dictionary<string, List<string>>(StringComparer.Ordinal);
        extraPointsPerEntry = Math.Clamp(extraPointsPerEntry, 0, MaxAddedPerEntry);
        var dropped = 0;
        var targets = new HashSet<string>(StringComparer.Ordinal);
        HashSet<string> Skills(string text) => reader.FindMentions(text).Select(m => related.Canonical(m.Name)).ToHashSet(StringComparer.Ordinal);

        var resumeText = AllText(resume);
        var resumeSkills = new Lazy<HashSet<string>>(() => Skills(resumeText));
        var profile = profileSkills.Select(related.Canonical).ToHashSet(StringComparer.Ordinal);

        foreach (var raw in proposed)
        {
            if (changes.Count >= MaxChanges) break;
            if (raw is null) { dropped++; continue; }
            var located = Locate(resume, raw.EntryId);
            if (located is not var (section, entry)) { dropped++; continue; }
            var reason = Cut(ProfileRules.CleanLine(raw.Reason) ?? "", MaxReason);
            var id = $"chg_{changes.Count + 1}";

            switch (raw.Type?.Trim().ToLowerInvariant())
            {
                case ChangeTypes.RewriteBullet when section.Type is SectionTypes.Experience or SectionTypes.Projects:
                {
                    var bullet = entry.Bullets.FirstOrDefault(b => b.Id == raw.BulletId);
                    var after = ProfileRules.CleanLine(raw.Text);
                    if (bullet is null || after is null || after.Length > MaxBullet || !targets.Add($"b:{bullet.Id}")) { dropped++; break; }
                    if (Same(after, bullet.Text)) break; // not a change; nothing to report
                    var entryText = EntryText(entry);
                    if (!Numbers(after).IsSubsetOf(Numbers(bullet.Text)) || !Skills(after).IsSubsetOf(Skills(entryText))) { dropped++; break; }
                    changes.Add(new TailoringChange(id, ChangeTypes.RewriteBullet, entry.Id, bullet.Id, Label(section, entry), bullet.Text, after, reason, null));
                    break;
                }
                case ChangeTypes.AddBullet when section.Type == SectionTypes.Experience:
                {
                    var after = ProfileRules.CleanLine(raw.Text);
                    var added = addedTo.TryGetValue(entry.Id, out var list) ? list : addedTo[entry.Id] = [];
                    if (after is null || after.Length < MinAddedBullet || after.Length > MaxBullet
                        || added.Count >= extraPointsPerEntry || entry.Bullets.Count + added.Count >= ContentLimits.MaxBulletsPerEntry
                        || entry.Bullets.Any(b => Same(b.Text, after)) || added.Any(a => Same(a, after))) { dropped++; break; }
                    // No invented figures, and no tool the person has not said they know.
                    var allowed = Skills(EntryText(entry));
                    allowed.UnionWith(profile);
                    if (Numbers(after).Count > 0 && !Numbers(after).IsSubsetOf(Numbers(EntryText(entry))) || !Skills(after).IsSubsetOf(allowed)) { dropped++; break; }
                    added.Add(after);
                    changes.Add(new TailoringChange(id, ChangeTypes.AddBullet, entry.Id, null, Label(section, entry), "", after, reason, null));
                    break;
                }
                case ChangeTypes.RewriteSummary when section.Type == SectionTypes.Summary:
                {
                    var before = entry.Field(SectionTypes.Fields.Text);
                    var after = TextSanitizer.MultiLine(raw.Text);
                    if (after.Length == 0 || after.Length > MaxSummary || !targets.Add($"s:{entry.Id}")) { dropped++; break; }
                    if (Same(after, before)) break;
                    var allowedSkills = new HashSet<string>(resumeSkills.Value, StringComparer.Ordinal);
                    allowedSkills.UnionWith(profile);
                    if (!Numbers(after).IsSubsetOf(Numbers(resumeText)) || !Skills(after).IsSubsetOf(allowedSkills)) { dropped++; break; }
                    changes.Add(new TailoringChange(id, ChangeTypes.RewriteSummary, entry.Id, null, "Summary", before, after, reason, null));
                    break;
                }
                case ChangeTypes.ReorderSkills when section.Type == SectionTypes.Skills:
                {
                    var order = Reorder(entry, raw.Order);
                    if (order is null || !targets.Add($"k:{entry.Id}")) { dropped++; break; }
                    if (order.SequenceEqual(entry.Bullets.Select(b => b.Id))) break;
                    var byId = entry.Bullets.ToDictionary(b => b.Id, b => b.Text);
                    var name = entry.Field(SectionTypes.Fields.Name);
                    changes.Add(new TailoringChange(id, ChangeTypes.ReorderSkills, entry.Id, null, name.Length > 0 ? $"Skills · {name}" : "Skills",
                        string.Join(", ", entry.Bullets.Select(b => b.Text)), string.Join(", ", order.Select(o => byId[o])), reason, order));
                    break;
                }
                default:
                    dropped++;
                    break;
            }
        }
        return new Result(changes, dropped);
    }

    /// <summary>
    /// Proposals to add skills the job asks for that the profile lists but the resume does not mention. They go
    /// into the first skills group. Nothing is proposed for a term the profile does not list: that would be a claim
    /// the person has not made.
    /// </summary>
    /// <param name="resume">The resume as it would be with the other proposed changes applied.</param>
    public static IReadOnlyList<TailoringChange> ProposeSkills(
        IReadOnlyList<string> terms, ResumeContent resume, IReadOnlyList<string> profileSkills, int firstNumber,
        RuleBasedResumeExtractor reader, RelatedSkills related)
    {
        var group = resume.Sections.Where(s => s.Type == SectionTypes.Skills && s.Visible).SelectMany(s => s.Entries).FirstOrDefault();
        if (group is null) return [];
        var profile = profileSkills.Select(related.Canonical).ToHashSet(StringComparer.Ordinal);
        var name = group.Field(SectionTypes.Fields.Name);
        var room = Math.Min(ContentLimits.MaxBulletsPerEntry - group.Bullets.Count, MaxChanges);

        return terms
            .Where(t => t.Length <= ProfileLimits.MaxSkillName && profile.Contains(related.Canonical(t)) && !KeywordMatch.Covers(resume, t, reader, related))
            .Take(Math.Max(room, 0))
            .Select((term, i) => new TailoringChange($"chg_{firstNumber + i}", ChangeTypes.AddSkill, group.Id, null,
                name.Length > 0 ? $"Skills · {name}" : "Skills", "", term,
                "The job asks for this and your profile lists it, but your resume does not mention it.", null))
            .ToList();
    }

    /// <summary>
    /// Returns a copy of the resume with the given changes applied. Skills are added last, so a reorder of the same group still fits. A change whose target no longer matches
    /// (the bullet is gone or its text differs from <c>Before</c>) is skipped; the count applied is returned.
    /// </summary>
    public static (ResumeContent Content, int Applied) Apply(ResumeContent resume, IEnumerable<TailoringChange> changes)
    {
        var copy = ContentJson.DeserializeContent(ContentJson.Serialize(resume));
        var applied = 0;
        foreach (var change in changes.OrderBy(c => c.Type == ChangeTypes.AddSkill ? 1 : 0))
        {
            if (Locate(copy, change.EntryId) is not var (section, entry)) continue;
            switch (change.Type)
            {
                case ChangeTypes.RewriteBullet:
                    var bullet = entry.Bullets.FirstOrDefault(b => b.Id == change.BulletId);
                    if (bullet is null || bullet.Text != change.Before) continue;
                    bullet.Text = change.After;
                    applied++;
                    break;
                case ChangeTypes.RewriteSummary:
                    if (entry.Field(SectionTypes.Fields.Text) != change.Before) continue;
                    entry.Fields[SectionTypes.Fields.Text] = change.After;
                    applied++;
                    break;
                case ChangeTypes.ReorderSkills:
                    var byId = entry.Bullets.ToDictionary(b => b.Id);
                    if (change.Order is null || change.Order.Count != byId.Count || !change.Order.All(byId.ContainsKey)) continue;
                    entry.Bullets = change.Order.Select(o => byId[o]).ToList();
                    applied++;
                    break;
                case ChangeTypes.AddBullet:
                    if (section.Type != SectionTypes.Experience || entry.Bullets.Count >= ContentLimits.MaxBulletsPerEntry) continue;
                    if (!entry.Bullets.Any(b => Same(b.Text, change.After)))
                        entry.Bullets.Add(new ResumeBullet { Id = ContentFactory.NewId("bul"), Text = change.After });
                    applied++;
                    break;
                case ChangeTypes.AddSkill:
                    if (section.Type != SectionTypes.Skills || entry.Bullets.Count >= ContentLimits.MaxBulletsPerEntry) continue;
                    if (!entry.Bullets.Any(b => Same(b.Text, change.After)))
                        entry.Bullets.Add(new ResumeBullet { Id = ContentFactory.NewId("bul"), Text = change.After });
                    applied++;
                    break;
            }
        }
        return (copy, applied);
    }

    /// <summary>Every word in the resume except contact details, for checking what new wording may refer to.</summary>
    public static string AllText(ResumeContent resume) =>
        string.Join('\n', resume.Sections.SelectMany(s => s.Entries).Select(EntryText));

    private static string EntryText(ResumeEntry entry) =>
        string.Join('\n', entry.Fields.Values.Concat(entry.Bullets.Select(b => b.Text)));

    private static (ResumeSection Section, ResumeEntry Entry)? Locate(ResumeContent resume, string? entryId)
    {
        if (string.IsNullOrEmpty(entryId)) return null;
        foreach (var section in resume.Sections)
            if (section.Entries.FirstOrDefault(e => e.Id == entryId) is { } entry) return (section, entry);
        return null;
    }

    /// <summary>Maps the proposed item texts back to bullet ids. Null unless it is exactly the same items, each once.</summary>
    private static List<string>? Reorder(ResumeEntry entry, IReadOnlyList<string?>? order)
    {
        if (order is null || order.Count != entry.Bullets.Count || entry.Bullets.Count < 2) return null;
        var remaining = entry.Bullets.ToList();
        var ids = new List<string>();
        foreach (var item in order)
        {
            var match = remaining.FirstOrDefault(b => Same(b.Text, item ?? ""));
            if (match is null) return null;
            remaining.Remove(match);
            ids.Add(match.Id);
        }
        return ids;
    }

    private static string Label(ResumeSection section, ResumeEntry entry)
    {
        var parts = new[] { entry.Field(SectionTypes.Fields.Title), entry.Field(SectionTypes.Fields.Employer), entry.Field(SectionTypes.Fields.Name) }
            .Where(p => p.Length > 0).ToArray();
        return parts.Length > 0 ? string.Join(" · ", parts) : section.Title;
    }

    private static bool Same(string a, string b) =>
        string.Equals(string.Join(' ', a.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)), string.Join(' ', b.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)), StringComparison.OrdinalIgnoreCase);

    private static string Cut(string value, int max) => value.Length <= max ? value : value[..max].TrimEnd();

    /// <summary>The figures in a text ("30%", "2,000,000", "1.5"), normalised so "2,000" and "2000" compare equal.</summary>
    private static HashSet<string> Numbers(string text) =>
        NumberToken().Matches(text).Select(m => m.Value.Replace(",", "").TrimEnd('.')).Where(n => n.Length > 0).ToHashSet(StringComparer.Ordinal);

    [GeneratedRegex(@"\d[\d,]*(?:\.\d+)?%?")]
    private static partial Regex NumberToken();
}
