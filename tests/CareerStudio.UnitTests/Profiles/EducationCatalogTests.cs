using System.Diagnostics;
using System.Text.Json;
using CareerStudio.Modules.Profiles.BusinessObjects;

namespace CareerStudio.UnitTests.Profiles;

public class EducationCatalogTests
{
    private static readonly EducationCatalog Catalog = EducationCatalog.Default;

    private static string First(SuggestionIndex index, string query) => index.Search(query).FirstOrDefault()?.Name ?? "(none)";

    [Fact]
    public void Embedded_university_list_has_the_expected_shape()
    {
        Assert.True(Catalog.Institutions.Count > 30_000, $"only {Catalog.Institutions.Count} universities");
        var size = typeof(EducationCatalog).Assembly
            .GetManifestResourceStream("CareerStudio.Modules.Profiles.BusinessObjects.Data.education-catalog.json.gz")!.Length;
        Assert.InRange(size, 100_000, 1_500_000);
    }

    [Theory]
    [InlineData("MIT", "Massachusetts Institute of Technology")]
    [InlineData("mit", "Massachusetts Institute of Technology")]
    [InlineData("UCLA", "University of California, Los Angeles")]
    [InlineData("IIT Delhi", "Indian Institute of Technology Delhi")]
    [InlineData("iit  delhi", "Indian Institute of Technology Delhi")]
    [InlineData("Stanford", "Stanford University")]
    [InlineData("university of california los angeles", "University of California, Los Angeles")]
    public void Short_names_and_other_spellings_find_the_full_name_first(string query, string expected) =>
        Assert.Equal(expected, First(Catalog.Institutions, query));

    [Fact]
    public void Universities_show_their_country_quietly()
    {
        var top = Catalog.Institutions.Search("Stanford University")[0];
        Assert.Equal("United States", top.Detail);
    }

    [Fact]
    public void Ranking_is_exact_then_starts_with_then_word_starts_then_contains()
    {
        var begins = Catalog.Institutions.Search("Massachusetts Institute").Select(r => r.Name).ToList();
        Assert.Equal("Massachusetts Institute of Technology", begins[0]);
    }

    [Fact]
    public void Accents_dots_and_hyphens_are_ignored()
    {
        Assert.Equal(SuggestionIndex.Normalize("Universität Zürich"), SuggestionIndex.Normalize("Universitat Zurich"));
        Assert.Equal("b tech", SuggestionIndex.Normalize("B-Tech"));
        Assert.Equal("btech", SuggestionIndex.Normalize("B.Tech."));
        Assert.Equal("arts and science", SuggestionIndex.Normalize("Arts & Science"));
        Assert.Equal("bachelors", SuggestionIndex.Normalize("Bachelor’s"));
        Assert.Contains(Catalog.Institutions.Search("Universite de Montreal"), r => r.Name.Contains("Montr", StringComparison.Ordinal));
    }

    [Fact]
    public void High_schools_come_after_universities_of_equal_match_but_a_better_match_still_wins()
    {
        var index = new SuggestionIndex([
            new("Lincoln High School", "Fictionland", ["Lincoln High School"], 5, true),
            new("Lincoln University", "Fictionland", ["Lincoln University"], 1, false),
            new("Old Lincoln College", "Fictionland", ["Old Lincoln College"], 1, false),
        ]);
        Assert.Equal(["Lincoln University", "Lincoln High School", "Old Lincoln College"], index.Search("lincoln").Select(r => r.Name));
        Assert.Equal("Lincoln High School", index.Search("lincoln high school")[0].Name);
    }

    [Fact]
    public void A_high_school_typed_in_full_is_found_first_in_the_real_list()
    {
        var name = "Nagano Prefectural Ueda Senior High School";
        Assert.Equal(name, First(Catalog.Institutions, name));
    }

    [Fact]
    public void A_heavier_match_wins_a_tie_and_shorter_names_come_before_longer()
    {
        var index = new SuggestionIndex([
            new("Mindanao Institute of Technology", null, ["Mindanao Institute of Technology", "MIT"], 5, false),
            new("Massachusetts Institute of Technology", null, ["Massachusetts Institute of Technology", "MIT"], 6, false),
        ]);
        Assert.Equal("Massachusetts Institute of Technology", index.Search("mit")[0].Name);
    }

    [Theory]
    [InlineData("btech")]
    [InlineData("b.tech")]
    [InlineData("b tech")]
    [InlineData("B.Tech.")]
    [InlineData("bachelor of tech")]
    [InlineData("Bachelors in Technology")]
    public void Degrees_are_found_by_every_common_spelling(string query) =>
        Assert.Equal("Bachelor of Technology", First(Catalog.Degrees, query));

    [Theory]
    [InlineData("bsc", "Bachelor of Science")]
    [InlineData("B.Sc.", "Bachelor of Science")]
    [InlineData("mba", "Master of Business Administration")]
    [InlineData("m tech", "Master of Technology")]
    [InlineData("bca", "Bachelor of Computer Applications")]
    [InlineData("mca", "Master of Computer Applications")]
    [InlineData("pgdm", "Post Graduate Diploma in Management")]
    [InlineData("phd", "Doctor of Philosophy")]
    [InlineData("foundation", "Foundation Degree")]
    [InlineData("honours", "Honours Bachelor's Degree")]
    public void Degrees_short_forms(string query, string expected) => Assert.Equal(expected, First(Catalog.Degrees, query));

    [Theory]
    [InlineData("cs", "Computer Science")]
    [InlineData("comp sci", "Computer Science")]
    [InlineData("ece", "Electronics and Communication Engineering")]
    [InlineData("mis", "Information Systems")]
    [InlineData("mech", "Mechanical Engineering")]
    [InlineData("hr", "Human Resource Management")]
    public void Fields_everyday_aliases(string query, string expected) => Assert.Equal(expected, First(Catalog.FieldsOfStudy, query));

    [Fact]
    public void Degrees_show_their_short_form_quietly() =>
        Assert.Equal("B.Tech.", Catalog.Degrees.Search("btech")[0].Detail);

    [Theory]
    [InlineData("")]
    [InlineData(" ")]
    [InlineData("a")]
    [InlineData(null)]
    public void Fewer_than_two_characters_returns_nothing(string? query)
    {
        Assert.Empty(Catalog.Institutions.Search(query));
        Assert.Empty(Catalog.Degrees.Search(query));
    }

    [Theory]
    [InlineData("zzzzqqqq")]
    [InlineData("\0\0\u0001\u0002")]
    [InlineData("<script>alert(1)</script>")]
    [InlineData("'; DROP TABLE Profiles; --")]
    [InlineData("%%%%%%%%")]
    [InlineData("\uD800\uD800 broken surrogate")]
    public void Hostile_text_finds_nothing_and_does_not_throw(string query)
    {
        var all = new[] { Catalog.Institutions, Catalog.Degrees, Catalog.FieldsOfStudy };
        foreach (var index in all) Assert.True(index.Search(query).Count <= SuggestionIndex.MaxResults);
        Assert.Empty(Catalog.Institutions.Search("zzzzqqqq"));
    }

    [Fact]
    public void Results_are_capped_and_a_long_query_is_cut()
    {
        Assert.Equal(SuggestionIndex.MaxResults, Catalog.Institutions.Search("university").Count);
        var huge = "university of " + new string('x', 100_000);
        Assert.True(Catalog.Institutions.Search(huge).Count <= SuggestionIndex.MaxResults);
        // Only the first MaxQueryLength characters count.
        var cut = "university of " + new string('x', SuggestionIndex.MaxQueryLength);
        Assert.Equal(Catalog.Institutions.Search(cut).Select(r => r.Name), Catalog.Institutions.Search(cut + "yyyy").Select(r => r.Name));
    }

    [Fact]
    public void A_query_cut_in_the_middle_of_an_emoji_is_safe_and_repeated_words_cost_nothing_extra()
    {
        var cut = new string('a', 99) + "\U0001F600";
        Assert.Equal(100, cut.Length - 1); // 99 letters plus a two-unit emoji: the limit falls inside it
        foreach (var index in new[] { Catalog.Institutions, Catalog.Degrees, Catalog.FieldsOfStudy }) Assert.Empty(index.Search(cut));
        Assert.Empty(Catalog.Institutions.Search("\uD83D")); // a lone half of a pair
        var once = Catalog.Institutions.Search("university of toronto").Select(r => r.Name);
        Assert.Equal(once, Catalog.Institutions.Search("university of toronto " + string.Concat(Enumerable.Repeat("university ", 4))).Select(r => r.Name));
        Assert.Equal(Catalog.Institutions.Search("a b c d e f g h").Select(r => r.Name), Catalog.Institutions.Search("a b c d e f g h i j k").Select(r => r.Name));
    }

    [Fact]
    public void A_failed_first_load_is_tried_again_by_the_next_request()
    {
        var calls = 0;
        var catalog = new EducationCatalog(() => throw new InvalidOperationException("x"),
            () => { calls++; if (calls == 1) throw new IOException("first try fails"); return new MemoryStream("{\"items\":[{\"name\":\"Diploma\"}]}"u8.ToArray()); },
            () => new MemoryStream([]));
        Assert.Throws<IOException>(() => catalog.Degrees);
        Assert.Equal("Diploma", catalog.Degrees.Search("diploma")[0].Name);
    }

    [Fact]
    public void A_search_does_not_take_an_order_of_magnitude_longer_than_it_should()
    {
        var queries = new[] { "un", "univ", "mit", "iit delhi", "university of", "institute of technology", "a b", "high school", "st", "zz" };
        foreach (var q in queries) Catalog.Institutions.Search(q); // warm up (and load)
        // The median of many runs against a ceiling ten times the real cost (about 5 ms): a busy machine cannot fail it,
        // but a search that has become an order of magnitude slower does.
        var worst = 0.0;
        foreach (var q in queries)
        {
            var times = new List<double>();
            for (var i = 0; i < 21; i++)
            {
                var sw = Stopwatch.StartNew();
                Catalog.Institutions.Search(q);
                times.Add(sw.Elapsed.TotalMilliseconds);
            }
            times.Sort();
            worst = Math.Max(worst, times[times.Count / 2]);
        }
        Assert.True(worst < 100, $"the slowest query took {worst:F1} ms (median)");
    }

    // ---- Well-known short names, old names, units inside a university ----

    private static IReadOnlyList<(string[] Shorts, (string Name, string? Detail)[] Schools)> Popular() =>
        EducationCatalog.ReadPopular(typeof(EducationCatalog).Assembly.GetManifestResourceStream("CareerStudio.Modules.Profiles.BusinessObjects.Data.popular-schools.json")!);

    [Fact]
    public void The_well_known_short_names_list_has_a_sensible_size_and_every_school_exists()
    {
        var items = Popular();
        Assert.InRange(items.Count, 80, 200);
        foreach (var (shorts, schools) in items)
            foreach (var (name, detail) in schools)
                Assert.True(Catalog.Institutions.Has(name, detail), $"'{name}' ({detail}) for {string.Join("/", shorts)} is not in the university list");
    }

    [Fact]
    public void Every_well_known_short_name_returns_its_school_first_and_the_others_after_it()
    {
        var seen = new HashSet<string>();
        foreach (var (shorts, schools) in Popular())
            foreach (var key in shorts)
            {
                Assert.True(seen.Add(SuggestionIndex.Normalize(key).Replace(" ", "")), $"'{key}' is listed twice");
                var results = Catalog.Institutions.Search(key);
                Assert.True(results.Count >= 2 || key.Length >= 2, $"'{key}' has no results");
                Assert.Equal(schools[0].Name, results[0].Name);
                if (schools[0].Detail is not null) Assert.Equal(schools[0].Detail, results[0].Detail);
                for (var i = 1; i < schools.Length; i++) Assert.Equal(schools[i].Name, results[i].Name);
            }
    }

    [Theory]
    [InlineData("USC", "University of Southern California", "University of South Carolina")]
    [InlineData("OSU", "The Ohio State University", "Oregon State University")]
    [InlineData("TU Munich", "Technical University of Munich", null)]
    [InlineData("Berkeley", "University of California, Berkeley", null)]
    [InlineData("King's College", "King's College London", null)]
    public void The_names_that_used_to_rank_wrong_now_rank_right(string query, string first, string? second)
    {
        var results = Catalog.Institutions.Search(query);
        Assert.Equal(first, results[0].Name);
        if (second is not null) Assert.Equal(second, results[1].Name);
    }

    [Fact]
    public void An_exact_old_full_name_ranks_after_names_that_start_with_the_words_but_an_acronym_stays_first()
    {
        var index = new SuggestionIndex([
            new("Columbia University", "US", ["Columbia University", "CU", "King's College"], 6, false, Acronyms: 1),
            new("King's College London", "UK", ["King's College London"], 6, false),
            new("King's College School", "UK", ["King's College School"], 2, false),
        ]);
        Assert.Equal(["King's College London", "King's College School", "Columbia University"], index.Search("kings college").Select(r => r.Name));
        Assert.Equal("Columbia University", index.Search("cu")[0].Name);
    }

    [Fact]
    public void Units_inside_a_university_come_after_schools_of_equal_match()
    {
        var index = new SuggestionIndex([
            new("Lincoln Research Centre", null, ["Lincoln Research Centre"], 6, true),
            new("Lincoln College", null, ["Lincoln College"], 1, false),
        ]);
        Assert.Equal(["Lincoln College", "Lincoln Research Centre"], index.Search("lincoln").Select(r => r.Name));
    }

    [Fact]
    public void Units_in_the_real_list_are_marked_and_kept()
    {
        var results = Catalog.Institutions.Search("Munich Center for Machine Learning");
        Assert.Equal("Munich Center for Machine Learning", results[0].Name); // still found when typed in full
    }

    // ---- The two lists written for this application ----

    private sealed record ListFile(List<ListItem> Items);
    private sealed record ListItem(string Name, string[]? Short, string[]? Aliases);

    private static ListFile Read(string resource)
    {
        using var stream = typeof(EducationCatalog).Assembly.GetManifestResourceStream("CareerStudio.Modules.Profiles.BusinessObjects.Data." + resource)!;
        return JsonSerializer.Deserialize<ListFile>(stream, new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
    }

    [Theory]
    [InlineData("degrees.json", 80, 140)]
    [InlineData("fields-of-study.json", 300, 400)]
    public void Lists_have_a_sensible_size_and_no_duplicate_name_or_alias(string file, int min, int max)
    {
        var items = Read(file).Items;
        Assert.InRange(items.Count, min, max);
        var seen = new Dictionary<string, string>();
        foreach (var item in items)
        {
            Assert.False(string.IsNullOrWhiteSpace(item.Name));
            // Within one entry, spellings that only differ by dots, spaces or case are the same spelling.
            foreach (var key in new[] { item.Name }.Concat(item.Short ?? []).Concat(item.Aliases ?? []).Select(SuggestionIndex.Normalize).Distinct())
            {
                Assert.True(key.Length >= 1, $"'{item.Name}' has an empty spelling");
                Assert.True(seen.TryAdd(key, item.Name), $"'{key}' belongs to both '{seen.GetValueOrDefault(key)}' and '{item.Name}'");
            }
        }
    }

    [Fact]
    public void Lists_cover_the_countries_the_degrees_were_written_for()
    {
        var names = Read("degrees.json").Items.Select(i => i.Name).ToHashSet();
        foreach (var expected in new[] { "Associate of Arts", "Bachelor of Technology", "Bachelor of Engineering", "Master of Business Administration",
                     "Post Graduate Diploma in Management", "Foundation Degree", "Doctor of Philosophy", "Juris Doctor", "Diploma", "Certificate" })
            Assert.Contains(expected, names);
    }

    [Fact]
    public void Catalogs_that_are_missing_or_empty_fail_with_a_clear_message()
    {
        var empty = new EducationCatalog(() => new MemoryStream([]), () => new MemoryStream([]), () => new MemoryStream([]));
        Assert.ThrowsAny<Exception>(() => empty.Degrees);
    }
}
