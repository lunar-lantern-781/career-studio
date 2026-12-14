using System.Security.Cryptography;
using System.Text;

namespace CareerStudio.Modules.Jobs.BusinessObjects;

/// <summary>
/// The same job wherever it is listed (ADR 0050): the employer, the title and the town, each written plainly,
/// so that "Contoso, Inc." and "contoso" are one employer and "Sr. Engineer (Remote)" is one title. Two listings
/// with the same key are counted once and shown once. A rule, not a guess: listings that differ in any of the
/// three are kept apart even when they are probably one job.
/// </summary>
public static class JobKeys
{
    private static readonly HashSet<string> CompanyNoise = new(StringComparer.Ordinal)
    {
        "inc", "incorporated", "llc", "ltd", "limited", "corp", "corporation", "co", "company", "plc", "gmbh", "ag", "sa", "the", "careers", "jobs", "group", "holdings",
    };

    private static readonly Dictionary<string, string> TitleWords = new(StringComparer.Ordinal)
    {
        ["sr"] = "senior", ["jr"] = "junior", ["mgr"] = "manager", ["eng"] = "engineer", ["dev"] = "developer", ["assoc"] = "associate",
    };

    /// <summary>Lower case, letters and digits only, words kept apart by single spaces.</summary>
    public static string Plain(string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) return "";
        var builder = new StringBuilder(text.Length);
        foreach (var c in text.Normalize(NormalizationForm.FormKD))
        {
            if (char.IsLetterOrDigit(c)) builder.Append(char.ToLowerInvariant(c));
            else if (c is '#' or '+') builder.Append(c); // C#, C++
            else if (char.GetUnicodeCategory(c) != System.Globalization.UnicodeCategory.NonSpacingMark) builder.Append(' ');
        }
        return string.Join(' ', builder.ToString().Split(' ', StringSplitOptions.RemoveEmptyEntries));
    }

    public static string Company(string? company) =>
        string.Join(' ', Plain(company).Split(' ').Where(w => w.Length > 0 && !CompanyNoise.Contains(w)));

    public static string Title(string? title)
    {
        // What is in brackets is usually where or how ("(Remote)", "(m/w/d)"), not what the job is.
        var cut = title ?? "";
        var open = cut.IndexOf('(');
        if (open > 0) cut = cut[..open];
        return string.Join(' ', Plain(cut).Split(' ').Where(w => w.Length > 0).Select(w => TitleWords.GetValueOrDefault(w, w)));
    }

    /// <summary>The town a job is in (the first part of its place), or "remote" for one done from anywhere.</summary>
    public static string Place(string? location, bool remote)
    {
        if (remote && (string.IsNullOrWhiteSpace(location) || location.Contains("remote", StringComparison.OrdinalIgnoreCase))) return "remote";
        var first = (location ?? "").Split([',', ';', '|', '/', '-', '(', '•'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).FirstOrDefault();
        return Plain(first);
    }

    /// <summary>The key: 32 hexadecimal characters.</summary>
    public static string Canonical(string? company, string? title, string? location, bool remote) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes($"{Company(company)}|{Title(title)}|{Place(location, remote)}")))[..32];

    /// <summary>Employer and title only: for a listing from elsewhere that names no town the same way.</summary>
    public static string Loose(string? company, string? title) => $"{Company(company)}|{Title(title)}";
}
