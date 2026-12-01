using CareerStudio.Modules.Profiles.BusinessObjects;

namespace CareerStudio.UnitTests.Profiles;

public class RelatedSkillsTests
{
    private static readonly RelatedSkills Map = RelatedSkills.Default;

    private static string[] Names(params string[] have) => Map.Suggest(have).Select(s => s.Name).ToArray();

    [Fact]
    public void Asp_net_suggests_entity_framework_and_its_usual_companions()
    {
        var names = Names("ASP.NET");
        Assert.Equal("C#", names[0]);
        Assert.Contains("Entity Framework", names);
        Assert.Contains("LINQ", names);
        Assert.Contains("SQL Server", names);
    }

    [Theory]
    [InlineData("Microsoft ASP.NET")]          // O*NET wording
    [InlineData("  asp.net  ")]
    [InlineData("ASP.NET MVC")]
    public void Aliases_case_and_spacing_find_the_same_entry(string name)
    {
        Assert.Equal(Names("ASP.NET"), Names(name));
    }

    [Theory]
    [InlineData("Amazon Web Services AWS software", "Amazon S3")]
    [InlineData("Oracle Java", "Spring Boot")]
    [InlineData("Structured query language SQL", "Database Design")]
    [InlineData("React", "Redux")]
    public void Catalogue_names_from_the_role_picker_are_understood(string have, string expected)
    {
        Assert.Contains(expected, Names(have));
    }

    [Fact]
    public void Skills_already_held_are_left_out_even_under_another_name()
    {
        var names = Names("ASP.NET", "C Sharp", "Microsoft SQL Server", "linq");
        Assert.DoesNotContain("C#", names);
        Assert.DoesNotContain("SQL Server", names);
        Assert.DoesNotContain("LINQ", names);
        Assert.Contains("Entity Framework", names);
    }

    [Fact]
    public void A_skill_suggested_by_several_held_skills_ranks_first_and_says_why()
    {
        var suggestions = Map.Suggest(["React", "Node.js", "Angular"]);
        Assert.Equal("TypeScript", suggestions[0].Name);
        Assert.Equal(["React", "Node.js", "Angular"], suggestions[0].Because);
        Assert.Equal("technology", suggestions[0].Kind);
    }

    [Fact]
    public void Each_suggestion_appears_once_and_the_list_is_capped()
    {
        var names = Names("ASP.NET", "ASP.NET Core", "C#", "Java", "Python", "React", "AWS", "Azure", "Docker");
        Assert.Equal(RelatedSkills.MaxSuggestions, names.Length);
        Assert.Equal(names.Length, names.Select(Map.Canonical).Distinct().Count());
    }

    [Fact]
    public void Unknown_blank_and_missing_names_give_nothing_and_do_not_fail()
    {
        Assert.Empty(Map.Suggest(["Underwater basket weaving", "", "   ", null]));
        Assert.Empty(Map.Suggest([]));
    }

    [Fact]
    public void Repeating_a_skill_does_not_inflate_its_suggestions()
    {
        var once = Map.Suggest(["React"]);
        var twice = Map.Suggest(["React", "react", "ReactJS"]);
        Assert.Equal(once.Select(s => s.Name), twice.Select(s => s.Name));
        Assert.All(twice, s => Assert.Single(s.Because));
    }

    [Fact]
    public void Data_file_is_consistent()
    {
        Assert.True(Map.EntryCount >= 90, $"only {Map.EntryCount} entries");
        foreach (var (display, related) in Map.Entries)
        {
            Assert.InRange(display.Length, 1, ProfileLimits.MaxSkillName);
            Assert.NotEmpty(related);
            Assert.All(related, r => Assert.InRange(r.Length, 1, ProfileLimits.MaxSkillName));
            Assert.DoesNotContain(Map.Canonical(display), related.Select(Map.Canonical)); // never suggests itself
            Assert.Equal(related.Count, related.Select(Map.Canonical).Distinct().Count());  // no repeats under aliases
        }
    }
}
