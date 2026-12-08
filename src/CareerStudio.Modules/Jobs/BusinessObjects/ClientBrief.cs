using System.Text.RegularExpressions;
using CareerStudio.Modules.Profiles.BusinessObjects;
using CareerStudio.Modules.Resumes.BusinessObjects;

namespace CareerStudio.Modules.Jobs.BusinessObjects;

/// <summary>What was found on the web about a position's client, with where it came from.</summary>
public sealed record ClientBrief(string Summary, IReadOnlyList<ClientSource> Sources);

public sealed record ClientSource(string Title, string Url);

/// <summary>
/// Web research is untrusted text. Before it is stored or shown it is reduced to plain text of bounded
/// length, and sources are kept only if they are ordinary http(s) links.
/// </summary>
public static partial class ClientBriefRules
{
    public const int MaxSummary = 1_500;
    public const int MaxSources = 8;
    public const int MaxUrl = 500;
    public const int MaxTitle = 150;

    public static ClientBrief Clean(string? summary, IEnumerable<(string? Title, string? Url)> sources)
    {
        // Citations arrive inline as markdown links; the sources are listed separately, so drop them from the prose.
        var text = MarkdownLink().Replace(summary ?? "", "");
        text = EmptyBrackets().Replace(text, "");
        text = TextSanitizer.MultiLine(text);
        text = string.Join('\n', text.Split('\n').Select(l => SpaceBeforePunctuation().Replace(string.Join(' ', l.Split(' ', StringSplitOptions.RemoveEmptyEntries)), "$1")).Where(l => l.Length > 0));
        if (text.Length > MaxSummary) text = text[..MaxSummary].TrimEnd() + "…";

        var kept = new List<ClientSource>();
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var (title, url) in sources)
        {
            if (kept.Count >= MaxSources) break;
            if (url is null || url.Length > MaxUrl) continue;
            if (!Uri.TryCreate(url.Trim(), UriKind.Absolute, out var uri) || (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps)) continue;
            if (!seen.Add(uri.GetLeftPart(UriPartial.Path))) continue;
            var label = ProfileRules.CleanLine(title);
            if (label is null) label = uri.Host;
            else if (label.Length > MaxTitle) label = label[..MaxTitle].TrimEnd() + "…";
            kept.Add(new ClientSource(label, uri.AbsoluteUri));
        }
        return new ClientBrief(text, kept);
    }

    [GeneratedRegex(@"\[[^\]]*\]\((?:https?://)[^)\s]*\)")]
    private static partial Regex MarkdownLink();

    [GeneratedRegex(@"\(\s*[,;]?\s*\)")]
    private static partial Regex EmptyBrackets();

    [GeneratedRegex(@"\s+([.,;:])")]
    private static partial Regex SpaceBeforePunctuation();
}
