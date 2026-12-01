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
/// names the same skill under a known alias ("JS" for "JavaScript"). It measures wording only; it is not a
/// prediction of how any particular employer's system will rank the resume.
/// </summary>
public static class KeywordMatch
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

    /// <summary>Whether the resume already covers a term; used to decide which profile skills are worth adding.</summary>
    public static bool Covers(ResumeContent resume, string term, RuleBasedResumeExtractor reader, RelatedSkills related) =>
        new Text(resume, reader, related).Covers(term, related);

    private sealed class Text
    {
        private readonly string _squashed;
        private readonly HashSet<string> _skills;

        public Text(ResumeContent resume, RuleBasedResumeExtractor reader, RelatedSkills related)
        {
            // Only what a reader of the file would see: hidden sections do not count.
            var visible = new ResumeContent { Sections = resume.Sections.Where(s => s.Visible).ToList() };
            var text = TailoringRules.AllText(visible);
            _squashed = Squash(text);
            _skills = reader.FindMentions(text).Select(m => related.Canonical(m.Name)).ToHashSet(StringComparer.Ordinal);
        }

        public bool Covers(string term, RelatedSkills related) =>
            _skills.Contains(related.Canonical(term)) || ContainsPhrase(_squashed, Squash(term));
    }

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
