using CareerStudio.Modules.Profiles.BusinessObjects;
using CareerStudio.Modules.Profiles.DataObjects;

namespace CareerStudio.UnitTests.Profiles;

public class ProfileRulesTests
{
    private static SaveProfileSkill Skill(string? name, string? level = null, int? years = null, bool top = false,
        string? kind = null, string? source = null, string? group = null) =>
        new(null, name, kind, group, level, years, top, source);

    private static SaveProfileRequest Request(params SaveProfileSkill[] skills) => new(null, null, null, [.. skills]);

    private static IReadOnlyDictionary<string, string[]> Errors(SaveProfileRequest request) =>
        ProfileRules.Validate(ProfileRules.Normalize(request)).ToDictionary();

    [Fact]
    public void Normalize_trims_collapses_spaces_and_applies_defaults()
    {
        var n = ProfileRules.Normalize(new SaveProfileRequest("  Senior   .NET\tDeveloper ", " 15-1252.00 ", " SENIOR ",
            [Skill("  C#  ", level: " Expert "), Skill("React\r\nNative", group: "   ")]));

        Assert.Equal("Senior .NET Developer", n.TargetRole);
        Assert.Equal("15-1252.00", n.RoleCode);
        Assert.Equal("senior", n.Seniority);
        Assert.Equal(("C#", "expert", "technology", "manual"), (n.Skills![0].Name, n.Skills[0].Level, n.Skills[0].Kind, n.Skills[0].Source));
        Assert.Equal("React Native", n.Skills[1].Name);
        Assert.Equal("intermediate", n.Skills[1].Level);
        Assert.Null(n.Skills[1].Group);
    }

    [Fact]
    public void Normalize_turns_blank_optional_values_into_null_and_missing_skills_into_an_empty_list()
    {
        var n = ProfileRules.Normalize(new SaveProfileRequest("   ", "", " ", null));
        Assert.Null(n.TargetRole);
        Assert.Null(n.RoleCode);
        Assert.Null(n.Seniority);
        Assert.Empty(n.Skills!);
    }

    [Fact]
    public void A_typical_profile_is_valid()
    {
        var errors = Errors(new SaveProfileRequest("Software Developer", "15-1252.00", "senior",
            [Skill("C#", "expert", 12, top: true, source: "role"), Skill("Mentoring", "advanced", kind: "professional"), Skill("Finance", kind: "knowledge", years: 0)]));
        Assert.Empty(errors);
    }

    [Fact]
    public void Empty_names_are_rejected_with_the_skill_path()
    {
        var errors = Errors(Request(Skill("C#"), Skill("   ")));
        Assert.Equal(["skills[1].name"], errors.Keys);
    }

    [Fact]
    public void Duplicate_names_are_rejected_ignoring_case_and_spacing()
    {
        var errors = Errors(Request(Skill("TypeScript"), Skill("  typescript ")));
        Assert.Contains("more than once", errors["skills[1].name"][0]);
    }

    [Theory]
    [InlineData(80, true)]
    [InlineData(81, false)]
    public void Skill_name_length_limit(int length, bool valid)
    {
        var errors = Errors(Request(Skill(new string('x', length))));
        Assert.Equal(valid, errors.Count == 0);
    }

    [Theory]
    [InlineData(-1, false)]
    [InlineData(0, true)]
    [InlineData(60, true)]
    [InlineData(61, false)]
    public void Years_must_be_in_range(int years, bool valid)
    {
        var errors = Errors(Request(Skill("C#", years: years)));
        Assert.Equal(valid, !errors.ContainsKey("skills[0].years"));
    }

    [Fact]
    public void Unknown_level_kind_source_and_seniority_are_rejected()
    {
        var errors = Errors(new SaveProfileRequest(null, null, "wizard", [Skill("C#", level: "guru", kind: "magic", source: "rumour")]));
        Assert.Equal(["seniority", "skills[0].kind", "skills[0].level", "skills[0].source"], errors.Keys.Order());
    }

    [Fact]
    public void At_most_ten_top_strengths()
    {
        var ten = Enumerable.Range(0, 10).Select(i => Skill($"S{i}", top: true)).ToArray();
        Assert.Empty(Errors(Request(ten)));
        var errors = Errors(Request([.. ten, Skill("S10", top: true)]));
        Assert.Contains("top strengths", errors["skills"][0]);
    }

    [Fact]
    public void At_most_two_hundred_skills()
    {
        Assert.Empty(Errors(Request([.. Enumerable.Range(0, 200).Select(i => Skill($"S{i}"))])));
        Assert.True(Errors(Request([.. Enumerable.Range(0, 201).Select(i => Skill($"S{i}"))])).ContainsKey("skills"));
    }

    [Fact]
    public void Target_role_length_limit()
    {
        Assert.Empty(Errors(new SaveProfileRequest(new string('r', 200), null, null, [])));
        Assert.True(Errors(new SaveProfileRequest(new string('r', 201), null, null, [])).ContainsKey("targetRole"));
    }

    [Fact]
    public void Control_characters_are_removed_from_names()
    {
        var n = ProfileRules.Normalize(Request(Skill("C\u0000#\u0007")));
        Assert.Equal("C#", n.Skills![0].Name);
    }

    [Fact]
    public void Name_current_position_and_client_are_tidied_and_limited()
    {
        var n = ProfileRules.Normalize(new SaveProfileRequest(null, null, null, [])
        {
            FullName = "  Avery \t Example ", CurrentTitle = "Senior\r\nEngineer", CurrentClient = "   ",
        });
        Assert.Equal("Avery Example", n.FullName);
        Assert.Equal("Senior Engineer", n.CurrentTitle);
        Assert.Null(n.CurrentClient);

        var long200 = new string('n', 200);
        Assert.Empty(Errors(new SaveProfileRequest(null, null, null, []) { FullName = long200, CurrentTitle = long200, CurrentClient = long200 }));
        var errors = Errors(new SaveProfileRequest(null, null, null, []) { FullName = long200 + "x", CurrentTitle = long200 + "x", CurrentClient = long200 + "x" });
        Assert.Equal(["currentClient", "currentTitle", "fullName"], errors.Keys.Order());
    }
}
