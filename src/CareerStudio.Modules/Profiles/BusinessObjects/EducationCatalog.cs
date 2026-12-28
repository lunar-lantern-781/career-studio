using System.IO.Compression;
using System.Text.Json;
using CareerStudio.Modules.Profiles.DataObjects;

namespace CareerStudio.Modules.Profiles.BusinessObjects;

/// <summary>
/// Read-only suggestions for Profile > Education (ADR 0057): universities from the ROR data dump (names CC0, countries from
/// GeoNames; built by <c>tools/education-catalog/build.py</c>), and degrees and fields of study from two lists written for
/// this application. Each list is loaded once, on first use; a load that failed is tried again by the next request. Suggestions never change what is stored.
/// </summary>
public sealed class EducationCatalog
{
    private const string Prefix = "CareerStudio.Modules.Profiles.BusinessObjects.Data.";

    private readonly Lazy<SuggestionIndex> _institutions;
    private readonly Lazy<SuggestionIndex> _degrees;
    private readonly Lazy<SuggestionIndex> _fields;

    public EducationCatalog(Func<Stream> institutions, Func<Stream> degrees, Func<Stream> fields, Func<Stream>? popular = null)
    {
        _institutions = new(() => LoadInstitutions(institutions(), popular?.Invoke()), LazyThreadSafetyMode.PublicationOnly);
        _degrees = new(() => LoadList(degrees(), firstShortAsDetail: true), LazyThreadSafetyMode.PublicationOnly);
        _fields = new(() => LoadList(fields(), firstShortAsDetail: false), LazyThreadSafetyMode.PublicationOnly);
    }

    private static readonly Lazy<EducationCatalog> Embedded = new(() => new EducationCatalog(
        () => Open("education-catalog.json.gz"), () => Open("degrees.json"), () => Open("fields-of-study.json"), () => Open("popular-schools.json")));

    public static EducationCatalog Default => Embedded.Value;

    private static Stream Open(string name) =>
        typeof(EducationCatalog).Assembly.GetManifestResourceStream(Prefix + name)
        ?? throw new InvalidOperationException($"Embedded list '{name}' is missing.");

    public SuggestionIndex Institutions => _institutions.Value;
    public SuggestionIndex Degrees => _degrees.Value;
    public SuggestionIndex FieldsOfStudy => _fields.Value;

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private sealed record RawInstitutions(string Source, string[] Countries, JsonElement[][] Items);
    private sealed record RawList(List<RawListItem> Items);
    private sealed record RawListItem(string Name, string[]? Short, string[]? Aliases);

    private sealed record RawPopular(List<RawPopularItem> Items);
    private sealed record RawPopularItem(string[] Shorts, string[] Schools);

    /// <summary>The short names file: schools are "Name" or "Name | Country".</summary>
    public static IReadOnlyList<(string[] Shorts, (string Name, string? Detail)[] Schools)> ReadPopular(Stream json)
    {
        using var stream = json;
        var raw = JsonSerializer.Deserialize<RawPopular>(stream, Json) ?? throw new InvalidOperationException("The short names list is empty.");
        return raw.Items.Select(i => (i.Shorts, i.Schools.Select(s =>
        {
            var parts = s.Split(" | ", 2);
            return (parts[0], parts.Length > 1 ? parts[1] : null);
        }).ToArray())).ToList();
    }

    private static SuggestionIndex LoadInstitutions(Stream gzipped, Stream? popular)
    {
        using var stream = gzipped;
        using var gzip = new GZipStream(stream, CompressionMode.Decompress);
        var raw = JsonSerializer.Deserialize<RawInstitutions>(gzip, Json) ?? throw new InvalidOperationException("The university list is empty.");
        // [name, english, [short...], country, weight, highSchool]: shown by the English name when there is one.
        var index = new SuggestionIndex(raw.Items.Select(i =>
        {
            var name = i[0].GetString()!;
            var english = i[1].GetString() ?? "";
            var shown = english.Length > 0 ? english : name;
            var names = new List<string> { shown };
            if (english.Length > 0) names.Add(name);
            names.AddRange(i[2].EnumerateArray().Select(s => s.GetString()!));
            return new SuggestionIndex.Item(shown, raw.Countries[i[3].GetInt32()] is { Length: > 0 } c ? c : null,
                [.. names], i[4].GetInt32(), i[5].GetInt32() != 0, Primary: english.Length > 0 ? 2 : 1, Acronyms: i[6].GetInt32());
        }));
        if (popular is not null) index.Pin(ReadPopular(popular));
        return index;
    }

    private static SuggestionIndex LoadList(Stream json, bool firstShortAsDetail)
    {
        using var stream = json;
        var raw = JsonSerializer.Deserialize<RawList>(stream, Json) ?? throw new InvalidOperationException("The list is empty.");
        // Written most common first: the position is the weight, so equal matches come out in that order.
        return new SuggestionIndex(raw.Items.Select((item, i) => new SuggestionIndex.Item(
            item.Name,
            firstShortAsDetail ? item.Short?.FirstOrDefault() : null,
            [item.Name, .. item.Short ?? [], .. item.Aliases ?? []],
            Weight: raw.Items.Count - i, Demoted: false)));
    }
}
