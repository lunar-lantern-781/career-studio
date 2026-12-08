using CareerStudio.Modules.Jobs.BusinessObjects;
using CareerStudio.Modules.Profiles.BusinessObjects;

namespace CareerStudio.UnitTests.Jobs;

public class JobAnalysisRulesTests
{
    private const string Description = "We need strong C# and Microsoft SQL Server skills.\nKubernetes is a plus. Experience with   Terraform helps.";
    private static readonly string[] Profile = ["C#", "SQL Server", "Mentoring"];

    private static CheckedAnalysis Enforce(RawAnalysis raw, string[]? profile = null) =>
        JobAnalysisRules.Enforce(raw, profile ?? Profile, Description, RelatedSkills.Default);

    private static RawAnalysis Raw(params RawRequirement[] requirements) => new RawAnalysis("Summary.", requirements, [], []);
    private static RawRequirement R(string? skill, string? importance, string? profileSkill, string? evidence) => new(skill, importance, profileSkill, evidence);

    [Fact]
    public void A_requirement_the_resume_for_the_job_states_is_met_even_when_the_profile_does_not_list_it()
    {
        var raw = Raw(R("C#", "must", "C#", ""), R("Kubernetes", "must", null, ""), R("Terraform", "must", null, ""));

        var result = JobAnalysisRules.Enforce(raw, Profile, Description, RelatedSkills.Default, inResume: skill => skill == "Kubernetes");

        Assert.Equal(
            [("C#", "have", "C#"), ("Kubernetes", "have", null), ("Terraform", "missing", null)],
            result.Requirements.Select(r => (r.Skill, r.Status, r.ProfileSkill)));
        Assert.Equal(67, result.MatchScore);
    }

    [Fact]
    public void A_requirement_is_met_only_when_the_profile_really_has_the_skill()
    {
        var result = Enforce(Raw(
            R("C#", "must", "C#", "strong C#"),
            R("Kubernetes", "nice", "Kubernetes", "Kubernetes is a plus"),   // the analyser claims it; the profile does not have it
            R("Terraform", "must", null, "")));

        Assert.Equal(
            [("C#", "have", "C#"), ("Kubernetes", "missing", null), ("Terraform", "missing", null)],
            result.Requirements.Select(r => (r.Skill, r.Status, r.ProfileSkill)));
    }

    [Fact]
    public void Aliases_count_and_the_persons_own_spelling_is_reported()
    {
        var result = Enforce(Raw(R("Microsoft SQL Server", "must", null, "")), ["MSSQL"]);
        Assert.Equal(("have", "MSSQL"), (result.Requirements[0].Status, result.Requirements[0].ProfileSkill));
    }

    [Fact]
    public void A_different_profile_skill_named_by_the_analyser_is_accepted_only_if_it_exists()
    {
        var result = Enforce(Raw(
            R("Coaching engineers", "must", "mentoring", ""),
            R("Public speaking", "must", "Presenting", "")));

        Assert.Equal(("have", "Mentoring"), (result.Requirements[0].Status, result.Requirements[0].ProfileSkill));
        Assert.Equal(("missing", null), (result.Requirements[1].Status, result.Requirements[1].ProfileSkill));
    }

    [Fact]
    public void Evidence_is_kept_only_when_the_description_contains_it()
    {
        var result = Enforce(Raw(
            R("C#", "must", null, "STRONG c#"),                              // case differs
            R("Terraform", "must", null, "Experience with Terraform helps"), // spacing differs
            R("Kubernetes", "nice", null, "Kubernetes experience is mandatory")));

        Assert.Equal(["STRONG c#", "Experience with Terraform helps", ""], result.Requirements.Select(r => r.Evidence));
    }

    [Theory]
    [InlineData("have,have", "must,must", 100)]
    [InlineData("missing,missing", "must,nice", 0)]
    [InlineData("have,missing", "must,nice", 67)]   // must-haves count double: 2 of 3
    [InlineData("missing,have", "must,nice", 33)]
    [InlineData("have,missing,missing,missing", "must,must,must,must", 25)]
    public void Score_is_the_weighted_share_of_requirements_met(string statuses, string importances, int expected)
    {
        var s = statuses.Split(',');
        var i = importances.Split(',');
        var requirements = s.Select((status, n) => new Modules.Jobs.DataObjects.RequirementDto($"S{n}", i[n], status, null, "")).ToList();
        Assert.Equal(expected, JobAnalysisRules.Score(requirements));
    }

    [Fact]
    public void Score_is_zero_with_no_requirements_and_is_never_taken_from_the_analyser()
    {
        Assert.Equal(0, Enforce(Raw()).MatchScore);
        // Pointing at a skill that is not in the profile never counts as met.
        Assert.Equal(0, Enforce(Raw(R("Terraform", "must", "Kubernetes", ""))).MatchScore);
    }

    [Fact]
    public void Unknown_importance_is_treated_as_required()
    {
        Assert.Equal("must", Enforce(Raw(R("Terraform", "critical!!", null, ""))).Requirements[0].Importance);
        Assert.Equal("nice", Enforce(Raw(R("Terraform", " NICE ", null, ""))).Requirements[0].Importance);
    }

    [Fact]
    public void Requirements_are_deduplicated_under_aliases_cleaned_and_capped()
    {
        var result = Enforce(Raw(
            R("SQL Server", "must", null, ""), R("MSSQL", "nice", null, ""), R("  ", "must", null, ""),
            R(new string('x', 81), "must", null, ""), R("Terra\u0000form \n", "must", null, "")));
        Assert.Equal(["SQL Server", "Terraform"], result.Requirements.Select(r => r.Skill));

        var many = Enumerable.Range(0, 60).Select(i => new RawRequirement($"Skill {i}", "must", null, "")).ToArray();
        Assert.Equal(JobAnalysisRules.MaxRequirements, Enforce(Raw(many)).Requirements.Count);
    }

    [Fact]
    public void Strengths_must_be_profile_skills_and_keywords_are_tidied()
    {
        var raw = new RawAnalysis(
            new string('s', 900), [],
            ["c#", "Kubernetes", "MSSQL", "C#", null, " "],
            ["APIs", "apis", "  ", null, new string('k', 61), "cloud"]);
        var result = Enforce(raw);

        Assert.Equal(["C#", "SQL Server"], result.StrengthsToLead);
        Assert.Equal(["APIs", "cloud"], result.Keywords);
        Assert.Equal(JobAnalysisRules.MaxSummary + 1, result.Summary.Length);
    }
}

public class BasicJobAnalyzerTests
{
    private static readonly BasicJobAnalyzer Analyzer = new(new RuleBasedResumeExtractor(RoleCatalog.Default, RelatedSkills.Default));

    private static CheckedAnalysis Analyze(string description, params (string, bool)[] profile)
    {
        var raw = Analyzer.Analyze(description, profile, RelatedSkills.Default);
        return JobAnalysisRules.Enforce(raw, profile.Select(p => p.Item1).ToList(), description, RelatedSkills.Default);
    }

    [Fact]
    public void Finds_named_skills_and_compares_them_with_the_profile()
    {
        var result = Analyze(
            "Senior Backend Engineer\nRequirements: C#, ASP.NET Core and SQL Server.\nNice to have: Kubernetes, Terraform.",
            ("C#", false), ("Microsoft SQL Server", true), ("Kubernetes", false));

        Assert.Equal(
            [("C#", "must", "have"), ("ASP.NET Core", "must", "missing"), ("SQL Server", "must", "have"), ("Kubernetes", "nice", "have"), ("Terraform", "nice", "missing")],
            result.Requirements.Select(r => (r.Skill, r.Importance, r.Status)));
        Assert.Equal("Microsoft SQL Server", result.Requirements[2].ProfileSkill);
        Assert.Equal(63, result.MatchScore); // (2+2+1) of (2+2+2+1+1)
        Assert.Equal(["Microsoft SQL Server", "C#", "Kubernetes"], result.StrengthsToLead); // top strength first
        Assert.Contains("names 5 recognised skills; 3 are in your profile", result.Summary);
        Assert.All(result.Requirements, r => Assert.NotEqual("", r.Evidence));
    }

    [Fact]
    public void Everything_under_a_preferred_heading_is_optional()
    {
        var result = Analyze("Must have:\nDocker and React\n\nPreferred qualifications\nGraphQL\nKubernetes", ("Docker", false));
        Assert.Equal(
            [("Docker", "must"), ("React", "must"), ("GraphQL", "nice"), ("Kubernetes", "nice")],
            result.Requirements.Select(r => (r.Skill, r.Importance)));
    }

    [Fact]
    public void A_description_with_no_recognised_skills_says_so()
    {
        var result = Analyze("We are looking for a friendly person who enjoys gardening and long walks.", ("C#", true));
        Assert.Empty(result.Requirements);
        Assert.Equal(0, result.MatchScore);
        Assert.Contains("No skills", result.Summary);
    }
}
