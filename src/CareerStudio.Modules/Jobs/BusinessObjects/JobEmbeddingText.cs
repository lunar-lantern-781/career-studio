using System.Text.RegularExpressions;
using System.Security.Cryptography;
using System.Text;

namespace CareerStudio.Modules.Jobs.BusinessObjects;

/// <summary>What is sent to be turned into numbers, and how its size and sameness are told (ADR 0056). Pure rules.</summary>
public static class JobEmbeddingText
{
    /// <summary>The job's title, department and description, cut to <paramref name="maxChars"/>, with spaces and line breaks made plain.</summary>
    public static string Of(string title, string? department, string description, int maxChars)
    {
        var text = department is { Length: > 0 } ? $"{title}\n{department}\n{description}" : $"{title}\n{description}";
        var plain = string.Join(' ', text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
        return plain.Length <= maxChars ? plain : plain[..maxChars];
    }

    /// <summary>What a person typed, made plain so the same words written a little differently are the same search.</summary>
    public static string Query(string words)
    {
        var plain = string.Join(' ', words.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)).ToLowerInvariant();
        return plain.Length <= 200 ? plain : plain[..200];
    }

    private static readonly TimeSpan RegexTime = TimeSpan.FromMilliseconds(100);
    private const RegexOptions Opts = RegexOptions.IgnoreCase | RegexOptions.CultureInvariant;

    // An address, written plainly or the ways people hide it: name@site, name @ site, name (at) site (dot) example.
    private static readonly Regex Address = new(@"[\w.+'-]+\s*(?:@|[\(\[\{]\s*at\s*[\)\]\}])\s*[\w-]+(?:\s*(?:\.|[\(\[\{]\s*dot\s*[\)\]\}])\s*[\w-]+)*", Opts, RegexTime);
    // A link: with a scheme in any case, www., or a bare domain with a path (linkedin.com/in/x, t.me/x). Names of technology such as Node.js/React are not links.
    private static readonly Regex Link = new(@"(?:[a-z][a-z0-9+.-]*://|www\.)\S+|\b[\w-]+(?:\.[\w-]+)*\.(?!(?:js|net|ts|py|rb|cs|sh|md)\b)[a-z]{2,}/\S*", Opts, RegexTime);
    private static readonly Regex Handle = new(@"(?<![\w])@[\w.-]+", Opts, RegexTime);
    // Digits with spaces, dots, dashes, slashes or brackets between: judged one by one below.
    private static readonly Regex Digits = new(@"\+?\(?\d[\d\s().\-/]{5,}\d", Opts, RegexTime);
    private static readonly Regex YearRange = new(@"^\(?(?:19|20)\d\d\)?\s*-\s*\(?(?:19|20)\d\d\)?$", Opts, RegexTime);

    /// <summary>
    /// A title that came from an email can hold what the sender wrote: an address, a phone number, a link, an @name. Those
    /// are taken out before the title is sent anywhere, written plainly or hidden ("name (at) site", full-width signs,
    /// en dashes, non-breaking spaces; capitals do not matter). What is ambiguous is taken out. Year ranges, times, pay
    /// ranges and names of technology ("C++ / C#", ".NET", "Node.js") stay. Null when something was taken out and fewer
    /// than two words of letters are left, or when the title is too odd to check (nothing is then sent). A person's name
    /// cannot be told from other words, so one in the title is sent.
    /// </summary>
    public static string? Scrub(string title)
    {
        try
        {
            var text = title.Length > 500 ? title[..500] : title;
            // One form of every sign: full-width letters and @ become plain; every dash and kind of space becomes the plain one.
            var flat = text.Normalize(NormalizationForm.FormKC);
            flat = Regex.Replace(flat, @"[\u2010-\u2015\u2212\uFE58\uFE63\uFF0D]", "-", Opts, RegexTime);
            flat = Regex.Replace(flat, @"[\s\u00A0\u2007\u202F\u200B]+", " ", Opts, RegexTime);

            var removed = false;
            string Cut(Regex pattern, string from, MatchEvaluator? keep = null) => pattern.Replace(from, m =>
            {
                if (keep is not null && keep(m) is { } kept && kept.Length > 0) return kept;
                removed = true;
                return " ";
            });
            // Links first (they can hold an @), then @names (so a title word before one is not taken for an address), then addresses, then numbers.
            flat = Cut(Link, flat);
            flat = Cut(Handle, flat);
            flat = Cut(Address, flat);
            flat = Cut(Digits, flat, m => IsPhone(m.Value) ? "" : m.Value);
            if (!removed) return text.Trim().Length == 0 ? null : string.Join(' ', text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));

            var plain = string.Join(' ', flat.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)).Trim(' ', '-', '|', ',', ':', ';', '/');
            var words = plain.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries).Count(w => w.Count(char.IsLetter) >= 2);
            return words < 2 ? null : plain;
        }
        catch (RegexMatchTimeoutException)
        {
            return null;
        }
    }

    /// <summary>Digits with signs between them are a phone number when they are 7 to 15 digits in short groups, or start with + or a bracket, and are not a range of years.</summary>
    private static bool IsPhone(string run)
    {
        var digits = run.Count(char.IsAsciiDigit);
        if (digits is < 7 or > 15) return false;
        var trimmed = run.Trim();
        if (YearRange.IsMatch(trimmed)) return false;
        if (trimmed.StartsWith('+')) return true;
        var groups = Regex.Split(trimmed, @"[^\d]+", Opts, RegexTime).Where(g => g.Length > 0).ToList();
        if (groups.Count == 1) return digits >= 10;
        // Pay ranges ("100000-120000") are two long numbers; a phone number is groups of a few digits.
        return groups.All(g => g.Length <= 4) || (trimmed.StartsWith('(') && groups.Count >= 2);
    }

    public static string Hash(string text, string model, int dimensions) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes($"{model}\u001f{dimensions}\u001f{text}")));

    /// <summary>
    /// A count that is never too low, so the month's limit holds. A token holds at least one byte, so a character that
    /// is not plain ASCII (other languages, symbols, emoji) is counted as all its UTF-8 bytes, and plain English, where a
    /// token is about four characters, as one third of a token a character, with a few for each text.
    /// </summary>
    public static int EstimateTokens(IEnumerable<string> texts) => texts.Sum(t =>
    {
        var ascii = 0;
        var other = 0;
        foreach (var c in t)
        {
            if (c < 128) ascii++;
            else other += c is >= '\uD800' and <= '\uDFFF' ? 2 : Encoding.UTF8.GetByteCount([c]);
        }
        return ascii / 3 + other + 8;
    });
}
