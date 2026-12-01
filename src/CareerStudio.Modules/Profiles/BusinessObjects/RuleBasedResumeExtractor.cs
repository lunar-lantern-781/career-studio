using System.Globalization;
using System.Text.RegularExpressions;
using CareerStudio.Modules.Profiles.DataObjects;

namespace CareerStudio.Modules.Profiles.BusinessObjects;

/// <summary>
/// Reads a resume without AI. It recognises skills from the vocabulary the application already has
/// (the related-skills map and the role catalogue), a name near the top, a known job title, and a
/// "Client:" line. It is deliberately conservative: when unsure it returns nothing for a field, and the
/// person fills it in on the review step.
/// </summary>
/// <summary>A known skill found in some text, and the line that mentions it.</summary>
public sealed record SkillMention(string Name, string Line);

public sealed partial class RuleBasedResumeExtractor
{
    private readonly RoleCatalog _roles;
    private readonly (string Phrase, string Display, Caution Caution)[] _vocabulary;

    /// <summary>How much context a name needs before it is believed to be a skill.</summary>
    private enum Caution
    {
        None,
        /// <summary>Must be written with a capital, as a product name would be ("Photoshop", not "office").</summary>
        Capitalised,
        /// <summary>Must be capitalised and sit in a line that is a list ("Languages: Go, Rust, Swift").</summary>
        CapitalisedInList,
    }


    // Product names that are also everyday words or single letters: only trusted inside a list of skills.
    private static readonly HashSet<string> AmbiguousNames = new(StringComparer.OrdinalIgnoreCase)
    {
        "c", "r", "d", "go", "express", "spring", "swift", "chef", "puppet", "less", "make", "ant", "word", "access",
        "basic", "sketch", "flow", "teams", "node", "dart", "hive", "pig", "expo", "apex", "act", "focus", "notes", "pages",
        "numbers", "keynote", "outlook", "project", "publisher", "statistics", "networking", "caching", "budgeting", "prototyping",
        "ef", "ml", "ts", "js",
    };

    // Names that are ordinary words in lower case but clearly the technology when capitalised ("React", not "react to").
    private static readonly HashSet<string> ProperNames = new(StringComparer.OrdinalIgnoreCase)
    {
        "react", "angular", "vue", "git", "linux", "rust", "ruby", "julia", "spark", "maven", "helm", "rails", "kafka", "jenkins",
    };

    private static readonly string[] VendorPrefixes =
        ["microsoft ", "oracle ", "google ", "apache ", "adobe ", "ibm ", "atlassian ", "amazon ", "red hat ", "sap ", "autodesk ", "intuit "];

    private static readonly HashSet<string> NameParticles = new(StringComparer.Ordinal)
        { "de", "da", "del", "della", "di", "van", "von", "der", "den", "la", "le", "bin", "ibn", "al", "el", "dos", "das" };

    private static readonly string[] NotNames =
        ["resume", "résumé", "curriculum", "vitae", "profile", "summary", "objective", "experience", "education", "skills",
         "contact", "email", "phone", "address", "linkedin", "github", "page", "confidential", "references"];

    public RuleBasedResumeExtractor(RoleCatalog roles, RelatedSkills related)
    {
        _roles = roles;

        var vocabulary = new Dictionary<string, (string Display, Caution Caution)>(StringComparer.Ordinal);
        void Add(string phrase, string display, Caution caution = Caution.None)
        {
            var key = phrase.Trim().ToLowerInvariant();
            if (key.Length == 0) return;
            // "C" or "Go" could be anything; "C#" and "C++" could not.
            if (AmbiguousNames.Contains(key) || (key.Length <= 2 && key.All(char.IsLetter))) caution = Caution.CapitalisedInList;
            else if (ProperNames.Contains(key)) caution = Caution.Capitalised;
            vocabulary.TryAdd(key, (display, caution));
        }

        // The hand-written map first, so its spellings win ("SQL Server", not "Microsoft SQL Server").
        foreach (var name in related.AllNames) Add(name, related.Display(name));
        foreach (var name in roles.TechnologyNames)
        {
            var display = related.Display(name);
            Add(name, display);
            // People write "Photoshop", the catalogue says "Adobe Photoshop" or "… software".
            var lower = name.ToLowerInvariant();
            var bare = lower.EndsWith(" software", StringComparison.Ordinal) ? lower[..^" software".Length] : lower;
            var prefix = VendorPrefixes.FirstOrDefault(p => bare.StartsWith(p, StringComparison.Ordinal));
            if (prefix is not null) bare = bare[prefix.Length..];
            // A single leftover word ("Office", "Photoshop") could be ordinary English, so it must at least be capitalised.
            if (bare != lower && bare.Length >= 4 && !AmbiguousNames.Contains(bare))
                Add(bare, display, bare.Contains(' ') ? Caution.None : Caution.Capitalised);
        }

        _vocabulary = vocabulary
            .Select(v => (v.Key, v.Value.Display, v.Value.Caution))
            .OrderByDescending(v => v.Key.Length)
            .ToArray();
    }

    public ResumeExtraction Extract(string text)
    {
        var lines = text.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        return new ResumeExtraction(FindName(lines), FindTitle(lines), FindClient(lines), FindSkills(lines));
    }

    // ---- Name: a short line of name-like words near the top ----
    private string? FindName(string[] lines)
    {
        foreach (var line in lines.Take(10))
        {
            var labelled = NameLabel().Match(line);
            var candidate = labelled.Success ? labelled.Groups[1].Value : FirstSegment(line);
            if (LooksLikeName(candidate)) return ProperCase(candidate);
            if (labelled.Success) return null;
        }
        return null;
    }

    private bool LooksLikeName(string candidate)
    {
        if (candidate.Length is < 3 or > 60) return false;
        var words = candidate.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        if (words.Length is < 2 or > 4) return false;
        if (!words.All(w => NameWord().IsMatch(w))) return false;
        // Names are capitalised; a sentence fragment ("Experienced in many things") is not. Particles may be lower case.
        if (!words.All(w => char.IsUpper(w[0]) || NameParticles.Contains(w))) return false;
        if (words.Any(w => NotNames.Contains(w.ToLowerInvariant().TrimEnd('.')))) return false;
        return !_roles.IsKnownTitle(candidate);
    }

    // ---- Current position: the first job title the catalogue recognises (headline or most recent job) ----
    private string? FindTitle(string[] lines)
    {
        foreach (var line in lines.Take(80))
        {
            var labelled = TitleLabel().Match(line);
            if (labelled.Success)
            {
                var value = FirstSegment(labelled.Groups[1].Value);
                if (value.Length is > 2 and <= 100) return ProperCase(value);
            }
            foreach (var segment in Segments(line))
                if (segment.Length <= 80 && _roles.IsKnownTitle(segment)) return ProperCase(segment);
        }
        return null;
    }

    // ---- Current client: the first "Client: …" line (resumes list the most recent engagement first) ----
    private static string? FindClient(string[] lines)
    {
        foreach (var line in lines)
        {
            var match = ClientLabel().Match(line);
            if (!match.Success) continue;
            var value = FirstSegment(match.Groups[1].Value);
            if (value.Length is > 1 and <= 120) return value;
        }
        return null;
    }

    // ---- Skills: known names found as whole phrases, in order of first appearance ----
    private List<ImportedSkillDto> FindSkills(string[] lines) =>
        FindMentions(string.Join('\n', lines)).Take(ResumeExtractionRules.MaxSkills)
            .Select(m => new ImportedSkillDto(m.Name, SkillKinds.Technology)).ToList();

    /// <summary>
    /// Every known skill named in the text, once each, in order of first appearance, with the line it was found on.
    /// Also used to read job descriptions.
    /// </summary>
    public IReadOnlyList<SkillMention> FindMentions(string text)
    {
        var found = new List<(int Position, string Display)>();
        var taken = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var lower = text.ToLowerInvariant();
        var covered = new bool[lower.Length]; // so "SQL Server" does not also count as "SQL"

        foreach (var (phrase, display, caution) in _vocabulary)
        {
            for (var i = lower.IndexOf(phrase, StringComparison.Ordinal); i >= 0; i = lower.IndexOf(phrase, i + 1, StringComparison.Ordinal))
            {
                var end = i + phrase.Length;
                if (!IsBoundary(lower, i - 1, before: true) || !IsBoundary(lower, end, before: false)) continue;
                if (covered[i]) continue;
                if (caution != Caution.None && !char.IsUpper(text[i])) continue;
                if (caution == Caution.CapitalisedInList && !InSkillList(text, i, end)) continue;
                for (var k = i; k < end; k++) covered[k] = true;
                if (taken.Add(display)) found.Add((i, display));
                break;
            }
        }

        return found.OrderBy(f => f.Position).Select(f => new SkillMention(f.Display, LineAt(text, f.Position))).ToList();
    }

    private static string LineAt(string text, int position)
    {
        var start = text.LastIndexOf('\n', position) + 1;
        var end = text.IndexOf('\n', position);
        return text[start..(end < 0 ? text.Length : end)].Trim();
    }

    private static bool IsBoundary(string text, int index, bool before)
    {
        if (index < 0 || index >= text.Length) return true;
        var c = text[index];
        if (char.IsLetterOrDigit(c)) return false;
        // "C" must not match inside "C#" or "C++", nor ".NET" inside "ASP.NET" (handled by the letter before it).
        return before || c is not ('#' or '+');
    }

    /// <summary>True when the line holding this match is a list of things (several separators).</summary>
    private static bool InSkillList(string text, int start, int end)
    {
        var lineStart = text.LastIndexOf('\n', start) + 1;
        var lineEnd = text.IndexOf('\n', end);
        var line = text[lineStart..(lineEnd < 0 ? text.Length : lineEnd)];
        return line.Count(c => c is ',' or '|' or ';' or '•' or '/' or '·') >= 2;
    }

    private static IEnumerable<string> Segments(string line) =>
        SegmentBreak().Split(line).Select(s => s.Trim(' ', '.', ':', '(', ')')).Where(s => s.Length > 0);

    private static string FirstSegment(string line) => Segments(line).FirstOrDefault() ?? "";

    private static string ProperCase(string value) =>
        value.Any(char.IsLower) ? value : CultureInfo.InvariantCulture.TextInfo.ToTitleCase(value.ToLowerInvariant());

    [GeneratedRegex(@"^(?:full\s+)?name\s*[:\-–]\s*(.+)$", RegexOptions.IgnoreCase)]
    private static partial Regex NameLabel();

    [GeneratedRegex(@"^(?:current\s+)?(?:job\s+)?(?:title|position|designation|role)\s*[:–]\s*(.+)$", RegexOptions.IgnoreCase)]
    private static partial Regex TitleLabel();

    [GeneratedRegex(@"^(?:current\s+)?client\s*(?:name\s*)?[:–]\s*(.+)$", RegexOptions.IgnoreCase)]
    private static partial Regex ClientLabel();

    [GeneratedRegex(@"^[\p{L}][\p{L}'’.\-]*$")]
    private static partial Regex NameWord();

    // Things that separate a title from what follows it on the same line.
    [GeneratedRegex(@"\s*[|•·,;\t]\s*|\s+[–—-]\s+|\s+at\s+|\s+@\s+|\s{3,}|\s*\(", RegexOptions.IgnoreCase)]
    private static partial Regex SegmentBreak();
}
