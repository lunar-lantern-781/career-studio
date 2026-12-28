using System.Globalization;
using System.Text;
using CareerStudio.Modules.Profiles.DataObjects;

namespace CareerStudio.Modules.Profiles.BusinessObjects;

/// <summary>
/// Read-only, in-memory search over names for "suggestions while typing" (universities, degrees, fields of study; ADR 0057).
/// Case, accents, dots, apostrophes and hyphens are ignored, and spaces are ignored too when comparing the start
/// ("b tech", "b.tech" and "btech" all find "B.Tech."). It only suggests: nothing here validates what a person writes.
/// </summary>
public sealed class SuggestionIndex
{
    public const int MinQueryLength = 2;
    public const int MaxQueryLength = 100;
    public const int MaxResults = 10;
    public const int MaxWords = 8;

    /// <summary>One thing that can be suggested. Keys are every way it can be found (full name, other name, short names).</summary>
    /// <param name="Names">The first <paramref name="Primary"/> are the name itself (and its English form); then
    /// <paramref name="Acronyms"/> short names that win on an exact match; the rest are old or alternative names, which on an exact match
    /// rank only as a "starts with" match, after names that begin with the words themselves.</param>
    public sealed record Item(string Name, string? Detail, string[] Names, int Weight, bool Demoted, int Primary = 1, int Acronyms = int.MaxValue);

    private readonly Entry[] _entries;
    public int Count => _entries.Length;

    private sealed class Entry
    {
        public required Item Item { get; init; }
        public required string[] Keys { get; init; }
        /// <summary>Same keys with spaces removed; the same instance as the key when it has no space.</summary>
        public required string[] Squashed { get; init; }
        public required int Order { get; init; }
        /// <summary>Per key: 0 the name itself, 1 an acronym or short name, 2 an old or alternative full name.</summary>
        public required byte[] Kinds { get; init; }
    }

    /// <param name="items">In order of "most likely first": equal matches keep this order after weight and length.</param>
    public SuggestionIndex(IEnumerable<Item> items)
    {
        _entries = items.Select((item, i) =>
        {
            var keys = new List<string>();
            var kinds = new List<byte>();
            for (var n = 0; n < item.Names.Length; n++)
            {
                var key = Normalize(item.Names[n]);
                if (key.Length == 0 || keys.Contains(key)) continue;
                keys.Add(key);
                kinds.Add((byte)(n < item.Primary ? 0 : n - item.Primary < item.Acronyms ? 1 : 2));
            }
            return new Entry { Item = item, Keys = [.. keys], Squashed = [.. keys.Select(k => k.Contains(' ') ? k.Replace(" ", "") : k)], Order = i, Kinds = [.. kinds] };
        }).Where(e => e.Keys.Length > 0).ToArray();
    }

    /// <summary>True when a school with this name (and detail, such as the country, when given) is in the list.</summary>
    public bool Has(string name, string? detail = null) => _entries.Any(e => e.Item.Name == name && (detail is null || e.Item.Detail == detail));

    private Dictionary<string, int[]> _pins = new();

    /// <summary>
    /// Well-known short names and the schools they normally mean, first one first. When the whole text typed is one of the short
    /// names, those schools lead the list in that order; the normal matches follow. A school the list does not have is skipped.
    /// </summary>
    public void Pin(IEnumerable<(string[] Shorts, (string Name, string? Detail)[] Schools)> pins)
    {
        var map = new Dictionary<string, int[]>(StringComparer.Ordinal);
        foreach (var (shorts, schools) in pins)
        {
            var found = schools.Select(t => Array.FindIndex(_entries, e => e.Item.Name == t.Name && (t.Detail is null || e.Item.Detail == t.Detail)))
                .Where(i => i >= 0).ToArray();
            if (found.Length == 0) continue;
            foreach (var key in shorts.Select(x => Normalize(x).Replace(" ", "")).Where(k => k.Length > 0)) map.TryAdd(key, found);
        }
        _pins = map;
    }

    /// <summary>Lower case, no accents, no dots or apostrophes, "&amp;" as "and", every other symbol a space, spaces collapsed.</summary>
    public static string Normalize(string? text)
    {
        if (string.IsNullOrEmpty(text)) return "";
        var decomposed = WithoutBrokenPairs(text).Normalize(NormalizationForm.FormKD);
        var sb = new StringBuilder(decomposed.Length);
        var pendingSpace = false;
        void Space() { if (sb.Length > 0) pendingSpace = true; }
        void Put(string s) { if (pendingSpace) { sb.Append(' '); pendingSpace = false; } sb.Append(s); }
        foreach (var rune in decomposed.EnumerateRunes())
        {
            switch (CharUnicodeInfo.GetUnicodeCategory(rune.Value))
            {
                case UnicodeCategory.NonSpacingMark or UnicodeCategory.SpacingCombiningMark or UnicodeCategory.EnclosingMark:
                    continue; // accents
                case UnicodeCategory.UppercaseLetter or UnicodeCategory.LowercaseLetter or UnicodeCategory.TitlecaseLetter
                    or UnicodeCategory.ModifierLetter or UnicodeCategory.OtherLetter or UnicodeCategory.DecimalDigitNumber
                    or UnicodeCategory.LetterNumber or UnicodeCategory.OtherNumber:
                    var s = rune.ToString().ToLowerInvariant();
                    Put(s switch { "ø" => "o", "ł" => "l", "đ" => "d", "ß" => "ss", "æ" => "ae", "œ" => "oe", "ð" => "d", "þ" => "th", "ı" => "i", _ => s });
                    continue;
            }
            if (rune.Value is '.' or '\'' or 0x2019 or 0x02BC) continue;
            if (rune.Value == '&') { Space(); Put("and"); Space(); continue; }
            Space();
        }
        return sb.ToString();
    }

    /// <summary>A half of a surrogate pair (an emoji cut in two, or broken input) cannot be normalised: it becomes a space.</summary>
    private static string WithoutBrokenPairs(string text)
    {
        StringBuilder? fixedUp = null;
        for (var i = 0; i < text.Length; i++)
        {
            var c = text[i];
            var paired = char.IsHighSurrogate(c) && i + 1 < text.Length && char.IsLowSurrogate(text[i + 1]);
            if (paired) { i++; continue; }
            if (!char.IsSurrogate(c)) continue;
            fixedUp ??= new StringBuilder(text);
            fixedUp[i] = ' ';
        }
        return fixedUp?.ToString() ?? text;
    }

    public IReadOnlyList<SuggestionDto> Search(string? query)
    {
        var raw = query ?? "";
        if (raw.Length > MaxQueryLength)
        {
            // Never cut an emoji (a surrogate pair) in the middle.
            var cut = char.IsHighSurrogate(raw[MaxQueryLength - 1]) ? MaxQueryLength - 1 : MaxQueryLength;
            raw = raw[..cut];
        }
        var q = Normalize(raw);
        if (q.Length < MinQueryLength) return [];
        // Each different word once, at most MaxWords of them: repeated words add nothing and only cost time.
        var tokens = q.Split(' ', StringSplitOptions.RemoveEmptyEntries).Distinct(StringComparer.Ordinal).Take(MaxWords).ToArray();
        q = string.Join(' ', tokens);
        var squashedQ = q.Replace(" ", "");

        // The best ten so far, best first; a candidate is inserted in place (no list of every match is built).
        var top = new List<(Rank Rank, Entry Entry)>(MaxResults + 1);
        _pins.TryGetValue(squashedQ, out var pinned);
        for (var p = 0; pinned is not null && p < pinned.Length; p++) top.Add((new Rank(-1, p, false, false, 0, 0, 0), _entries[pinned[p]]));
        for (var at0 = 0; at0 < _entries.Length; at0++)
        {
            var entry = _entries[at0];
            if (pinned is not null && Array.IndexOf(pinned, at0) >= 0) continue;
            var fit = Tier(entry, q, squashedQ, tokens);
            if (fit < 0) continue;
            var tier = fit / 2;
            var rank = new Rank(tier == 0 ? 0 : 1, tier, fit % 2 == 1, entry.Item.Demoted, entry.Item.Weight, entry.Item.Name.Length, entry.Order);
            if (top.Count == MaxResults && rank.CompareTo(top[^1].Rank) >= 0) continue;
            var at = top.FindIndex(t => rank.CompareTo(t.Rank) < 0);
            top.Insert(at < 0 ? top.Count : at, (rank, entry));
            if (top.Count > MaxResults) top.RemoveAt(MaxResults);
        }
        return top.Select(t => new SuggestionDto(t.Entry.Item.Name, t.Entry.Item.Detail)).ToList();
    }

    // Smaller is better: exact matches first, then by how well the name matches, a match on the name itself before one on an alias;
    // of equal matches the demoted ones (high schools)
    // come after colleges and universities, then the likelier (heavier) and shorter names.
    private readonly record struct Rank(int Group, int Tier, bool ByAlias, bool Demoted, int Weight, int Length, int Order) : IComparable<Rank>
    {
        public int CompareTo(Rank o)
        {
            if (Group != o.Group) return Group.CompareTo(o.Group);
            if (Tier != o.Tier) return Tier.CompareTo(o.Tier);
            if (ByAlias != o.ByAlias) return ByAlias ? 1 : -1;
            if (Demoted != o.Demoted) return Demoted ? 1 : -1;
            if (Weight != o.Weight) return o.Weight.CompareTo(Weight);
            if (Length != o.Length) return Length.CompareTo(o.Length);
            return Order.CompareTo(o.Order);
        }
    }

    /// <summary>Tier * 2 (+1 when only a short name or alias matched). Tier: 0 exact, 1 starts with, 2 every word starts a word, 3 contains every word; -1 no match.</summary>
    private static int Tier(Entry e, string q, string squashedQ, string[] tokens)
    {
        var best = -1;
        for (var i = 0; i < e.Keys.Length; i++)
        {
            var key = e.Keys[i];
            var squashed = e.Squashed[i];
            int t;
            // Exact: an old or alternative full name ("King's College" for Columbia) counts only as "starts with".
            var exact = e.Kinds[i] == 2 ? 1 : 0;
            if (key.StartsWith(q, StringComparison.Ordinal)) t = key.Length == q.Length ? exact : 1;
            else if (squashed.StartsWith(squashedQ, StringComparison.Ordinal)) t = squashed.Length == squashedQ.Length ? exact : 1;
            else
            {
                // Every word must be in the name; 2 when each one also starts a word, else 3. One scan per word.
                t = 2;
                foreach (var token in tokens)
                {
                    var fit = Fit(key, token);
                    if (fit < 0) { t = -1; break; }
                    if (fit == 3) t = 3;
                }
                if (t < 0) continue;
            }
            t = t * 2 + (e.Kinds[i] == 0 ? 0 : 1);
            if (best < 0 || t < best) best = t;
            if (best == 0) break;
        }
        return best;
    }

    /// <summary>2 when the token starts a word of the text, 3 when it is only somewhere inside a word, -1 when absent.</summary>
    private static int Fit(string text, string token)
    {
        var i = text.IndexOf(token, StringComparison.Ordinal);
        if (i < 0) return -1;
        for (; i >= 0; i = text.IndexOf(token, i + 1, StringComparison.Ordinal))
            if (i == 0 || text[i - 1] == ' ') return 2;
        return 3;
    }
}
