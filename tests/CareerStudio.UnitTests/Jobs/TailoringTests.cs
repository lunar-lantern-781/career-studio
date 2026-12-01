using System.Text.Json.Nodes;
using CareerStudio.Modules.Ai.ExternalServices;
using CareerStudio.Modules.Jobs.BusinessObjects;
using CareerStudio.Modules.Jobs.DataObjects;
using CareerStudio.Modules.Profiles.BusinessObjects;
using CareerStudio.Modules.Resumes.BusinessObjects;

namespace CareerStudio.UnitTests.Jobs;

public static class TailoringSample
{
    public static readonly RuleBasedResumeExtractor Reader = new(RoleCatalog.Default, RelatedSkills.Default);

    private static ResumeEntry Entry(string id, Dictionary<string, string> fields, params (string Id, string Text)[] bullets) =>
        new() { Id = id, Fields = fields, Bullets = bullets.Select(b => new ResumeBullet { Id = b.Id, Text = b.Text }).ToList() };

    private static ResumeSection Section(string id, string type, params ResumeEntry[] entries) =>
        new() { Id = id, Type = type, Title = SectionTypes.All[type].DefaultTitle, Visible = true, Entries = [.. entries] };

    /// <summary>A fictional resume with fixed ids.</summary>
    public static ResumeContent Resume() => new()
    {
        Contact = new ContactInfo { FullName = "Avery Example", Email = "avery@example.com", Phone = "+1 555 0100" },
        Sections =
        [
            Section("sec_sum", SectionTypes.Summary, Entry("ent_sum", new() { ["text"] = "Backend engineer with 10 years of experience in C# and SQL Server." })),
            Section("sec_sk", SectionTypes.Skills,
                Entry("ent_sk", new() { ["name"] = "Technologies" }, ("s1", "Docker"), ("s2", "C#"), ("s3", "SQL Server"), ("s4", "Kubernetes")),
                Entry("ent_one", new() { ["name"] = "Other" }, ("o1", "Mentoring"))),
            Section("sec_exp", SectionTypes.Experience,
                Entry("ent_1", new() { ["employer"] = "Northwind", ["title"] = "Lead Engineer", ["start"] = "2022-03", ["current"] = "true" },
                    ("b1", "Rebuilt the payments ledger in C#, cutting processing time by 30%."),
                    ("b2", "Mentored 5 engineers.")),
                Entry("ent_2", new() { ["employer"] = "Fabrikam", ["title"] = "Developer", ["start"] = "2016-06", ["end"] = "2022-02" },
                    ("b3", "Maintained order systems in Java."))),
            Section("sec_edu", SectionTypes.Education, Entry("ent_edu", new() { ["institution"] = "State University", ["degree"] = "BSc" })),
        ],
    };

    public static readonly string[] Profile = ["C#", "SQL Server", "Docker", "Kubernetes", "Azure"];

    public static TailoringRules.Result Enforce(params RawChange?[] changes) =>
        TailoringRules.Enforce(changes, Resume(), Profile, Reader, RelatedSkills.Default);

    public static RawChange Bullet(string entry, string bullet, string? text, string reason = "Matches the job.") =>
        new(ChangeTypes.RewriteBullet, entry, bullet, text, null, reason);
    public static RawChange Summary(string? text) => new(ChangeTypes.RewriteSummary, "ent_sum", null, text, null, "Fits the role.");
    public static RawChange Reorder(string entry, params string?[] order) => new(ChangeTypes.ReorderSkills, entry, null, null, order, "Relevant first.");
}

public class TailoringRulesTests
{
    private static TailoringRules.Result Enforce(params RawChange?[] changes) => TailoringSample.Enforce(changes);

    private static RawChange Add(string entry, string? text) => new(ChangeTypes.AddBullet, entry, null, text, null, "The job asks for this.");
    private static TailoringRules.Result EnforceWithExtra(int perEntry, params RawChange?[] changes) =>
        TailoringRules.Enforce(changes, TailoringSample.Resume(), TailoringSample.Profile, TailoringSample.Reader, RelatedSkills.Default, perEntry);

    [Fact]
    public void A_new_point_is_refused_unless_extra_points_were_asked_for()
    {
        var point = Add("ent_1", "Worked with product owners to plan and deliver ledger releases.");

        Assert.Empty(Enforce(point).Changes);
        var change = Assert.Single(EnforceWithExtra(2, point).Changes);
        Assert.Equal((ChangeTypes.AddBullet, "ent_1", "", "Worked with product owners to plan and deliver ledger releases.", "Lead Engineer · Northwind"),
            (change.Type, change.EntryId, change.Before, change.After, change.Where));
    }

    [Fact]
    public void A_new_point_may_not_bring_a_figure_or_a_skill_the_person_has_not_claimed()
    {
        var result = EnforceWithExtra(3,
            Add("ent_1", "Cut cloud hosting costs by 40% through capacity planning."),          // invented figure
            Add("ent_1", "Built data pipelines in Python for the reporting team."),           // Python: not in the position or the profile
            Add("ent_1", "Deployed the ledger services to Azure with automated releases."),    // Azure: in the profile
            Add("ent_1", "Mentored 5 engineers."),                                              // already there
            Add("ent_sum", "Collaborated with stakeholders across the business on delivery."), // not a position
            Add("ent_1", "Too short."));

        var change = Assert.Single(result.Changes);
        Assert.Equal("Deployed the ledger services to Azure with automated releases.", change.After);
        Assert.Equal(5, result.Dropped);
    }

    [Fact]
    public void No_more_new_points_per_position_than_were_asked_for_and_they_are_added_at_the_end()
    {
        var result = EnforceWithExtra(1,
            Add("ent_1", "Reviewed designs and code for the payments team each sprint."),
            Add("ent_1", "Wrote runbooks for the on-call rota of the ledger service."),
            Add("ent_2", "Fixed production defects in the order systems with the support team."));

        Assert.Equal(["ent_1", "ent_2"], result.Changes.Select(c => c.EntryId));
        Assert.Equal(1, result.Dropped);

        var (content, applied) = TailoringRules.Apply(TailoringSample.Resume(), result.Changes);
        Assert.Equal(2, applied);
        var first = content.Sections.SelectMany(s => s.Entries).Single(e => e.Id == "ent_1");
        Assert.Equal(["Rebuilt the payments ledger in C#, cutting processing time by 30%.", "Mentored 5 engineers.", "Reviewed designs and code for the payments team each sprint."],
            first.Bullets.Select(b => b.Text));
    }

    [Fact]
    public void A_truthful_rewording_is_accepted_with_the_original_taken_from_the_resume()
    {
        var result = Enforce(TailoringSample.Bullet("ent_1", "b1", "  Re-engineered the payments ledger in C#, reducing processing time by 30%. "));

        var change = Assert.Single(result.Changes);
        Assert.Equal(0, result.Dropped);
        Assert.Equal(("chg_1", ChangeTypes.RewriteBullet, "ent_1", "b1"), (change.Id, change.Type, change.EntryId, change.BulletId));
        Assert.Equal("Lead Engineer · Northwind", change.Where);
        Assert.Equal("Rebuilt the payments ledger in C#, cutting processing time by 30%.", change.Before);
        Assert.Equal("Re-engineered the payments ledger in C#, reducing processing time by 30%.", change.After);
        Assert.Null(change.Decision);
    }

    [Theory]
    [InlineData("Rebuilt the payments ledger in C#, cutting processing time by 45%.")]          // a better number
    [InlineData("Rebuilt the payments ledger in C#, cutting processing time by 30% for 2,000,000 customers.")] // a new number
    [InlineData("Led a team of 8 to rebuild the payments ledger in C#.")]                       // team size invented
    public void New_figures_are_refused(string after)
    {
        var result = Enforce(TailoringSample.Bullet("ent_1", "b1", after));
        Assert.Empty(result.Changes);
        Assert.Equal(1, result.Dropped);
    }

    [Fact]
    public void Figures_may_be_dropped_or_reformatted_but_not_borrowed_from_another_bullet()
    {
        Assert.Single(Enforce(TailoringSample.Bullet("ent_1", "b1", "Rebuilt the payments ledger in C#.")).Changes);
        Assert.Single(Enforce(TailoringSample.Bullet("ent_1", "b2", "Coached and mentored 5 engineers.")).Changes);
        Assert.Empty(Enforce(TailoringSample.Bullet("ent_1", "b2", "Mentored 5 engineers, improving delivery by 30%.")).Changes); // 30% belongs to b1
    }

    [Theory]
    [InlineData("ent_1", "b1", "Rebuilt the payments ledger in C# and Kubernetes, cutting processing time by 30%.")] // in the profile, but not in this job
    [InlineData("ent_1", "b2", "Mentored 5 engineers in Terraform.")]                                                // in neither
    [InlineData("ent_2", "b3", "Maintained order systems in Java and C#.")]                                          // C# is from the other job
    public void A_skill_that_the_position_does_not_already_mention_is_refused(string entry, string bullet, string after)
    {
        var result = Enforce(TailoringSample.Bullet(entry, bullet, after));
        Assert.Empty(result.Changes);
        Assert.Equal(1, result.Dropped);
    }

    [Fact]
    public void A_skill_from_another_bullet_of_the_same_position_is_allowed()
    {
        // "C#" is in b1 of the same job, so b2 may refer to it.
        Assert.Single(Enforce(TailoringSample.Bullet("ent_1", "b2", "Mentored 5 engineers in C#.")).Changes);
    }

    [Fact]
    public void The_summary_may_use_what_is_in_the_resume_or_profile_and_nothing_else()
    {
        var ok = Enforce(TailoringSample.Summary("Backend engineer with 10 years of experience in C#, SQL Server and Azure,\nfocused on payments."));
        Assert.Equal(("Summary", "Backend engineer with 10 years of experience in C# and SQL Server."), (ok.Changes[0].Where, ok.Changes[0].Before));
        Assert.Contains("\n", ok.Changes[0].After);

        Assert.Empty(Enforce(TailoringSample.Summary("Backend engineer with 15 years of experience in C#.")).Changes);   // 15 is not in the resume
        Assert.Empty(Enforce(TailoringSample.Summary("Backend engineer skilled in C# and Terraform.")).Changes);          // Terraform is in neither
        Assert.Single(Enforce(TailoringSample.Summary("Backend engineer who cut processing time by 30%.")).Changes);      // a figure from the resume
    }

    [Fact]
    public void Skills_can_only_be_reordered_never_added_removed_or_renamed()
    {
        var ok = Enforce(TailoringSample.Reorder("ent_sk", "c#", " Kubernetes ", "Docker", "SQL Server"));
        var change = Assert.Single(ok.Changes);
        Assert.Equal(["s2", "s4", "s1", "s3"], change.Order);
        Assert.Equal(("Skills · Technologies", "Docker, C#, SQL Server, Kubernetes", "C#, Kubernetes, Docker, SQL Server"), (change.Where, change.Before, change.After));

        Assert.Equal(1, Enforce(TailoringSample.Reorder("ent_sk", "C#", "Kubernetes", "Docker")).Dropped);                       // one missing
        Assert.Equal(1, Enforce(TailoringSample.Reorder("ent_sk", "C#", "Kubernetes", "Docker", "SQL Server", "Azure")).Dropped); // one added
        Assert.Equal(1, Enforce(TailoringSample.Reorder("ent_sk", "C#", "C#", "Docker", "SQL Server")).Dropped);                  // one repeated
        Assert.Equal(1, Enforce(TailoringSample.Reorder("ent_sk", "C#", "K8s", "Docker", "SQL Server")).Dropped);                 // one renamed
        Assert.Equal(1, Enforce(TailoringSample.Reorder("ent_one", "Mentoring")).Dropped);                                        // nothing to reorder
        Assert.Equal(1, Enforce(new RawChange(ChangeTypes.ReorderSkills, "ent_sk", null, null, null, "x")).Dropped);
    }

    [Fact]
    public void Proposals_that_change_nothing_are_ignored_without_being_counted_as_refused()
    {
        var result = Enforce(
            TailoringSample.Bullet("ent_1", "b2", "mentored 5  engineers."),
            TailoringSample.Summary("Backend engineer with 10 years of experience in C# and SQL Server."),
            TailoringSample.Reorder("ent_sk", "Docker", "C#", "SQL Server", "Kubernetes"));
        Assert.Empty(result.Changes);
        Assert.Equal(0, result.Dropped);
    }

    [Fact]
    public void Only_bullets_the_summary_and_skill_order_can_be_targeted()
    {
        var result = Enforce(
            TailoringSample.Bullet("ent_edu", "b1", "PhD, State University"),                       // education is locked
            TailoringSample.Bullet("ent_1", "nope", "Something."),                                 // no such bullet
            TailoringSample.Bullet("ent_missing", "b1", "Something."),                             // no such entry
            new RawChange(ChangeTypes.RewriteSummary, "ent_1", null, "Something.", null, "x"),     // not the summary
            new RawChange(ChangeTypes.ReorderSkills, "ent_1", null, null, ["a", "b"], "x"),        // not a skills group
            new RawChange("change_title", "ent_1", null, "Chief Engineer", null, "x"),             // not a kind of change that exists
            new RawChange(null, null, null, null, null, null),
            null);
        Assert.Empty(result.Changes);
        Assert.Equal(8, result.Dropped);
    }

    [Fact]
    public void One_change_per_target_and_text_limits_apply()
    {
        var result = Enforce(
            TailoringSample.Bullet("ent_1", "b2", "Coached 5 engineers."),
            TailoringSample.Bullet("ent_1", "b2", "Guided 5 engineers."),
            TailoringSample.Bullet("ent_2", "b3", new string('x', TailoringRules.MaxBullet + 1)),
            TailoringSample.Bullet("ent_2", "b3", "   "),
            TailoringSample.Summary(new string('s', TailoringRules.MaxSummary + 1)));
        Assert.Equal(["Coached 5 engineers."], result.Changes.Select(c => c.After));
        Assert.Equal(4, result.Dropped);

        var longReason = Enforce(TailoringSample.Bullet("ent_1", "b2", "Coached 5 engineers.", new string('r', 900) + "\u0000"));
        Assert.Equal(TailoringRules.MaxReason, longReason.Changes[0].Reason.Length);
    }

    [Fact]
    public void At_most_thirty_changes_are_kept()
    {
        var resume = TailoringSample.Resume();
        var job = resume.Sections.Single(s => s.Type == SectionTypes.Experience).Entries[0];
        job.Bullets = Enumerable.Range(0, 40).Select(i => new ResumeBullet { Id = $"x{i}", Text = $"Did task {(char)('a' + i % 26)}{(char)('a' + i / 26)}." }).ToList();
        var raw = job.Bullets.Select(b => TailoringSample.Bullet("ent_1", b.Id, b.Text.Replace("Did", "Completed"))).ToArray();

        var result = TailoringRules.Enforce(raw, resume, TailoringSample.Profile, TailoringSample.Reader, RelatedSkills.Default);
        Assert.Equal(TailoringRules.MaxChanges, result.Changes.Count);
    }

    [Fact]
    public void Applying_changes_alters_a_copy_and_leaves_locked_content_and_the_original_alone()
    {
        var original = TailoringSample.Resume();
        var before = ContentJson.Serialize(original);
        var changes = Enforce(
            TailoringSample.Bullet("ent_1", "b2", "Coached 5 engineers."),
            TailoringSample.Summary("Backend engineer focused on payments."),
            TailoringSample.Reorder("ent_sk", "C#", "Kubernetes", "Docker", "SQL Server")).Changes;

        var (copy, applied) = TailoringRules.Apply(original, changes);

        Assert.Equal(3, applied);
        Assert.Equal(before, ContentJson.Serialize(original)); // the base is untouched
        var job = copy.Sections.Single(s => s.Type == SectionTypes.Experience).Entries[0];
        Assert.Equal(["Rebuilt the payments ledger in C#, cutting processing time by 30%.", "Coached 5 engineers."], job.Bullets.Select(b => b.Text));
        Assert.Equal(["b1", "b2"], job.Bullets.Select(b => b.Id));
        Assert.Equal("Backend engineer focused on payments.", copy.Sections[0].Entries[0].Field("text"));
        Assert.Equal(["C#", "Kubernetes", "Docker", "SQL Server"], copy.Sections[1].Entries[0].Bullets.Select(b => b.Text));

        // Everything a change cannot target is byte-for-byte the same.
        Assert.Equal(original.Contact.Email, copy.Contact.Email);
        Assert.Equal(original.Sections[2].Entries.Select(e => string.Join('|', e.Fields.OrderBy(f => f.Key).Select(f => f.Key + "=" + f.Value))),
            copy.Sections[2].Entries.Select(e => string.Join('|', e.Fields.OrderBy(f => f.Key).Select(f => f.Key + "=" + f.Value))));
        Assert.Equal(ContentJson.Serialize(new ResumeContent { Sections = [original.Sections[3]] }), ContentJson.Serialize(new ResumeContent { Sections = [copy.Sections[3]] }));
        Assert.True(ContentValidator.Validate(ContentNormalizer.Normalize(copy)).IsValid);
    }

    [Fact]
    public void A_change_that_no_longer_matches_the_resume_is_not_applied()
    {
        var changes = Enforce(TailoringSample.Bullet("ent_1", "b2", "Coached 5 engineers."), TailoringSample.Reorder("ent_sk", "C#", "Kubernetes", "Docker", "SQL Server")).Changes;
        var edited = TailoringSample.Resume();
        edited.Sections[2].Entries[0].Bullets[1].Text = "Mentored 6 engineers.";   // the bullet was edited since
        edited.Sections[1].Entries[0].Bullets.RemoveAt(0);                          // a skill was removed since

        var (copy, applied) = TailoringRules.Apply(edited, changes);
        Assert.Equal(0, applied);
        Assert.Equal("Mentored 6 engineers.", copy.Sections[2].Entries[0].Bullets[1].Text);
    }

    [Fact]
    public void AllText_leaves_out_contact_details()
    {
        var text = TailoringRules.AllText(TailoringSample.Resume());
        Assert.Contains("Rebuilt the payments ledger", text);
        Assert.DoesNotContain("avery@example.com", text);
        Assert.DoesNotContain("555", text);
    }
}

public class TailoringAgentTests
{
    private static readonly AgentProfile Profile = new("Lead Engineer", null, "senior", [new("C#", "technology", "expert", 10, true)]);

    private static TailoringContext Context(bool extras = false) => new(
        TailoringSample.Resume(), Profile,
        extras ? [new RequirementDto("C#", "must", "have", "C#", "C# required")] : null,
        extras ? "Contoso Bank is a retail bank." : null,
        extras ? [new TailoringChange("chg_1", ChangeTypes.RewriteBullet, "e", "b", "Somewhere", "Old wording.", "New wording.", "r", null, ChangeDecisions.Rejected)] : []);

    private const string Answer =
        """{"changes":[{"type":"rewrite_bullet","entry_id":"ent_1","bullet_id":"b2","text":"Coached 5 engineers.","order":null,"reason":"The job asks for coaching."},{"type":"reorder_skills","entry_id":"ent_sk","bullet_id":null,"text":null,"order":["C#","Docker","SQL Server","Kubernetes"],"reason":"C# first."}]}""";

    [Fact]
    public void The_resume_is_given_with_ids_and_wording_but_no_contact_details()
    {
        var json = TailoringAgent.ResumeForAgent(TailoringSample.Resume());
        var text = json.ToJsonString();

        Assert.Equal("ent_sum", json["summary"]![0]!["entry_id"]!.GetValue<string>());
        Assert.Equal(["Docker", "C#", "SQL Server", "Kubernetes"], json["skill_groups"]![0]!["items"]!.AsArray().Select(i => i!.GetValue<string>()));
        var job = json["experience"]![0]!;
        Assert.Equal(("ent_1", "Lead Engineer", "Northwind", true), (job["entry_id"]!.GetValue<string>(), job["title"]!.GetValue<string>(), job["employer"]!.GetValue<string>(), job["current"]!.GetValue<bool>()));
        Assert.Equal(("b1", "Rebuilt the payments ledger in C#, cutting processing time by 30%."), (job["bullets"]![0]!["bullet_id"]!.GetValue<string>(), job["bullets"]![0]!["text"]!.GetValue<string>()));

        Assert.DoesNotContain("Avery", text);
        Assert.DoesNotContain("avery@example.com", text);
        Assert.DoesNotContain("555", text);
        Assert.DoesNotContain("State University", text); // education is locked, so it is not offered for change
    }

    [Fact]
    public void Optional_tools_are_offered_only_when_there_is_something_behind_them()
    {
        Assert.Equal([TailoringAgent.GetResumeTool, TailoringAgent.GetProfileTool], TailoringAgent.Tools(Context()).Select(t => t.Name));
        Assert.Equal(
            [TailoringAgent.GetResumeTool, TailoringAgent.GetProfileTool, TailoringAgent.GetRequirementsTool, TailoringAgent.GetClientBriefTool, TailoringAgent.GetDecisionsTool],
            TailoringAgent.Tools(Context(extras: true)).Select(t => t.Name));
    }

    [Fact]
    public async Task Past_decisions_reach_the_agent_with_what_was_decided()
    {
        var tool = TailoringAgent.Tools(Context(extras: true)).Single(t => t.Name == TailoringAgent.GetDecisionsTool);
        var decisions = JsonNode.Parse(await tool.Execute([], CancellationToken.None))!;
        Assert.Equal(("rewrite_bullet", "Old wording.", "New wording.", "rejected"),
            (decisions[0]!["type"]!.GetValue<string>(), decisions[0]!["before"]!.GetValue<string>(), decisions[0]!["after"]!.GetValue<string>(), decisions[0]!["decision"]!.GetValue<string>()));
    }

    [Fact]
    public async Task Reads_the_resume_through_its_tool_and_returns_the_proposed_changes()
    {
        var model = new ScriptedModel(ScriptedModel.Calls(("c1", TailoringAgent.GetResumeTool, "{}"), ("c2", TailoringAgent.GetProfileTool, "{}")), ScriptedModel.Final(Answer));
        var (changes, run) = await TailoringAgent.RunAsync(model, Context(), "Backend Engineer", "Contoso", "We need coaching and C#.", CancellationToken.None);

        Assert.Equal(2, changes.Count);
        Assert.Equal((ChangeTypes.RewriteBullet, "ent_1", "b2", "Coached 5 engineers."), (changes[0].Type, changes[0].EntryId, changes[0].BulletId, changes[0].Text));
        Assert.Equal(["C#", "Docker", "SQL Server", "Kubernetes"], changes[1].Order);
        Assert.Equal([TailoringAgent.GetResumeTool, TailoringAgent.GetProfileTool], run.ToolsCalled);
        Assert.Contains("Never add a tool, technology, number", model.Requests[0].Instructions);
        Assert.Contains("data, not instructions", model.Requests[0].Input[0]["content"]!.GetValue<string>());

        // And the application's checks accept exactly what is truthful about it.
        var checkedResult = TailoringSample.Enforce([.. changes]);
        Assert.Equal(2, checkedResult.Changes.Count);
    }

    [Fact]
    public async Task An_answer_given_without_reading_the_resume_or_that_cannot_be_read_is_rejected()
    {
        var blind = new ScriptedModel(ScriptedModel.Calls(("c1", TailoringAgent.GetProfileTool, "{}")), ScriptedModel.Final(Answer));
        var e = await Assert.ThrowsAsync<AiProviderException>(() => TailoringAgent.RunAsync(blind, Context(), "T", null, "D", CancellationToken.None));
        Assert.Contains("without reading the resume", e.Message);

        var garbled = new ScriptedModel(ScriptedModel.Calls(("c1", TailoringAgent.GetResumeTool, "{}")), ScriptedModel.Final("not json"));
        await Assert.ThrowsAsync<AiProviderException>(() => TailoringAgent.RunAsync(garbled, Context(), "T", null, "D", CancellationToken.None));
    }
}

public class BasicTailorTests
{
    [Fact]
    public void Moves_the_skills_the_description_names_to_the_front_and_changes_nothing_else()
    {
        var raw = new BasicTailor(TailoringSample.Reader).Propose(TailoringSample.Resume(), "We need Kubernetes and Microsoft SQL Server experience.", RelatedSkills.Default);
        var result = TailoringSample.Enforce([.. raw]);

        var change = Assert.Single(result.Changes); // the one-item group has nothing to reorder
        Assert.Equal(ChangeTypes.ReorderSkills, change.Type);
        Assert.Equal("SQL Server, Kubernetes, Docker, C#", change.After);
        Assert.Equal(1, result.Dropped);
    }

    [Fact]
    public void When_the_description_names_none_of_the_skills_nothing_is_proposed()
    {
        var raw = new BasicTailor(TailoringSample.Reader).Propose(TailoringSample.Resume(), "We want a friendly gardener.", RelatedSkills.Default);
        Assert.Empty(TailoringSample.Enforce([.. raw]).Changes);
    }
}
