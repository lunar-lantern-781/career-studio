using System.Text.Json;
using CareerStudio.Modules.Profiles.DataObjects;

namespace CareerStudio.Modules.Profiles.BusinessObjects;

/// <summary>
/// "If you have X, you probably also use Y": a hand-maintained map of skills that go together
/// (ADR 0010). It only proposes; the person decides what goes into the profile.
/// </summary>
public sealed class RelatedSkills
{
    public const int MaxNames = 200;
    public const int MaxSuggestions = 18;
    private const string ResourceName = "CareerStudio.Modules.Profiles.BusinessObjects.Data.related-skills.json";

    private sealed record RawFile(RawEntry[] Entries);
    private sealed record RawEntry(string[] Skills, string[] Related);
    private sealed record Entry(string Display, string[] Related);

    // Every known name (normalised) → its entry. Aliases of one skill share an entry.
    private readonly Dictionary<string, Entry> _byName = new(StringComparer.Ordinal);

    public int EntryCount { get; }

    private RelatedSkills(RawFile file)
    {
        foreach (var raw in file.Entries)
        {
            var entry = new Entry(raw.Skills[0], raw.Related);
            foreach (var name in raw.Skills)
            {
                // "AWS software" and "AWS" normalise to the same name; that is fine within one entry.
                if (!_byName.TryAdd(Normalize(name), entry) && _byName[Normalize(name)] != entry)
                    throw new InvalidOperationException($"Related-skills data lists '{name}' in more than one entry.");
            }
        }
        EntryCount = file.Entries.Length;
        AllNames = file.Entries.SelectMany(e => e.Skills.Concat(e.Related)).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
    }

    private static readonly Lazy<RelatedSkills> Embedded = new(() =>
    {
        using var resource = typeof(RelatedSkills).Assembly.GetManifestResourceStream(ResourceName)
            ?? throw new InvalidOperationException($"Embedded data '{ResourceName}' is missing.");
        return Load(resource);
    });

    public static RelatedSkills Default => Embedded.Value;

    public static RelatedSkills Load(Stream json) =>
        new(JsonSerializer.Deserialize<RawFile>(json, new JsonSerializerOptions(JsonSerializerDefaults.Web))
            ?? throw new InvalidOperationException("Related-skills data is empty."));

    /// <summary>All entries, for data checks: display name, its aliases' entry and related names.</summary>
    internal IEnumerable<(string Display, IReadOnlyList<string> Related)> Entries =>
        _byName.Values.Distinct().Select(e => (e.Display, (IReadOnlyList<string>)e.Related));

    /// <summary>Every name the map knows: skills, their aliases and everything listed as related.</summary>
    public IEnumerable<string> AllNames { get; private set; } = [];

    /// <summary>The preferred spelling of a skill ("Microsoft SQL Server" → "SQL Server"), or the text as given.</summary>
    public string Display(string name) => _byName.TryGetValue(Normalize(name), out var entry) ? entry.Display : name;

    /// <summary>The one name used for a skill and its aliases, for "is this already in the list" checks.</summary>
    public string Canonical(string name) =>
        _byName.TryGetValue(Normalize(name), out var entry) ? Normalize(entry.Display) : Normalize(name);

    /// <summary>
    /// Skills that go with the ones given, leaving out any the person already has (under any alias).
    /// Ordered by how many of their skills point to it and how closely.
    /// </summary>
    public IReadOnlyList<RelatedSkillDto> Suggest(IEnumerable<string?> have)
    {
        var names = have.Where(n => !string.IsNullOrWhiteSpace(n)).Select(n => n!.Trim()).Take(MaxNames).ToList();
        var owned = names.Select(Canonical).ToHashSet(StringComparer.Ordinal);

        var found = new Dictionary<string, (string Name, double Score, List<string> Because, int Order)>(StringComparer.Ordinal);
        var seenEntries = new HashSet<Entry>();
        foreach (var name in names)
        {
            if (!_byName.TryGetValue(Normalize(name), out var entry) || !seenEntries.Add(entry)) continue;
            for (var i = 0; i < entry.Related.Length; i++)
            {
                var related = entry.Related[i];
                var key = Canonical(related);
                if (owned.Contains(key)) continue;
                var weight = 1.0 / (1 + i);
                if (found.TryGetValue(key, out var existing))
                {
                    existing.Because.Add(name);
                    found[key] = existing with { Score = existing.Score + weight };
                }
                else
                {
                    var display = _byName.TryGetValue(key, out var known) ? known.Display : related;
                    found[key] = (display, weight, [name], found.Count);
                }
            }
        }

        return found.Values
            .OrderByDescending(f => f.Because.Count).ThenByDescending(f => f.Score).ThenBy(f => f.Order)
            .Take(MaxSuggestions)
            .Select(f => new RelatedSkillDto(f.Name, SkillKinds.Technology, f.Because))
            .ToList();
    }

    private static string Normalize(string name)
    {
        var n = string.Join(' ', name.ToLowerInvariant().Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
        return n.EndsWith(" software", StringComparison.Ordinal) && n.Length > " software".Length ? n[..^" software".Length] : n;
    }
}
