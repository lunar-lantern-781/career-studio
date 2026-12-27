using System.Globalization;
using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace CareerStudio.Modules.Jobs.ExternalServices;

/// <summary>
/// Hacker News "Ask HN: Who is hiring?" (ADR 0055). A thread's top-level comments are free text, usually
/// <c>Company | Role | Location | REMOTE | Full-time | $salary | link</c> on the first line and a description after it.
/// The rule here is to never invent: a field the post does not clearly state is left empty.
/// </summary>
public sealed partial class JobBoardReader
{
    public const string HackerNewsFallbackTitle = "Engineering roles (see post)";

    public static string HackerNewsItemUrl(string id) => $"https://news.ycombinator.com/item?id={id}";

    [GeneratedRegex(@"<a\s[^>]*?href\s*=\s*""(?<href>[^""]*)""[^>]*>(?<label>.*?)</a>", RegexOptions.IgnoreCase | RegexOptions.Singleline)]
    private static partial Regex HnAnchor();
    [GeneratedRegex(@"<\s*p\s*>", RegexOptions.IgnoreCase)]
    private static partial Regex HnParagraph();
    [GeneratedRegex(@"<\s*br\s*/?\s*>", RegexOptions.IgnoreCase)]
    private static partial Regex HnBreak();
    [GeneratedRegex(@"<[^>]*>")]
    private static partial Regex HnTag();
    [GeneratedRegex(@"\n{3,}")]
    private static partial Regex HnBlankLines();
    [GeneratedRegex(@"https?://[^\s<>""')\]]+", RegexOptions.IgnoreCase)]
    private static partial Regex HnBareUrl();
    [GeneratedRegex(@"(?<!\bno\s)(?<!\bnot\s)(?<!non-)\bremote\b", RegexOptions.IgnoreCase)]
    private static partial Regex HnRemote();
    [GeneratedRegex(@"\bon[- ]?site\b", RegexOptions.IgnoreCase)]
    private static partial Regex HnOnsite();
    [GeneratedRegex(@"\bhybrid\b", RegexOptions.IgnoreCase)]
    private static partial Regex HnHybrid();
    [GeneratedRegex(@"\b(engineers?|engineering|developers?|swe|sre|devops|architects?|programmers?|scientists?|designers?|researchers?|analysts?|sdet|full[- ]?stack|back[- ]?end|front[- ]?end|cto)\b", RegexOptions.IgnoreCase)]
    private static partial Regex HnRole();
    [GeneratedRegex(@"^\s*(remote|on[- ]?site|hybrid)\s*$", RegexOptions.IgnoreCase)]
    private static partial Regex HnWorkplaceOnly();
    [GeneratedRegex(@"\b(visa|sponsor\w*|h-?1b|opt|green card)\b|://|\bwww\.|@", RegexOptions.IgnoreCase)]
    private static partial Regex HnNotAPlace();
    [GeneratedRegex(@"^[A-Z][A-Za-z.' -]+,\s*[A-Z][A-Za-z.' -]+$")]
    private static partial Regex HnCityComma();
    [GeneratedRegex(@"\b(full[- ]?time)\b", RegexOptions.IgnoreCase)]
    private static partial Regex HnFullTime();
    [GeneratedRegex(@"\b(part[- ]?time)\b", RegexOptions.IgnoreCase)]
    private static partial Regex HnPartTime();
    [GeneratedRegex(@"\b(contract|contractor|contracting)\b", RegexOptions.IgnoreCase)]
    private static partial Regex HnContract();
    [GeneratedRegex(@"\b(intern|interns|internship|internships)\b", RegexOptions.IgnoreCase)]
    private static partial Regex HnIntern();
    [GeneratedRegex(@"[$£€]\s?\d")]
    private static partial Regex HnMoney();
    [GeneratedRegex(@"\$\s?(?<a>\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(?<ak>[kK])?\s*(?:-|–|—|to)\s*\$?\s?(?<b>\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(?<bk>[kK])?")]
    private static partial Regex HnRange();
    [GeneratedRegex(@"/\s?(hr|hour|h|day|week|wk|month|mo)\b|\bper\s+(hour|hr|day|week|month)\b|\bhourly\b|\b(CAD|AUD|NZD|SGD|CHF|GBP|EUR)\b|\b(C|A|CA|AU|NZ)\$", RegexOptions.IgnoreCase)]
    private static partial Regex HnNotYearlyUsd();

    /// <summary>The top-level comments of one thread (the answer of <c>/api/v1/items/{id}</c>), as jobs.</summary>
    public static IEnumerable<BoardJob> HackerNews(JsonElement root)
    {
        if (root.ValueKind != JsonValueKind.Object || !root.TryGetProperty("children", out var children) || children.ValueKind != JsonValueKind.Array)
            throw new JobBoardException("The thread's answer was not a list of comments.");
        foreach (var item in children.EnumerateArray())
            if (HackerNewsComment(item) is { } job) yield return job;
    }

    private static BoardJob? HackerNewsComment(JsonElement item)
    {
        if (item.ValueKind != JsonValueKind.Object) return null;
        if (item.TryGetProperty("type", out var type) && type.ValueKind == JsonValueKind.String && type.GetString() != "comment") return null;
        if (Flag(item, "deleted") || Flag(item, "dead")) return null;
        var id = item.TryGetProperty("id", out var n) && n.ValueKind == JsonValueKind.Number && n.TryGetInt64(out var number) && number > 0 ? number.ToString(CultureInfo.InvariantCulture) : null;
        var html = Text(item, "text");
        if (id is null || string.IsNullOrWhiteSpace(html)) return null;

        var (text, links) = HackerNewsPlain(html);
        if (text.Length == 0) return null;
        var first = text.Split('\n').Select(l => l.Trim()).FirstOrDefault(l => l.Length > 0) ?? "";
        var parts = first.Split('|', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        // A post without the usual "Company | ..." line does not say whose job it is, so it is not shown as one.
        if (parts.Length < 2 || parts[0].Length > 80) return null;
        var company = Null(Line(parts[0], 120));
        if (company is null) return null;
        var rest = parts.Skip(1).ToList();

        var title = rest.FirstOrDefault(p => p.Length <= 120 && !p.Contains('$') && !p.Contains("://") && HnRole().IsMatch(p)) ?? HackerNewsFallbackTitle;
        var salary = rest.FirstOrDefault(p => p.Length <= 200 && HnMoney().IsMatch(p));
        var place = rest.FirstOrDefault(p => p.Length <= 80 && !ReferenceEquals(p, salary) && !p.Equals(title, StringComparison.Ordinal) && IsHackerNewsPlace(p));

        var remote = HnRemote().IsMatch(first);
        var kinds = new List<string>();
        if (remote) kinds.Add("remote");
        if (HnHybrid().IsMatch(first)) kinds.Add("hybrid");
        if (HnOnsite().IsMatch(first)) kinds.Add("onsite");

        var types = new List<string>();
        if (HnFullTime().IsMatch(first)) types.Add("full-time");
        if (HnPartTime().IsMatch(first)) types.Add("part-time");
        if (HnContract().IsMatch(first)) types.Add("contract");
        if (HnIntern().IsMatch(first)) types.Add("intern");

        var page = HackerNewsItemUrl(id);
        var apply = links.Select(WebAddress).FirstOrDefault(a => a is not null)
            ?? HnBareUrl().Matches(text).Select(m => WebAddress(m.Value.TrimEnd('.', ',', ';', ':', '!', '?'))).FirstOrDefault(a => a is not null)
            ?? page;

        if (Make(id, null, title, place, null, remote, null, types.Count == 1 ? types[0] : null, salary, text, apply, page, Date(Text(item, "created_at"))) is not { } job) return null;
        job = job with { Company = company, WorkplaceType = kinds.Count == 1 ? kinds[0] : null };
        if (salary is not null && HackerNewsPay(salary) is { } pay)
            job = job with { SalaryMin = pay.Min, SalaryMax = pay.Max, SalaryCurrency = "USD", SalaryPeriod = "year" };
        return job;
    }

    private static bool Flag(JsonElement item, string name) => item.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.True;

    private static bool IsHackerNewsPlace(string part) =>
        !HnNotAPlace().IsMatch(part) && !HnMoney().IsMatch(part) && !HnWorkplaceOnly().IsMatch(part) && !HnFullTime().IsMatch(part) && !HnPartTime().IsMatch(part)
        && !HnRole().IsMatch(part)
        && (CountryOfPlace(part) is not null || HnRemote().IsMatch(part) || HnHybrid().IsMatch(part) || HnOnsite().IsMatch(part) || HnCityComma().IsMatch(part));

    /// <summary>"$150k-$200k", "$150,000 - $200,000", "$150-200k": a yearly range in US dollars, only when it is plainly that.</summary>
    private static (decimal Min, decimal Max)? HackerNewsPay(string salary)
    {
        if (HnNotYearlyUsd().IsMatch(salary)) return null;
        var m = HnRange().Match(salary);
        if (!m.Success) return null;
        if (!decimal.TryParse(m.Groups["a"].Value.Replace(",", ""), NumberStyles.Number, CultureInfo.InvariantCulture, out var a)
            || !decimal.TryParse(m.Groups["b"].Value.Replace(",", ""), NumberStyles.Number, CultureInfo.InvariantCulture, out var b)) return null;
        var ak = m.Groups["ak"].Success;
        var bk = m.Groups["bk"].Success;
        if (ak || (bk && a < 1000)) a *= 1000;
        if (bk || (ak && b < 1000)) b *= 1000;
        return a >= 10_000 && b <= 2_000_000 && a <= b ? (a, b) : null;
    }

    /// <summary>A comment's markup as plain text: paragraphs kept, links written as their text and address, entities decoded.</summary>
    internal static (string Text, IReadOnlyList<string> Links) HackerNewsPlain(string html)
    {
        var links = new List<string>();
        var withLinks = HnAnchor().Replace(html, m =>
        {
            var url = WebUtility.HtmlDecode(m.Groups["href"].Value).Trim();
            var label = WebUtility.HtmlDecode(HnTag().Replace(m.Groups["label"].Value, "")).Trim();
            if (url.Length > 0) links.Add(url);
            var shown = url.Length == 0 ? label
                : label.Length == 0 || label == url || url.StartsWith(label.TrimEnd('.', '…'), StringComparison.OrdinalIgnoreCase) ? url
                : $"{label} ({url})";
            return WebUtility.HtmlEncode(shown); // re-encoded: the whole text is decoded once, after the markup is gone
        });
        var plain = HnBreak().Replace(HnParagraph().Replace(withLinks, "\n\n"), "\n");
        plain = WebUtility.HtmlDecode(HnTag().Replace(plain, ""));
        var lines = plain.Replace("\r", "").Split('\n').Select(l => l.TrimEnd());
        return (HnBlankLines().Replace(string.Join('\n', lines), "\n\n").Trim(), links);
    }
}
