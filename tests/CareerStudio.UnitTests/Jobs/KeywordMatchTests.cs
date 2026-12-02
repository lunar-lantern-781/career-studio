using CareerStudio.Modules.Jobs.BusinessObjects;
using CareerStudio.Modules.Jobs.DataObjects;
using CareerStudio.Modules.Profiles.BusinessObjects;
using CareerStudio.Modules.Resumes.BusinessObjects;

namespace CareerStudio.UnitTests.Jobs;

public class KeywordMatchTests
{
    private static readonly RuleBasedResumeExtractor Reader = TailoringSample.Reader;
    private static readonly RelatedSkills Related = RelatedSkills.Default;

    private static RequirementDto Req(string skill) => new(skill, "must", "missing", null, "");

    private static KeywordMatchDto Measure(IReadOnlyList<string> terms, ResumeContent? after = null) =>
        KeywordMatch.Measure(terms, TailoringSample.Resume(), after ?? TailoringSample.Resume(), TailoringSample.Profile, Reader, Related);

    [Fact]
    public void Terms_put_the_persons_keywords_first_and_list_each_skill_once()
    {
        var terms = KeywordMatch.Terms(["payments", " C# "], [Req("C#"), Req("Kafka"), Req("kafka"), Req("Mentoring")],
            "We use C# and Kafka. Experience mentoring engineers.", Reader, Related);

        Assert.Equal(["payments", "C#", "Kafka", "Mentoring"], terms);
    }

    [Fact]
    public void A_requirement_phrased_in_words_the_description_does_not_use_is_not_a_keyword()
    {
        var terms = KeywordMatch.Terms([], [Req("Performance optimization"), Req("JS"), Req("Payment API design")],
            "You will design payment APIs in JavaScript and improve processing performance.", Reader, Related);

        Assert.Equal(["JS"], terms); // named under an alias, so it counts; the other two are the analyser's own wording
    }

    [Fact]
    public void Without_an_analysis_terms_are_the_skills_the_description_names()
    {
        var terms = KeywordMatch.Terms([], null, "We need C# and SQL Server. Docker is a plus.", Reader, Related);

        Assert.Equal(["C#", "SQL Server", "Docker"], terms);
    }

    [Fact]
    public void A_term_is_covered_by_its_own_words_or_a_known_alias_but_not_inside_another_word()
    {
        var match = Measure(["C#", "payments ledger", "Java", "K8s", "Script", "Kafka", "Azure"]);

        Assert.Equal(
            ["C#:covered", "payments ledger:covered", "Java:covered", "K8s:covered", "Script:missing", "Kafka:missing", "Azure:missing"],
            match.Terms.Select(t => $"{t.Term}:{t.Status}"));
        Assert.Equal((57, 57), (match.Before, match.After));
        // Azure is in the profile, so it could truthfully be added; Kafka is not.
        Assert.True(match.Terms.Single(t => t.Term == "Azure").InProfile);
        Assert.False(match.Terms.Single(t => t.Term == "Kafka").InProfile);
    }

    [Fact]
    public void Java_is_not_covered_by_JavaScript()
    {
        var resume = TailoringSample.Resume();
        resume.Sections.Single(s => s.Type == SectionTypes.Experience).Entries[1].Bullets[0].Text = "Maintained order systems in JavaScript.";

        var match = KeywordMatch.Measure(["Java"], resume, resume, [], Reader, Related);

        Assert.Equal("missing", match.Terms[0].Status);
    }

    [Fact]
    public void Hidden_sections_do_not_count_and_no_terms_scores_zero()
    {
        var resume = TailoringSample.Resume();
        resume.Sections.Single(s => s.Type == SectionTypes.Skills).Visible = false;

        Assert.Equal("missing", KeywordMatch.Measure(["Docker"], resume, resume, [], Reader, Related).Terms[0].Status);
        Assert.Equal((0, 0), (Measure([]).Before, Measure([]).After));
    }

    [Fact]
    public void Skills_the_resume_lacks_are_proposed_and_those_outside_the_profile_only_as_suggestions()
    {
        // Profile: C#, SQL Server, Docker, Kubernetes, Azure. Resume lacks Azure and Kafka.
        var added = TailoringRules.ProposeSkills(["C#", "Kafka", "Azure"], TailoringSample.Resume(), TailoringSample.Profile, 4, Reader, Related);

        Assert.Equal(
            [("chg_4", ChangeTypes.AddSkill, "ent_sk", "Skills · Technologies", "", "Azure"), ("chg_5", ChangeTypes.SuggestSkill, "ent_sk", "Skills · Technologies", "", "Kafka")],
            added.Select(c => (c.Id, c.Type, c.EntryId, c.Where, c.Before, c.After)));
        Assert.Contains("tick it only if you have this skill", added[1].Reason);
    }

    [Fact]
    public void Only_things_a_skills_list_can_hold_are_suggested_and_without_their_version_numbers()
    {
        var suggested = TailoringRules.ProposeSkills(
            ["Angular 4.0/7.0", "Jasmine", "Technical degree", "Cloud certification", "Onshore leadership of offshore teams", "Customer-facing experience", "Micro frontends"],
            TailoringSample.Resume(), TailoringSample.Profile, 1, Reader, Related);

        Assert.Equal(["Angular", "Jasmine", "Micro frontends"], suggested.Select(c => c.After));
        Assert.All(suggested, c => Assert.Equal(ChangeTypes.SuggestSkill, c.Type));
    }

    [Fact]
    public void Nothing_is_proposed_without_a_skills_group()
    {
        var resume = TailoringSample.Resume();
        resume.Sections.RemoveAll(s => s.Type == SectionTypes.Skills);

        Assert.Empty(TailoringRules.ProposeSkills(["Azure"], resume, TailoringSample.Profile, 1, Reader, Related));
    }

    [Fact]
    public void Added_skills_go_on_the_end_after_a_reorder_of_the_same_group_and_raise_the_match()
    {
        var resume = TailoringSample.Resume();
        var reorder = TailoringSample.Enforce(TailoringSample.Reorder("ent_sk", "C#", "SQL Server", "Kubernetes", "Docker")).Changes;
        var add = TailoringRules.ProposeSkills(["Azure"], resume, TailoringSample.Profile, 2, Reader, Related);

        // Given in the "wrong" order on purpose: the add must still be applied after the reorder.
        var (content, applied) = TailoringRules.Apply(resume, add.Concat(reorder));

        Assert.Equal(2, applied);
        Assert.Equal(["C#", "SQL Server", "Kubernetes", "Docker", "Azure"], content.Sections.Single(s => s.Type == SectionTypes.Skills).Entries[0].Bullets.Select(b => b.Text));
        Assert.Equal(4, resume.Sections.Single(s => s.Type == SectionTypes.Skills).Entries[0].Bullets.Count); // the original is untouched

        var match = Measure(["C#", "Azure"], content);
        Assert.Equal((50, 100), (match.Before, match.After));
        Assert.Equal("added", match.Terms[1].Status);
    }

    [Fact]
    public void Keywords_and_notes_reach_the_agent_marked_as_the_persons_preferences()
    {
        var context = new TailoringContext(TailoringSample.Resume(), new AgentProfile(null, null, null, []), null, null, [])
        { Keywords = ["payments", "PCI DSS"], Notes = "Lead with the ledger work." };

        var input = TailoringAgent.UserInput(context, "Engineer", "Contoso", "A description.");

        Assert.Contains("Keywords the person wants covered where truthful: payments, PCI DSS", input);
        Assert.Contains("Lead with the ledger work.", input);
        Assert.DoesNotContain("Keywords", TailoringAgent.UserInput(context with { Keywords = [], Notes = null }, "Engineer", null, "A description."));
    }

    [Theory]
    [InlineData("Kubernetes 1.2/1.3", true)]            // a list of versions: the thing itself is named
    [InlineData("C# (6–8 years)", true)]                // an aside
    [InlineData("Payments processing", true)]           // not a known skill: each word is in the resume ("payments", "processing")
    [InlineData("Engineer mentoring", true)]            // endings do not matter ("engineers", "Mentored" / "Mentoring")
    [InlineData("Payments certification", false)]       // one word is not there
    [InlineData("Terraform 1.2/1.3", false)]
    [InlineData("Section 508", false)]                  // a number that is part of the name is not a version list
    public void Versions_asides_and_plain_phrases_are_matched_the_way_a_keyword_scan_would(string term, bool covered) =>
        Assert.Equal(covered, KeywordMatch.Covers(TailoringSample.Resume(), term, TailoringSample.Reader, RelatedSkills.Default));
}
