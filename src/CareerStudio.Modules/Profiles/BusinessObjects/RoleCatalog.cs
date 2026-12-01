using System.IO.Compression;
using System.Text.Json;
using CareerStudio.Modules.Profiles.DataObjects;

namespace CareerStudio.Modules.Profiles.BusinessObjects;

/// <summary>
/// Read-only catalogue of occupations, their job titles and the skills commonly needed for them.
/// Built from the O*NET database by <c>tools/role-catalog/build.py</c> and embedded in this assembly
/// (ADR 0009). It only suggests skills; nothing here says what a particular person can do.
/// </summary>
public sealed class RoleCatalog
{
    public const int MinQueryLength = 2;
    public const int MaxQueryLength = 100;
    public const int MaxResults = 10;
    private const string ResourceName = "CareerStudio.Modules.Profiles.BusinessObjects.Data.role-catalog.json.gz";

    private readonly Role[] _roles;
    private readonly Dictionary<string, Role> _byCode;

    public string Source { get; }
    public int RoleCount => _roles.Length;

    private sealed record Role(string Code, string Title, Title[] Titles, RoleSkillDto[] Skills);
    private sealed record Title(string Display, string Lower, bool IsOccupation);

    private sealed record RawCatalog(string Source, JsonElement[][] Skills, RawRole[] Roles);
    private sealed record RawRole(string C, string T, string[] A, int[][] S);

    private RoleCatalog(string source, Role[] roles)
    {
        Source = source;
        _roles = roles;
        _byCode = roles.ToDictionary(r => r.Code, StringComparer.Ordinal);
    }

    private static readonly Lazy<RoleCatalog> Embedded = new(() =>
    {
        using var resource = typeof(RoleCatalog).Assembly.GetManifestResourceStream(ResourceName)
            ?? throw new InvalidOperationException($"Embedded role catalogue '{ResourceName}' is missing.");
        return Load(resource);
    });

    /// <summary>The catalogue shipped with the application (loaded once, on first use).</summary>
    public static RoleCatalog Default => Embedded.Value;

    public static RoleCatalog Load(Stream gzippedJson)
    {
        using var gzip = new GZipStream(gzippedJson, CompressionMode.Decompress);
        var raw = JsonSerializer.Deserialize<RawCatalog>(gzip, new JsonSerializerOptions(JsonSerializerDefaults.Web))
            ?? throw new InvalidOperationException("Role catalogue is empty.");

        var roles = raw.Roles.Select(r => new Role(
            r.C,
            r.T,
            [new Title(r.T, r.T.ToLowerInvariant(), true), .. r.A.Select(a => new Title(a, a.ToLowerInvariant(), false))],
            r.S.Select(entry =>
            {
                var skill = raw.Skills[entry[0]];
                var group = skill[2].GetString();
                return new RoleSkillDto(
                    skill[0].GetString()!, skill[1].GetString()!, string.IsNullOrEmpty(group) ? null : group,
                    Hot: (entry[1] & 1) != 0, InDemand: (entry[1] & 2) != 0);
            }).ToArray())).ToArray();

        return new RoleCatalog(raw.Source, roles);
    }

    public bool Contains(string code) => _byCode.ContainsKey(code);

    private HashSet<string>? _allTitles;

    /// <summary>
    /// True when the text is a job title the catalogue knows, ignoring case and level words
    /// ("Senior Software Engineer" is known because "Software Engineer" is).
    /// </summary>
    public bool IsKnownTitle(string? text)
    {
        var tokens = (text ?? "").ToLowerInvariant().Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
        if (tokens.Length is 0 or > 8) return false;
        _allTitles ??= BuildTitleSet();
        if (Known(string.Join(' ', tokens))) return true;
        var rest = tokens.Where(t => !SeniorityWords.ContainsKey(t)).ToArray();
        return rest.Length > 0 && rest.Length < tokens.Length && Known(string.Join(' ', rest));

        // The catalogue names occupations in the plural ("Registered Nurses"); people write the singular.
        bool Known(string title) => _allTitles.Contains(title) || _allTitles.Contains(title + "s");
    }

    private HashSet<string> BuildTitleSet()
    {
        var set = new HashSet<string>(StringComparer.Ordinal);
        foreach (var title in _roles.SelectMany(r => r.Titles))
        {
            set.Add(title.Lower);
            // "Registered Nurse (RN)" is also known as "Registered Nurse".
            var paren = title.Lower.IndexOf(" (", StringComparison.Ordinal);
            if (paren > 0) set.Add(title.Lower[..paren]);
        }
        return set;
    }

    /// <summary>Every distinct technology name in the catalogue (used to recognise skills in resume text).</summary>
    public IEnumerable<string> TechnologyNames =>
        _roles.SelectMany(r => r.Skills).Where(s => s.Kind == SkillKinds.Technology).Select(s => s.Name).Distinct(StringComparer.OrdinalIgnoreCase);

    public string? TitleOf(string code) => _byCode.TryGetValue(code, out var role) ? role.Title : null;

    /// <summary>Suggested skills for a role, in-demand technologies first; null if the code is unknown.</summary>
    public RoleSkillsDto? SkillsFor(string code) =>
        _byCode.TryGetValue(code, out var role) ? new RoleSkillsDto(role.Code, role.Title, Source, role.Skills) : null;

    /// <summary>
    /// Finds roles by job title. Every word of the query must appear in one title of the role.
    /// Ranking: exact title, then title starting with the query, then words starting with each
    /// query word, then anywhere; shorter titles first within a rank.
    /// <para>
    /// The catalogue's titles rarely carry a seniority word, so "Senior Software Engineer" is also
    /// searched as "Software Engineer"; those matches are shown with the seniority put back
    /// and report it in <see cref="RoleMatchDto.Seniority"/>.
    /// </para>
    /// </summary>
    public IReadOnlyList<RoleMatchDto> Search(string? query)
    {
        var q = string.Join(' ', (query ?? "").ToLowerInvariant().Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
        if (q.Length < MinQueryLength) return [];
        if (q.Length > MaxQueryLength) q = q[..MaxQueryLength];
        var tokens = q.Split(' ', StringSplitOptions.RemoveEmptyEntries);

        var results = Find(q, tokens)
            .Select(m => new RoleMatchDto(m.Role.Code, m.Role.Title, m.Title.IsOccupation ? null : m.Title.Display, null))
            .ToList();
        if (results.Count >= MaxResults) return results;

        var modifiers = tokens.Where(SeniorityWords.ContainsKey).ToArray();
        var rest = tokens.Where(t => !SeniorityWords.ContainsKey(t)).ToArray();
        var restQuery = string.Join(' ', rest);
        if (modifiers.Length == 0 || restQuery.Length < MinQueryLength) return results;

        var (prefix, seniority) = modifiers.Select(m => SeniorityWords[m]).FirstOrDefault(w => w.Seniority is not null || w.Prefix is not null);
        var seen = results.Select(r => r.Code).ToHashSet(StringComparer.Ordinal);
        foreach (var m in Find(restQuery, rest))
        {
            if (results.Count >= MaxResults) break;
            if (!seen.Add(m.Role.Code)) continue;
            var shown = prefix is null ? m.Title.Display : $"{prefix} {m.Title.Display}";
            results.Add(new RoleMatchDto(m.Role.Code, m.Role.Title, prefix is null && m.Title.IsOccupation ? null : shown, seniority));
        }
        return results;
    }

    // Words that describe level rather than the job. Value: how to show it again, and the profile seniority it implies.
    private static readonly Dictionary<string, (string? Prefix, string? Seniority)> SeniorityWords = new(StringComparer.Ordinal)
    {
        ["senior"] = ("Senior", "senior"), ["sr"] = ("Senior", "senior"), ["sr."] = ("Senior", "senior"),
        ["junior"] = ("Junior", "entry"), ["jr"] = ("Junior", "entry"), ["jr."] = ("Junior", "entry"),
        ["lead"] = ("Lead", "lead"), ["principal"] = ("Principal", "principal"), ["staff"] = ("Staff", null),
        ["entry"] = (null, "entry"), ["entry-level"] = (null, "entry"),
        ["mid"] = (null, "mid"), ["mid-level"] = (null, "mid"), ["level"] = (null, null),
    };

    private List<(Role Role, Title Title)> Find(string q, string[] tokens)
    {
        var matches = new List<(int Rank, int Length, Role Role, Title Title)>();
        foreach (var role in _roles)
        {
            (int Rank, Title Title)? best = null;
            foreach (var title in role.Titles)
            {
                var rank = Rank(title, q, tokens);
                if (rank is null) continue;
                if (best is null || rank < best.Value.Rank
                    || (rank == best.Value.Rank && title.Lower.Length < best.Value.Title.Lower.Length))
                    best = (rank.Value, title);
            }
            if (best is { } b) matches.Add((b.Rank, b.Title.Lower.Length, role, b.Title));
        }

        return matches
            .OrderBy(m => m.Rank).ThenBy(m => m.Length).ThenBy(m => m.Role.Title, StringComparer.Ordinal)
            .Take(MaxResults)
            .Select(m => (m.Role, m.Title))
            .ToList();
    }

    // Lower is better; occupation titles win ties against alternate titles (even ranks vs odd).
    private static int? Rank(Title title, string query, string[] tokens)
    {
        var text = title.Lower;
        int rank;
        if (text == query) rank = 0;
        else if (text.StartsWith(query, StringComparison.Ordinal)) rank = 2;
        else if (tokens.All(t => StartsAWord(text, t))) rank = 4;
        else if (tokens.All(t => text.Contains(t, StringComparison.Ordinal))) rank = 6;
        else return null;
        return title.IsOccupation ? rank : rank + 1;
    }

    private static bool StartsAWord(string text, string token)
    {
        for (var i = text.IndexOf(token, StringComparison.Ordinal); i >= 0; i = text.IndexOf(token, i + 1, StringComparison.Ordinal))
            if (i == 0 || !char.IsLetterOrDigit(text[i - 1])) return true;
        return false;
    }
}
