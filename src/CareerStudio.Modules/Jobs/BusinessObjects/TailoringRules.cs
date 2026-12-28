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
    /// Adds to the resume's skills a skill the job asks for that is in neither the resume nor the profile. The
    /// application cannot know the person has it, so it is offered unticked and added only if they tick it.
    /// Only ever proposed by the application.
    /// </summary>
    public const string SuggestSkill = "suggest_skill";
    /// <summary>
    /// A new bullet point for one position, written by the tailoring agent from the job description. It is a
    /// suggestion of something the person may have done there, not something the resume states, so it is only
    /// proposed when extra points are wanted to fill the page and the person must confirm it.
    /// </summary>
    public const string AddBullet = "add_bullet";
    /// <summary>
    /// Takes one bullet point out, to keep the resume to the number of pages wanted. Only ever proposed by the
    /// application, for the points that have least to do with the job.
    /// </summary>
    public const string RemoveBullet = "remove_bullet";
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
    string Before, string After, string Reason, IReadOnlyList<string>? Order, string? Decision = null)
{
    /// <summary>
    /// For a removal: true when it is only needed to make room for the suggested new points. Those start
    /// unticked, so this does too, and it follows them as the person ticks them.
    /// </summary>
    public bool ForNewPoints { get; init; }

    /// <summary>
    /// For a new point: skills it names that its position does not state. Such a point says the person used
    /// them there, which only they know, so it starts unticked and names what it would claim.
    /// </summary>
    public IReadOnlyList<string>? Unstated { get; init; }

    /// <summary>For a reorder: the bullet ids in their order before the change, so it can be taken back. Null on older proposals.</summary>
    public IReadOnlyList<string>? BeforeOrder { get; init; }

    /// <summary>For a removal: where the point stood in its position, so taking the removal back puts it there. Null on older proposals.</summary>
    public int? BeforeIndex { get; init; }

    /// <summary>
    /// Set when the person took this new point or wording out of the resume themselves (found when the choices were next changed).
    /// It is then only put back by a tick the person makes after being told it was marked not used, never by a list sent from an older view.
    /// </summary>
    public bool TakenOut { get; init; }

    /// <summary>
    /// When the person changed the wording before applying: what the AI proposed (<see cref="After"/> then holds the person's text).
    /// Null when not edited.
    /// </summary>
    public string? Suggested { get; init; }
}

/// <summary>How a change was taken back or put back on the current resume.</summary>
public enum AdjustResult
{
    /// <summary>The resume now matches the person's choice (it was changed).</summary>
    Changed,
    /// <summary>It already did, so nothing was touched.</summary>
    NoChange,
    /// <summary>The text is no longer what was applied (the person edited it, or the point is gone): left alone.</summary>
    Kept,
}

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
/// asks for it: as a normal proposal when the person's profile lists it, and otherwise as a suggestion that is
/// left unticked for the person to confirm (<see cref="ProposeSkills"/>).
/// </summary>
public static partial class TailoringRules
{
    /// <summary>Enough for every point of a long resume to be reworded once, with room for new points.</summary>
    public const int MaxChanges = 120;
    public const int MaxBullet = 500;
    public const int MaxSummary = 1_200;
    public const int MaxReason = 300;
    /// <summary>The most new bullet points that may be suggested for one position.</summary>
    public const int MaxAddedPerEntry = 3;
    public const int MinAddedBullet = 25;
    public const int MaxRemovals = 25;
    /// <summary>A position is never cut below this many bullet points to save space.</summary>
    public const int MinBulletsKept = 3;
    /// <summary>New points that may be suggested for each of the most recent positions, to show the job's skills where readers look first.</summary>
    public const int RecentPoints = 3;
    /// <summary>How many of the latest positions are made to show the job's skills: readers rarely look further back.</summary>
    public const int RecentPositions = 2;
    /// <summary>How many of the job's skills missing from the most recent position are put to the tailor.</summary>
    public const int RecentSkills = 6;

    /// <summary>
    /// The position a reader looks at first: the one marked current, else the one that ended (or, failing that,
    /// started) latest, else the first listed. Null when the resume has no experience.
    /// </summary>
    public static ResumeEntry? MostRecent(ResumeContent resume) => Recent(resume, 1).FirstOrDefault();

    /// <summary>
    /// The latest positions, the most recent first: those marked current, then by the date they ended (or, failing
    /// that, started), then, for positions with no dates, in the order they are listed.
    /// </summary>
    public static IReadOnlyList<ResumeEntry> Recent(ResumeContent resume, int count = RecentPositions)
    {
        var entries = resume.Sections.Where(s => s.Visible && s.Type == SectionTypes.Experience).SelectMany(s => s.Entries).ToList();
        static string Latest(ResumeEntry e) => e.Field(SectionTypes.Fields.End) is { Length: > 0 } end ? end : e.Field(SectionTypes.Fields.Start);
        // Dates are kept as YYYY-MM, which sort as text. The sort is stable, so entries that tie keep their place in the list.
        return entries
            .OrderByDescending(e => e.Field(SectionTypes.Fields.Current) == "true")
            .ThenByDescending(e => Latest(e).Length > 0)
            .ThenByDescending(Latest, StringComparer.Ordinal)
            .Take(count).ToList();
    }

    /// <summary>
    /// For the latest positions: the points that have nothing to do with this job, to be taken out in favour of the
    /// new points suggested there. One goes for each new point on that position, never more, and only a point
    /// that covers none of the job's terms; a position keeps at least <see cref="MinBulletsKept"/> of its own
    /// points and its "Environment:" line. Each is tied to the new points (<see cref="TailoringChange.ForNewPoints"/>),
    /// so it is only used when they are.
    /// </summary>
    public static IReadOnlyList<TailoringChange> ProposeSwaps(
        ResumeContent resume, IReadOnlyList<TailoringChange> changes, IReadOnlyList<string> terms, IReadOnlyCollection<string> recentEntryIds,
        int firstNumber, RuleBasedResumeExtractor reader, RelatedSkills related)
    {
        var swaps = new List<TailoringChange>();
        foreach (var (section, entry) in resume.Sections.Where(s => s.Visible && s.Type == SectionTypes.Experience)
                     .SelectMany(s => s.Entries.Select(e => (s, e))).Where(x => recentEntryIds.Contains(x.e.Id)))
        {
            var added = changes.Count(c => c.Type == ChangeTypes.AddBullet && c.EntryId == entry.Id);
            var own = entry.Bullets.Where(b => !IsTechLine(b.Text) && b.Text.Trim().Length > 0).ToList();
            var room = Math.Min(added, own.Count - MinBulletsKept);
            if (room <= 0) continue;
            // The last listed go first: a position leads with what mattered most in it.
            foreach (var bullet in own.Where(b => KeywordMatch.Relevance(b.Text, terms, reader, related) == 0).Reverse().Take(room))
                swaps.Add(new TailoringChange($"chg_{firstNumber + swaps.Count}", ChangeTypes.RemoveBullet, entry.Id, bullet.Id, Label(section, entry), bullet.Text, "",
                    "Taken out in favor of the new points on this position. It mentions none of the keywords found for this job.", null) { ForNewPoints = true, BeforeIndex = entry.Bullets.IndexOf(bullet) });
        }
        return swaps;
    }

    /// <summary>
    /// Skills the job names that the most recent position does not mention although the person has them (in
    /// their profile, or stated elsewhere in the resume), most important first. These are what a reader of the
    /// latest position would look for and not find.
    /// </summary>
    public static IReadOnlyList<string> MissingFromRecent(
        ResumeContent resume, ResumeEntry recent, IReadOnlyList<string> terms, IReadOnlyList<string> profileSkills, RuleBasedResumeExtractor reader, RelatedSkills related)
    {
        HashSet<string> Skills(string text) => reader.FindMentions(text).Select(m => related.Canonical(m.Name)).ToHashSet(StringComparer.Ordinal);
        var there = Skills(EntryText(recent));
        var known = Skills(AllText(resume));
        known.UnionWith(profileSkills.Select(related.Canonical));
        var missing = new List<string>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var term in terms)
        {
            foreach (var mention in reader.FindMentions(term))
            {
                var skill = related.Canonical(mention.Name);
                if (there.Contains(skill) || !known.Contains(skill) || !seen.Add(skill)) continue;
                missing.Add(mention.Name);
                if (missing.Count >= RecentSkills) return missing;
            }
        }
        return missing;
    }

    /// <summary>
    /// A line that lists what was used in a job ("Environment: C#, SQL Server"), which some resumes put after a
    /// job's bullet points. New points go before it, and it is never removed to save space.
    /// </summary>
    public static bool IsTechLine(string text) => TechLine().IsMatch(text);

    [GeneratedRegex(@"^\s*(environment|technologies|technology|tech(nical)?\s+stack|tools(\s+used)?|skills\s+used)\s*[:\-–]", RegexOptions.IgnoreCase)]
    private static partial Regex TechLine();

    /// <summary>
    /// Bullet points to take out until the resume is no longer too long: the ones that
    /// cover fewest of the job's terms first, from older positions first, leaving every position at least
    /// <see cref="MinBulletsKept"/>. "Environment:" lines are never chosen. A point that another change rewords
    /// may be chosen; the caller then drops that rewording, since the point is going.
    /// </summary>
    /// <param name="changes">The changes that will be applied unless the person unticks them.</param>
    /// <param name="excess">How much too long a resume is, in any unit; zero or less means it fits.</param>
    public static (IReadOnlyList<TailoringChange> Removals, bool Fits) ProposeRemovals(
        ResumeContent resume, IReadOnlyList<TailoringChange> changes, IReadOnlyList<string> terms, Func<ResumeContent, double> excess,
        int pages, int firstNumber, RuleBasedResumeExtractor reader, RelatedSkills related)
    {
        var current = Apply(resume, changes).Content;
        if (excess(current) <= 0) return ([], true);

        var entries = resume.Sections.Where(s => s.Visible && s.Type == SectionTypes.Experience).SelectMany(s => s.Entries.Select(e => (Section: s, Entry: e))).ToList();
        var candidates = entries
            .SelectMany((x, order) => x.Entry.Bullets.Select((b, index) => (x.Section, x.Entry, Bullet: b, Order: order, Index: index)))
            .Where(c => !IsTechLine(c.Bullet.Text) && c.Bullet.Text.Trim().Length > 0)
            .Select(c => (c.Section, c.Entry, c.Bullet, c.Order, c.Index, Relevance: KeywordMatch.Relevance(c.Bullet.Text, terms, reader, related)))
            .OrderBy(c => c.Relevance).ThenByDescending(c => c.Order).ThenByDescending(c => c.Index)
            .ToList();
        // Points another change already takes out are not candidates, and no longer count towards what a position keeps.
        var gone = changes.Where(c => c.Type == ChangeTypes.RemoveBullet).Select(c => c.BulletId).ToHashSet(StringComparer.Ordinal);
        candidates.RemoveAll(c => gone.Contains(c.Bullet.Id));
        var left = entries.ToDictionary(x => x.Entry.Id, x => x.Entry.Bullets.Count(b => !IsTechLine(b.Text) && !gone.Contains(b.Id)), StringComparer.Ordinal);

        var removals = new List<TailoringChange>();
        var word = pages == 1 ? "page" : "pages";
        foreach (var c in candidates)
        {
            if (removals.Count >= MaxRemovals) break;
            if (left[c.Entry.Id] <= MinBulletsKept) continue;
            left[c.Entry.Id]--;
            var reason = c.Relevance == 0
                ? $"Taken out to keep the resume to {pages} {word}. It mentions none of the keywords found for this job."
                : $"Taken out to keep the resume to {pages} {word}. It is among the points that have least to do with this job.";
            removals.Add(new TailoringChange($"chg_{firstNumber + removals.Count}", ChangeTypes.RemoveBullet, c.Entry.Id, c.Bullet.Id, Label(c.Section, c.Entry), c.Bullet.Text, "", reason, null) { BeforeIndex = c.Entry.Bullets.IndexOf(c.Bullet) });
            Locate(current, c.Entry.Id)?.Entry.Bullets.RemoveAll(b => b.Id == c.Bullet.Id);
            if (excess(current) <= 0) return (removals, true);
        }
        return (removals, false);
    }

    public sealed record Result(IReadOnlyList<TailoringChange> Changes, int Dropped);

    public static Result Enforce(
        IEnumerable<RawChange?> proposed, ResumeContent resume, IReadOnlyList<string> profileSkills,
        RuleBasedResumeExtractor reader, RelatedSkills related, int extraPointsPerEntry = 0, int? maxPointChars = null,
        IReadOnlyDictionary<string, AddedPosition>? addedPositions = null, string? personNotes = null, IReadOnlyCollection<string>? recentEntryIds = null)
    {
        // What the person wrote about this job ("add mainframe work to my DWD project") is their own statement, so a
        // tool or figure named there may appear in a new point, like one named in their profile.
        personNotes ??= "";
        // Positions the person added for this job start with no points: as many as they asked for may be suggested,
        // and their own notes about the work count as what the position states.
        addedPositions ??= new Dictionary<string, AddedPosition>();
        // A point may not run past two lines: a new one never, a reworded one unless it is at least shorter than before.
        var longest = maxPointChars ?? MaxBullet;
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
                    if (after.Length > longest && after.Length >= bullet.Text.Length) { dropped++; break; }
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
                    var notes = addedPositions.TryGetValue(entry.Id, out var position) ? position.Notes : null;
                    // The latest positions may always take a few: that is where the job's skills should be seen.
                    var recent = position is null && recentEntryIds is not null && recentEntryIds.Contains(entry.Id);
                    var allowance = position?.Points ?? (recent ? Math.Max(extraPointsPerEntry, RecentPoints) : extraPointsPerEntry);
                    if (after is null || after.Length < MinAddedBullet || after.Length > Math.Min(MaxBullet, longest)
                        || added.Count >= allowance || entry.Bullets.Count + added.Count >= ContentLimits.MaxBulletsPerEntry
                        || entry.Bullets.Any(b => Same(b.Text, after)) || added.Any(a => Same(a, after))) { dropped++; break; }
                    // No invented figures, and no tool the person has not said they know.
                    var stated = EntryText(entry) + "\n" + (notes ?? "") + "\n" + personNotes;
                    var allowed = Skills(stated);
                    allowed.UnionWith(profile);
                    // On the latest positions a skill the resume states anywhere may be named too: the person has
                    // claimed it, though not there, so the point is marked for them to confirm.
                    if (recent) allowed.UnionWith(resumeSkills.Value);
                    if (Numbers(after).Count > 0 && !Numbers(after).IsSubsetOf(Numbers(stated)) || !Skills(after).IsSubsetOf(allowed)) { dropped++; break; }
                    added.Add(after);
                    var statedThere = Skills(stated);
                    var unstated = recent
                        ? reader.FindMentions(after).Where(m => !statedThere.Contains(related.Canonical(m.Name))).Select(m => m.Name).Distinct(StringComparer.OrdinalIgnoreCase).ToList()
                        : [];
                    changes.Add(new TailoringChange(id, ChangeTypes.AddBullet, entry.Id, null, Label(section, entry), "", after, reason, null) { Unstated = unstated.Count > 0 ? unstated : null });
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
                        string.Join(", ", entry.Bullets.Select(b => b.Text)), string.Join(", ", order.Select(o => byId[o])), reason, order) { BeforeOrder = entry.Bullets.Select(b => b.Id).ToList() });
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
    /// Proposals to add skills the job asks for that the resume does not mention. They go into the first skills
    /// group. A skill the profile lists is an ordinary proposal. One the profile does not list is a suggestion
    /// (<see cref="ChangeTypes.SuggestSkill"/>): a claim the person has not made, so they must tick it themselves.
    /// Terms that are not something to put in a skills list (a degree, a certification, years of experience,
    /// a long phrase) are not suggested.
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

        var where = name.Length > 0 ? $"Skills · {name}" : "Skills";
        var missing = terms.Where(t => t.Length <= ProfileLimits.MaxSkillName && !KeywordMatch.Covers(resume, t, reader, related)).ToList();
        var owned = missing.Where(t => profile.Contains(related.Canonical(t)))
            .Select(t => (Term: t, Type: ChangeTypes.AddSkill, Reason: "The job asks for this and your profile lists it, but your resume does not mention it."));
        var suggested = missing.Where(t => !profile.Contains(related.Canonical(t)) && IsSkillLike(t, reader))
            .Select(t => (Term: SkillName(t), Type: ChangeTypes.SuggestSkill, Reason: "The job asks for this. It is not in your resume or your profile, so tick it only if you have this skill."));
        return owned.Concat(suggested)
            .Take(Math.Max(room, 0))
            .Select((c, i) => new TailoringChange($"chg_{firstNumber + i}", c.Type, group.Id, null, where, "", c.Term, c.Reason, null))
            .ToList();
    }

    private static readonly string[] NotSkills = ["degree", "certif", "experience", "years", "domain", "leadership", "customer", "team"];

    /// <summary>Whether a job term is something a skills list could hold: a known skill, or a short phrase that is not a qualification.</summary>
    private static bool IsSkillLike(string term, RuleBasedResumeExtractor reader)
    {
        if (NotSkills.Any(n => term.Contains(n, StringComparison.OrdinalIgnoreCase))) return false;
        return reader.FindMentions(term).Count > 0 || term.Split(' ', StringSplitOptions.RemoveEmptyEntries).Length <= 3;
    }

    /// <summary>The skill as it should read in a list: without a trailing list of versions or an aside ("Angular 4.0/7.0" → "Angular").</summary>
    private static string SkillName(string term)
    {
        var name = KeywordMatch.Core(term);
        return name.Length > 0 ? name : term;
    }

    /// <summary>
    /// Checks the person's own wording for suggested points and returns the changes with it in <see cref="TailoringChange.After"/>
    /// (the proposal kept in <see cref="TailoringChange.Suggested"/>). The text is cleaned the way the resume save path cleans it
    /// and held to the same limits. Returns every problem in plain language instead, one per change under the path <c>edits.&lt;changeId&gt;</c>.
    /// </summary>
    public static (List<TailoringChange>? Changes, IReadOnlyDictionary<string, string[]>? Errors) ApplyEdits(
        IReadOnlyList<TailoringChange> changes, IReadOnlyCollection<string> accepted, IReadOnlyDictionary<string, string>? edits)
    {
        var result = changes.ToList();
        if (edits is null || edits.Count == 0) return (result, null);
        var errors = new Dictionary<string, string[]>(StringComparer.Ordinal);
        foreach (var (id, raw) in edits)
        {
            var path = $"edits.{id}";
            var i = result.FindIndex(c => string.Equals(c.Id, id, StringComparison.Ordinal));
            if (i < 0) { errors[path] = ["You can only change the wording of a point in this proposal."]; continue; }
            var change = result[i];
            if (!accepted.Contains(id, StringComparer.Ordinal)) { errors[path] = ["Tick a point to use it before changing its wording."]; continue; }
            if (change.Type is not (ChangeTypes.RewriteBullet or ChangeTypes.AddBullet or ChangeTypes.RewriteSummary))
            { errors[path] = ["The wording of this kind of change cannot be edited."]; continue; }
            var summary = change.Type == ChangeTypes.RewriteSummary;
            var text = summary ? TextSanitizer.MultiLine(raw) : TextSanitizer.SingleLine(raw);
            var max = summary ? ContentLimits.MaxMultilineLength : ContentLimits.MaxBulletLength;
            if (text.Length == 0) { errors[path] = ["Write some text, or use the suggested wording."]; continue; }
            if (text.Length > max) { errors[path] = [$"Keep this to {max:N0} characters. It is now {text.Length:N0}."]; continue; }
            if (text != change.After) result[i] = change with { After = text, Suggested = change.After };
        }
        return errors.Count > 0 ? (null, errors) : (result, null);
    }

    /// <summary>
    /// Returns a copy of the resume with the given changes applied. Skills are added last, so a reorder of the same group still fits. A change whose target no longer matches
    /// (the bullet is gone or its text differs from <c>Before</c>) is skipped; the count applied is returned.
    /// </summary>
    public static (ResumeContent Content, int Applied) Apply(ResumeContent resume, IEnumerable<TailoringChange> changes)
    {
        var copy = ContentJson.DeserializeContent(ContentJson.Serialize(resume));
        var applied = 0;
        foreach (var change in changes.OrderBy(c => c.Type is ChangeTypes.AddSkill or ChangeTypes.SuggestSkill ? 1 : 0))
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
                    {
                        // Before a closing "Environment: …" line, not after it.
                        var at = entry.Bullets.Count;
                        while (at > 0 && IsTechLine(entry.Bullets[at - 1].Text)) at--;
                        entry.Bullets.Insert(at, new ResumeBullet { Id = ContentFactory.NewId("bul"), Text = change.After });
                    }
                    applied++;
                    break;
                case ChangeTypes.RemoveBullet:
                    var gone = entry.Bullets.FirstOrDefault(b => b.Id == change.BulletId);
                    if (gone is null || gone.Text != change.Before) continue;
                    entry.Bullets.Remove(gone);
                    applied++;
                    break;
                case ChangeTypes.AddSkill or ChangeTypes.SuggestSkill:
                    if (section.Type != SectionTypes.Skills || entry.Bullets.Count >= ContentLimits.MaxBulletsPerEntry) continue;
                    if (!entry.Bullets.Any(b => Same(b.Text, change.After)))
                        entry.Bullets.Add(new ResumeBullet { Id = ContentFactory.NewId("bul"), Text = change.After });
                    applied++;
                    break;
            }
        }
        return (copy, applied);
    }

    /// <summary>
    /// True when an applied new point, skill or rewrite has clearly been taken out of the resume since: its text is nowhere in
    /// its position (a new point or skill), or the bullet it reworded is gone (a rewrite). A reworded bullet that was edited is not "taken out"; an added point that was edited cannot be told from one removed, and is recorded as not used (its text is never touched).
    /// </summary>
    public static bool WasTakenOut(ResumeContent resume, TailoringChange change)
    {
        if (Locate(resume, change.EntryId) is not var (_, entry)) return false;
        return change.Type switch
        {
            ChangeTypes.RewriteBullet => entry.Bullets.All(b => b.Id != change.BulletId),
            ChangeTypes.AddBullet or ChangeTypes.AddSkill or ChangeTypes.SuggestSkill =>
                entry.Bullets.All(b => !Same(b.Text, change.After)),
            _ => false,
        };
    }

    public const string TakenOutByYou = "taken_out_by_you";
    public const string EditedByYou = "edited_by_you";
    public const string NotFound = "not_found";

    /// <summary>
    /// Takes one applied change back on the CURRENT resume, from the stored before and after, never from the base resume.
    /// A text that is no longer exactly what was applied (a hand edit) is left alone and reported, never overwritten.
    /// </summary>
    public static (AdjustResult Result, string? Reason) Reverse(ResumeContent resume, TailoringChange change)
    {
        if (Locate(resume, change.EntryId) is not var (section, entry)) return (AdjustResult.Kept, NotFound);
        switch (change.Type)
        {
            case ChangeTypes.RewriteBullet:
            {
                var bullet = entry.Bullets.FirstOrDefault(b => b.Id == change.BulletId);
                if (bullet is null) return (AdjustResult.Kept, NotFound);
                if (bullet.Text == change.Before) return (AdjustResult.NoChange, null);
                if (bullet.Text != change.After) return (AdjustResult.Kept, EditedByYou);
                bullet.Text = change.Before;
                return (AdjustResult.Changed, null);
            }
            case ChangeTypes.RewriteSummary:
            {
                var text = entry.Field(SectionTypes.Fields.Text);
                if (text == change.Before) return (AdjustResult.NoChange, null);
                if (text != change.After) return (AdjustResult.Kept, EditedByYou);
                entry.Fields[SectionTypes.Fields.Text] = change.Before;
                return (AdjustResult.Changed, null);
            }
            case ChangeTypes.ReorderSkills:
                return Rearrange(entry, change, forward: false);
            case ChangeTypes.AddBullet or ChangeTypes.AddSkill or ChangeTypes.SuggestSkill:
            {
                var added = entry.Bullets.FirstOrDefault(b => b.Text == change.After);
                if (added is null) return entry.Bullets.Any(b => Same(b.Text, change.After)) ? (AdjustResult.Kept, EditedByYou) : (AdjustResult.NoChange, null);
                entry.Bullets.Remove(added);
                return (AdjustResult.Changed, null);
            }
            case ChangeTypes.RemoveBullet:
            {
                // Put the point back where it stood (or, on an older proposal, at the end), never after a closing "Environment:" line.
                if (entry.Bullets.Any(b => Same(b.Text, change.Before))) return (AdjustResult.NoChange, null);
                if (entry.Bullets.Count >= ContentLimits.MaxBulletsPerEntry) return (AdjustResult.Kept, EditedByYou);
                var at = entry.Bullets.Count;
                while (at > 0 && IsTechLine(entry.Bullets[at - 1].Text)) at--;
                if (change.BeforeIndex is { } index) at = Math.Clamp(index, 0, at);
                entry.Bullets.Insert(at, new ResumeBullet { Id = change.BulletId ?? ContentFactory.NewId("bul"), Text = change.Before });
                return (AdjustResult.Changed, null);
            }
        }
        return (AdjustResult.Kept, EditedByYou);
    }

    /// <summary>Puts one change that was not used on the CURRENT resume, with the same care: only where the text is still what it was.</summary>
    public static (AdjustResult Result, string? Reason) Forward(ResumeContent resume, TailoringChange change)
    {
        if (Locate(resume, change.EntryId) is not var (_, entry)) return (AdjustResult.Kept, NotFound);
        switch (change.Type)
        {
            case ChangeTypes.RewriteBullet:
            {
                var bullet = entry.Bullets.FirstOrDefault(b => b.Id == change.BulletId);
                if (bullet is null) return (AdjustResult.Kept, NotFound);
                if (bullet.Text == change.After) return (AdjustResult.NoChange, null);
                if (bullet.Text != change.Before) return (AdjustResult.Kept, EditedByYou);
                bullet.Text = change.After;
                return (AdjustResult.Changed, null);
            }
            case ChangeTypes.RewriteSummary:
            {
                var text = entry.Field(SectionTypes.Fields.Text);
                if (text == change.After) return (AdjustResult.NoChange, null);
                if (text != change.Before) return (AdjustResult.Kept, EditedByYou);
                entry.Fields[SectionTypes.Fields.Text] = change.After;
                return (AdjustResult.Changed, null);
            }
            case ChangeTypes.ReorderSkills:
                return Rearrange(entry, change, forward: true);
            case ChangeTypes.RemoveBullet:
            {
                var bullet = entry.Bullets.FirstOrDefault(b => b.Id == change.BulletId);
                if (bullet is null) return (AdjustResult.NoChange, null); // already gone
                if (bullet.Text != change.Before) return (AdjustResult.Kept, EditedByYou);
                entry.Bullets.Remove(bullet);
                return (AdjustResult.Changed, null);
            }
            default:
            {
                if (entry.Bullets.Any(b => Same(b.Text, change.After))) return (AdjustResult.NoChange, null);
                var (content, applied) = Apply(resume, [change]);
                if (applied == 0) return (AdjustResult.Kept, EditedByYou);
                // Apply works on a copy: take the entry's bullets from it.
                entry.Bullets = Locate(content, change.EntryId)!.Value.Entry.Bullets;
                return (AdjustResult.Changed, null);
            }
        }
    }

    /// <summary>
    /// Moves a skills group between its two orders. Only the items the change moved are rearranged, in the places they hold now,
    /// so skills added since stay where they are. Kept when those items are not in the order the change left them in.
    /// </summary>
    private static (AdjustResult, string?) Rearrange(ResumeEntry entry, TailoringChange change, bool forward)
    {
        var moved = change.Order;
        if (moved is null) return (AdjustResult.Kept, EditedByYou);
        var before = change.BeforeOrder?.ToList() ?? FromText(entry, change.Before);
        if (before is null || before.Count != moved.Count) return (AdjustResult.Kept, EditedByYou);
        var (from, to) = forward ? (before, moved.ToList()) : (moved.ToList(), before);
        var set = new HashSet<string>(moved);
        var slots = entry.Bullets.Select((b, i) => (b, i)).Where(x => set.Contains(x.b.Id)).ToList();
        if (slots.Count != moved.Count) return (AdjustResult.Kept, EditedByYou);
        var now = slots.Select(x => x.b.Id).ToList();
        if (now.SequenceEqual(to)) return (AdjustResult.NoChange, null);
        if (!now.SequenceEqual(from)) return (AdjustResult.Kept, EditedByYou);
        var byId = slots.ToDictionary(x => x.b.Id, x => x.b);
        for (var n = 0; n < slots.Count; n++) entry.Bullets[slots[n].i] = byId[to[n]];
        return (AdjustResult.Changed, null);
    }

    /// <summary>The ids of a skills group's items in the order of a "a, b, c" text, when every item is there exactly once.</summary>
    private static List<string>? FromText(ResumeEntry entry, string joined)
    {
        var remaining = entry.Bullets.ToList();
        var ids = new List<string>();
        foreach (var item in joined.Split(", "))
        {
            var match = remaining.FirstOrDefault(b => b.Text == item);
            if (match is null) return null;
            remaining.Remove(match);
            ids.Add(match.Id);
        }
        return ids;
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
