using System.Text.RegularExpressions;
using CareerStudio.Modules.Jobs.DataObjects;
using CareerStudio.Modules.Profiles.BusinessObjects;
using CareerStudio.Modules.Resumes.BusinessObjects;

namespace CareerStudio.Modules.Jobs.BusinessObjects;

public static class KeywordStatus
{
    public const string Covered = "covered";
    public const string Added = "added";
    public const string Missing = "missing";
}

/// <summary>
/// How many of a job's keywords a resume contains: the check an applicant tracking system makes, done here in
/// the application (never by the model). A term counts as covered when the resume contains it as written, or
/// names the same skill under a known alias ("JS" for "JavaScript"). Two looser forms also count, because a
/// keyword scan would find them: a term with a list of versions ("Angular 4.0/7.0") when the resume names
/// the thing itself, and a phrase that is not a known skill ("Agile development") when the resume contains
/// each of its words. It measures wording only; it is not a
/// prediction of how any particular employer's system will rank the resume.
/// </summary>
public static partial class KeywordMatch
{
    public const int MaxTerms = 40;

    /// <summary>
    /// The terms to look for: the person's own keywords first, then what the analysis found the job asks for,
    /// keeping only requirements whose words really are in the description (an analyser may phrase a requirement
    /// in its own words, such as "Performance optimisation", which no keyword scan would look for). Without an
    /// analysis, the skills the description names. Each skill once, whatever alias is used.
    /// </summary>
    public static IReadOnlyList<string> Terms(
        IReadOnlyList<string> keywords, IReadOnlyList<RequirementDto>? requirements, string description,
        RuleBasedResumeExtractor reader, RelatedSkills related)
    {
        var named = reader.FindMentions(description).Select(m => m.Name).ToList();
        var namedSkills = named.Select(related.Canonical).ToHashSet(StringComparer.Ordinal);
        var squashed = Squash(description);
        var fromJob = requirements is { Count: > 0 }
            ? requirements.Select(r => r.Skill).Where(s => namedSkills.Contains(related.Canonical(s)) || ContainsPhrase(squashed, Squash(s)))
            : named;
        var seen = new HashSet<string>(StringComparer.Ordinal);
        return keywords.Concat(fromJob)
            .Select(ProfileRules.CleanLine).Where(t => t is { Length: > 0 }).Select(t => t!)
            .Where(t => seen.Add(related.Canonical(t)))
            .Take(MaxTerms).ToList();
    }

    public static KeywordMatchDto Measure(
        IReadOnlyList<string> terms, ResumeContent before, ResumeContent after, IReadOnlyList<string> profileSkills,
        RuleBasedResumeExtractor reader, RelatedSkills related)
    {
        var was = new Text(before, reader, related);
        var now = new Text(after, reader, related);
        var profile = profileSkills.Select(related.Canonical).ToHashSet(StringComparer.Ordinal);

        var result = terms.Select(term =>
        {
            var status = was.Covers(term, related) ? KeywordStatus.Covered : now.Covers(term, related) ? KeywordStatus.Added : KeywordStatus.Missing;
            return new KeywordTermDto(term, status, profile.Contains(related.Canonical(term)));
        }).ToList();

        int Percent(Func<KeywordTermDto, bool> counts) =>
            result.Count == 0 ? 0 : (int)Math.Round(100.0 * result.Count(counts) / result.Count, MidpointRounding.AwayFromZero);
        return new KeywordMatchDto(
            Percent(t => t.Status == KeywordStatus.Covered),
            Percent(t => t.Status != KeywordStatus.Missing),
            result);
    }

    /// <summary>How many of the terms one piece of text (a bullet point) covers: how much it has to do with the job.</summary>
    public static int Relevance(string text, IReadOnlyList<string> terms, RuleBasedResumeExtractor reader, RelatedSkills related)
    {
        var one = new ResumeContent
        {
            Sections = [new ResumeSection { Id = "s", Type = SectionTypes.Summary, Visible = true, Entries = [new ResumeEntry { Id = "e", Fields = new() { [SectionTypes.Fields.Text] = text } }] }],
        };
        var covered = new Text(one, reader, related);
        return terms.Count(t => covered.Covers(t, related));
    }

    /// <summary>Whether the resume already covers a term; used to decide which profile skills are worth adding.</summary>
    public static bool Covers(ResumeContent resume, string term, RuleBasedResumeExtractor reader, RelatedSkills related) =>
        new Text(resume, reader, related).Covers(term, related);

    private sealed class Text
    {
        private readonly string _squashed;
        private readonly HashSet<string> _skills;

        private readonly HashSet<string> _words;
        private readonly RuleBasedResumeExtractor _reader;

        public Text(ResumeContent resume, RuleBasedResumeExtractor reader, RelatedSkills related)
        {
            _reader = reader;
            // Only what a reader of the file would see: hidden sections do not count.
            var visible = new ResumeContent { Sections = resume.Sections.Where(s => s.Visible).ToList() };
            var text = TailoringRules.AllText(visible);
            _squashed = Squash(text);
            _skills = reader.FindMentions(text).Select(m => related.Canonical(m.Name)).ToHashSet(StringComparer.Ordinal);
            _words = Words(text).ToHashSet(StringComparer.Ordinal);
        }

        public bool Covers(string term, RelatedSkills related)
        {
            if (Exact(term, related)) return true;
            // "Angular 4.0/7.0", "Rich UI development (6–8 years)": the thing itself, without the versions or the aside.
            var core = Core(term);
            if (core.Length > 0 && core != Squash(term) && Exact(core, related)) return true;
            // A phrase that is not itself a known skill: every word of it is in the resume.
            var words = Words(core).ToList();
            return words.Count >= 2 && _reader.FindMentions(core).Count == 0 && words.All(_words.Contains);
        }

        private bool Exact(string term, RelatedSkills related) =>
            _skills.Contains(related.Canonical(term)) || ContainsPhrase(_squashed, Squash(term));
    }

    /// <summary>A term without a list of versions or an aside: "Angular 4.0/7.0" → "Angular".</summary>
    internal static string Core(string term) => Squash(VersionList().Replace(Aside().Replace(term, " "), " "));

    private static readonly HashSet<string> Small = new(StringComparer.Ordinal) { "of", "and", "or", "the", "in", "for", "to", "a", "an", "with", "on", "at", "by" };

    /// <summary>The words of a text, lower-cased, without small joining words, and with common endings removed so "testing" and "tests" meet.</summary>
    private static IEnumerable<string> Words(string text)
    {
        foreach (Match match in Word().Matches(text.ToLowerInvariant()))
        {
            var word = match.Value.Trim('.', '-');
            if (word.Length == 0 || Small.Contains(word)) continue;
            foreach (var ending in (string[])["ing", "ed", "es", "s"])
                if (word.Length >= ending.Length + 4 && word.EndsWith(ending, StringComparison.Ordinal)) { word = word[..^ending.Length]; break; }
            yield return word;
        }
    }

    [GeneratedRegex(@"[\p{L}\p{N}#+.\-]+")]
    private static partial Regex Word();

    /// <summary>Two or more version numbers joined by a slash or dash: "4.0/7.0", "4/7", "6–8".</summary>
    [GeneratedRegex(@"(?<![\p{L}\p{N}.])\d+(\.\d+)?(\s*[/–-]\s*\d+(\.\d+)?)+\+?(?![\p{L}\p{N}])")]
    private static partial Regex VersionList();

    [GeneratedRegex(@"\([^)]*\)")]
    private static partial Regex Aside();

    /// <summary>True when the phrase appears as whole words (not inside a longer word), ignoring case and spacing.</summary>
    internal static bool ContainsPhrase(string text, string phrase)
    {
        if (phrase.Length == 0) return false;
        for (var at = text.IndexOf(phrase, StringComparison.OrdinalIgnoreCase); at >= 0; at = text.IndexOf(phrase, at + 1, StringComparison.OrdinalIgnoreCase))
        {
            var end = at + phrase.Length;
            var startsClean = at == 0 || !char.IsLetterOrDigit(text[at - 1]) || !char.IsLetterOrDigit(phrase[0]);
            var endsClean = end == text.Length || !char.IsLetterOrDigit(text[end]) || !char.IsLetterOrDigit(phrase[^1]);
            if (startsClean && endsClean) return true;
        }
        return false;
    }

    private static string Squash(string text) => string.Join(' ', text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
}
