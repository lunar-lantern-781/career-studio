using CareerStudio.Modules.Profiles.BusinessObjects;

namespace CareerStudio.UnitTests.Profiles;

public class RoleCatalogTests
{
    private static readonly RoleCatalog Catalog = RoleCatalog.Default;
    private const string SoftwareDevelopers = "15-1252.00";

    [Fact]
    public void Embedded_catalogue_loads_with_its_source_named()
    {
        Assert.True(Catalog.RoleCount > 800, $"only {Catalog.RoleCount} roles");
        Assert.StartsWith("O*NET ", Catalog.Source);
    }

    [Fact]
    public void Exact_occupation_title_ranks_first()
    {
        var results = Catalog.Search("software developers");
        Assert.Equal(SoftwareDevelopers, results[0].Code);
        Assert.Null(results[0].MatchedTitle);
    }

    [Theory]
    [InlineData("Software Engineer")]
    [InlineData("application developer")]
    [InlineData("  APPLICATION   developer ")]
    public void Common_job_titles_find_the_occupation_and_report_the_title_that_matched(string query)
    {
        var match = Assert.Single(Catalog.Search(query), r => r.Code == SoftwareDevelopers);
        Assert.Equal("Software Developers", match.Title);
        Assert.NotNull(match.MatchedTitle);
    }

    [Theory]
    [InlineData("senior software engineer", "Senior Software Engineer", "senior")]
    [InlineData("Sr. Software Engineer", "Senior Software Engineer", "senior")]
    [InlineData("software engineer lead", "Lead Software Engineer", "lead")]
    [InlineData("junior software engineer", "Junior Software Engineer", "entry")]
    [InlineData("principal software engineer", "Principal Software Engineer", "principal")]
    [InlineData("staff software engineer", "Staff Software Engineer", null)]
    [InlineData("entry level software engineer", "Software Engineer", "entry")]
    public void Seniority_words_are_set_aside_when_the_catalogue_has_no_such_title(string query, string shown, string? seniority)
    {
        var first = Catalog.Search(query)[0];
        Assert.Equal(SoftwareDevelopers, first.Code);
        Assert.Equal(shown, first.MatchedTitle);
        Assert.Equal(seniority, first.Seniority);
    }

    [Fact]
    public void Titles_that_really_contain_a_seniority_word_still_match_as_typed_first()
    {
        var withWord = Catalog.Search("staff nurse");
        Assert.Null(withWord[0].Seniority);
        Assert.Contains("staff", (withWord[0].MatchedTitle ?? withWord[0].Title).ToLowerInvariant());
        Assert.Equal(withWord.Count, withWord.Select(r => r.Code).Distinct().Count());
    }

    [Theory]
    [InlineData("senior")]
    [InlineData("sr lead")]
    [InlineData("senior x")]
    public void A_seniority_word_alone_does_not_match_everything(string query)
    {
        Assert.True(Catalog.Search(query).Count <= RoleCatalog.MaxResults);
        Assert.All(Catalog.Search(query), r => Assert.Null(r.Seniority));
    }

    [Fact]
    public void Every_word_of_the_query_must_match()
    {
        Assert.Empty(Catalog.Search("software zzzqqq"));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData(" a ")]
    public void Queries_shorter_than_two_characters_return_nothing(string? query)
    {
        Assert.Empty(Catalog.Search(query));
    }

    [Fact]
    public void Results_are_capped_and_list_each_role_once()
    {
        var results = Catalog.Search("manager");
        Assert.Equal(RoleCatalog.MaxResults, results.Count);
        Assert.Equal(results.Count, results.Select(r => r.Code).Distinct().Count());
    }

    [Fact]
    public void Very_long_queries_do_not_fail()
    {
        Assert.Empty(Catalog.Search(new string('x', 5000)));
    }

    [Fact]
    public void Skills_for_a_role_put_in_demand_technologies_first_and_include_all_three_kinds()
    {
        var role = Catalog.SkillsFor(SoftwareDevelopers)!;
        Assert.Equal("Software Developers", role.Title);
        Assert.True(role.Skills[0].InDemand);
        Assert.Contains(role.Skills, s => s is { Name: "Python", Kind: SkillKinds.Technology });
        Assert.Contains(role.Skills, s => s.Kind == SkillKinds.Professional);
        Assert.Contains(role.Skills, s => s.Kind == SkillKinds.Knowledge);

        var technologies = role.Skills.Where(s => s.Kind == SkillKinds.Technology).ToList();
        var firstNotInDemand = technologies.FindIndex(s => !s.InDemand);
        Assert.DoesNotContain(technologies.Skip(firstNotInDemand), s => s.InDemand);
    }

    [Fact]
    public void Every_catalogue_skill_fits_the_profile_limits()
    {
        foreach (var match in Catalog.Search("engineer").Concat(Catalog.Search("nurse")))
        {
            var role = Catalog.SkillsFor(match.Code)!;
            Assert.All(role.Skills, s =>
            {
                Assert.InRange(s.Name.Length, 1, ProfileLimits.MaxSkillName);
                Assert.True((s.Group?.Length ?? 0) <= ProfileLimits.MaxSkillGroup);
                Assert.Contains(s.Kind, SkillKinds.All);
            });
            Assert.Equal(role.Skills.Count, role.Skills.Select(s => (s.Name.ToLowerInvariant(), s.Kind)).Distinct().Count());
        }
    }

    [Fact]
    public void Unknown_role_code_returns_null()
    {
        Assert.Null(Catalog.SkillsFor("99-9999.99"));
        Assert.False(Catalog.Contains("99-9999.99"));
        Assert.Null(Catalog.TitleOf("99-9999.99"));
    }
}
