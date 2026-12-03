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

    private static ResumeContent WithEnvironmentLines()
    {
        var resume = TailoringSample.Resume();
        var jobs = resume.Sections.Single(s => s.Type == SectionTypes.Experience).Entries;
        jobs[0].Bullets.AddRange([
            new ResumeBullet { Id = "b1a", Text = "Organised the team's summer picnic." },
            new ResumeBullet { Id = "b1b", Text = "Kept the office plants alive." },
            new ResumeBullet { Id = "env1", Text = "Environment: C#, SQL Server, Docker" }]);
        jobs[1].Bullets.AddRange([
            new ResumeBullet { Id = "b3a", Text = "Wrote the weekly newsletter." },
            new ResumeBullet { Id = "b3b", Text = "Tuned SQL Server queries for the order system." },
            new ResumeBullet { Id = "b3c", Text = "Answered the support phone on Fridays." }]);
        return resume;
    }

    [Fact]
    public void A_new_point_goes_before_a_closing_environment_line()
    {
        var resume = WithEnvironmentLines();
        var add = new TailoringChange("chg_1", ChangeTypes.AddBullet, "ent_1", null, "x", "", "Reviewed designs for the payments team each sprint.", "r", null);

        var bullets = TailoringRules.Apply(resume, [add]).Content.Sections.SelectMany(s => s.Entries).Single(e => e.Id == "ent_1").Bullets.Select(b => b.Text).ToList();

        Assert.Equal("Reviewed designs for the payments team each sprint.", bullets[^2]);
        Assert.Equal("Environment: C#, SQL Server, Docker", bullets[^1]);
        Assert.True(TailoringRules.IsTechLine("Tech stack - Java, Kafka"));
        Assert.False(TailoringRules.IsTechLine("Built tools for the environment team."));
    }

    [Fact]
    public void Points_that_have_least_to_do_with_the_job_are_taken_out_to_keep_to_the_page_limit()
    {
        var resume = WithEnvironmentLines();
        int Lines(ResumeContent c) => c.Sections.SelectMany(s => s.Entries).Sum(e => e.Bullets.Count);
        var reword = new TailoringChange("chg_1", ChangeTypes.RewriteBullet, "ent_2", "b3a", "x", "Wrote the weekly newsletter.", "Wrote the weekly engineering newsletter.", "r", null);

        var (removals, fits) = TailoringRules.ProposeRemovals(resume, [reword], ["C#", "SQL Server", "payments"], c => Lines(c) - (Lines(resume) - 2), 2, 2, TailoringSample.Reader, RelatedSkills.Default);

        Assert.True(fits);
        // Irrelevant points go first, from the older job first, until that job is down to three. Never an "Environment:" line or a relevant point.
        Assert.Equal(["Answered the support phone on Fridays.", "Kept the office plants alive."], removals.Select(r => r.Before));
        Assert.All(removals, r => Assert.Equal((ChangeTypes.RemoveBullet, ""), (r.Type, r.After)));
        Assert.Equal(["chg_2", "chg_3"], removals.Select(r => r.Id));
        Assert.Contains("keep the resume to 2 pages", removals[0].Reason);

        var (content, applied) = TailoringRules.Apply(resume, removals);
        Assert.Equal(2, applied);
        Assert.Equal(Lines(resume) - 2, Lines(content));
    }

    [Fact]
    public void Removals_stop_at_three_points_a_position_and_say_when_that_is_not_enough()
    {
        var resume = WithEnvironmentLines();
        int Lines(ResumeContent c) => c.Sections.SelectMany(s => s.Entries).Sum(e => e.Bullets.Count);

        var (removals, fits) = TailoringRules.ProposeRemovals(resume, [], [], c => Lines(c) - 3, 1, 1, TailoringSample.Reader, RelatedSkills.Default);

        Assert.False(fits);
        var after = TailoringRules.Apply(resume, removals).Content.Sections.Single(s => s.Type == SectionTypes.Experience).Entries;
        Assert.All(after, e => Assert.True(e.Bullets.Count(b => !TailoringRules.IsTechLine(b.Text)) >= TailoringRules.MinBulletsKept));
        Assert.Empty(TailoringRules.ProposeRemovals(resume, [], [], c => Lines(c) - 100, 1, 1, TailoringSample.Reader, RelatedSkills.Default).Removals);
    }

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
    public void No_more_changes_than_the_limit_are_kept()
    {
        var resume = TailoringSample.Resume();
        var job = resume.Sections.Single(s => s.Type == SectionTypes.Experience).Entries[0];
        job.Bullets = Enumerable.Range(0, 40).Select(i => new ResumeBullet { Id = $"x{i}", Text = $"Did task {(char)('a' + i % 26)}{(char)('a' + i / 26)}." }).ToList();
        var raw = job.Bullets.Select(b => TailoringSample.Bullet("ent_1", b.Id, b.Text.Replace("Did", "Completed"))).ToArray();

        var result = TailoringRules.Enforce(raw, resume, TailoringSample.Profile, TailoringSample.Reader, RelatedSkills.Default);
        Assert.Equal(40, result.Changes.Count); // every one of the forty points may be reworded
        Assert.True(TailoringRules.MaxChanges >= 100);
    }

    [Fact]
    public void A_position_the_person_added_is_placed_by_its_dates_and_may_be_given_points_from_their_notes()
    {
        var added = JobExperiences.Validate([
            new JobExperienceInput("Consultant", "Tailspin", null, "Austin, TX", "2022-01", "2022-02", false, "Cut report run time by 40% using Python."),
            new JobExperienceInput(" Intern ", "Contoso", null, null, "2015-06", null, true, null, Points: 3)]);
        var resume = JobExperiences.AddTo(TailoringSample.Resume(), added);

        // A current job first, then by date: Contoso (now), Northwind (now, already there), Tailspin (2022), Fabrikam (2016–2022)… the original is untouched.
        var jobs = resume.Sections.Single(s => s.Type == SectionTypes.Experience).Entries;
        Assert.Equal(["Northwind", "Contoso", "Tailspin", "Fabrikam"], jobs.Select(j => j.Field("employer")));
        Assert.Equal(2, TailoringSample.Resume().Sections.Single(s => s.Type == SectionTypes.Experience).Entries.Count);
        Assert.Empty(jobs.Single(j => j.Field("employer") == "Tailspin").Bullets);

        var notes = added.ToDictionary(e => e.Id, e => new AddedPosition(e.Notes ?? "", JobExperiences.PointsFor(e)));
        Assert.Equal([JobExperiences.DefaultPoints, 3], added.Select(JobExperiences.PointsFor));
        RawChange Add(string entry, string text) => new(ChangeTypes.AddBullet, entry, null, text, null, "From their notes.");
        var result = TailoringRules.Enforce(
            [
                Add("ent_job_1", "Cut report run time by 40% with Python scripts for the finance team."),  // the figure and the tool are in their notes
                Add("ent_job_1", "Cut hosting costs by 70% across the client's platform services."),      // a figure they did not give
                Add("ent_job_2", "Supported the engineering team with testing and documentation tasks."),
                Add("ent_1", "Reviewed designs for the payments team each sprint."),                      // an existing job: none asked for here
            ],
            resume, TailoringSample.Profile, TailoringSample.Reader, RelatedSkills.Default, extraPointsPerEntry: 0, addedPositions: notes);

        Assert.Equal(["ent_job_1", "ent_job_2"], result.Changes.Select(c => c.EntryId));
        Assert.Equal(2, result.Dropped);
        Assert.Equal("Consultant · Tailspin", result.Changes[0].Where);

        Assert.Throws<CareerStudio.Modules.Shared.ValidationFailedException>(() => JobExperiences.Validate([new JobExperienceInput("x", "", null, null, "2022-13", "2021-01", false, null)]));
    }

    [Fact]
    public void What_the_person_wrote_in_their_notes_may_be_used_in_new_points()
    {
        RawChange Add(string text) => new(ChangeTypes.AddBullet, "ent_1", null, text, null, "The person asked for this.");
        var python = Add("Built Python batch jobs that fed the payments ledger overnight."); // Python: not in the position or the profile
        var resume = TailoringSample.Resume();

        Assert.Empty(TailoringRules.Enforce([python], resume, TailoringSample.Profile, TailoringSample.Reader, RelatedSkills.Default, extraPointsPerEntry: 3).Changes);
        var result = TailoringRules.Enforce([python], resume, TailoringSample.Profile, TailoringSample.Reader, RelatedSkills.Default, extraPointsPerEntry: 3,
            personNotes: "Add my Python batch work to the Northwind project.");
        Assert.Single(result.Changes);
    }

    [Fact]
    public void Notes_tell_the_agent_where_new_points_are_wanted()
    {
        var context = new TailoringContext(TailoringSample.Resume(), new AgentProfile(null, null, null, []), null, null, []) { ExtraPointsPerPosition = 3 };

        Assert.Contains("suggest up to 3 new bullet point(s) for each position", TailoringAgent.UserInput(context, "Engineer", null, "A job."));
        var withNotes = TailoringAgent.UserInput(context with { Notes = "Add architecture points to my Northwind project." }, "Engineer", null, "A job.");
        Assert.Contains("Put them on those positions, up to 3 each", withNotes);
        Assert.Contains("add none to positions the notes do not mention", withNotes);
        Assert.DoesNotContain("for each position", withNotes);
    }

    [Fact]
    public void A_point_may_not_run_past_two_lines()
    {
        const int limit = 60;
        var raw = new RawChange?[]
        {
            // New points: one within the limit, one over it.
            new(ChangeTypes.AddBullet, "ent_1", null, "Reviewed designs for the payments team each sprint.", null, "r"),
            new(ChangeTypes.AddBullet, "ent_1", null, "Reviewed designs and code for the payments team each sprint and wrote the notes afterwards.", null, "r"),
            // Reworded: longer than the limit and no shorter than before is refused; over the limit but shorter than before is still an improvement.
            TailoringSample.Bullet("ent_1", "b2", "Mentored 5 engineers through code reviews, design sessions and regular one-to-one meetings."),
            TailoringSample.Bullet("ent_1", "b1", "Rebuilt the payments ledger in C#, cutting the processing time by 30%."),
            TailoringSample.Bullet("ent_2", "b3", "Maintained Java order systems."),
        };
        var resume = TailoringSample.Resume();
        resume.Sections.Single(s => s.Type == SectionTypes.Experience).Entries[0].Bullets[0].Text =
            "Rebuilt the whole of the payments ledger in C#, which ended up cutting the processing time by 30%.";

        var result = TailoringRules.Enforce(raw, resume, TailoringSample.Profile, TailoringSample.Reader, RelatedSkills.Default, extraPointsPerEntry: 3, maxPointChars: limit);

        Assert.Equal(
            ["Reviewed designs for the payments team each sprint.", "Rebuilt the payments ledger in C#, cutting the processing time by 30%.", "Maintained Java order systems."],
            result.Changes.Select(c => c.After));
        Assert.Equal(2, result.Dropped);
    }

    [Fact]
    public void The_agent_is_told_the_length_limit_and_which_points_are_over_it()
    {
        var context = new TailoringContext(TailoringSample.Resume(), new AgentProfile(null, null, null, []), null, null, []) { MaxPointChars = 40 };

        var input = TailoringAgent.UserInput(context, "Engineer", null, "A job.");

        Assert.Contains("Length limit for experience points: 40 characters.", input);
        Assert.Contains("to be shortened: b1.", input); // only the 66-character point is over
        Assert.DoesNotContain("Length limit", TailoringAgent.UserInput(context with { MaxPointChars = null }, "Engineer", null, "A job."));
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
    public async Task The_resume_goes_in_the_one_request_and_the_proposed_changes_come_back()
    {
        var model = new ScriptedModel(ScriptedModel.Final(Answer));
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
    public async Task Long_ids_are_sent_as_short_references_and_mapped_back()
    {
        var resume = TailoringSample.Resume();
        var job = resume.Sections.Single(s => s.Type == SectionTypes.Experience).Entries[0];
        job.Id = "ent_0123456789abcdef0123456789abcdef";
        job.Bullets[1].Id = "bul_fedcba9876543210fedcba9876543210";
        var ids = new TailoringAgent.ShortIds(resume);
        Assert.Equal(("E4", "B7", "ent_2", "b1"), (ids.Short(job.Id), ids.Short(job.Bullets[1].Id), ids.Short("ent_2"), ids.Short("b1"))); // short ids are left alone

        var answer = """{"changes":[{"type":"rewrite_bullet","entry_id":"E4","bullet_id":"B7","text":"Coached 5 engineers.","order":null,"reason":"r"}]}""";
        var model = new ScriptedModel(ScriptedModel.Final(answer));
        var context = new TailoringContext(resume, Profile, null, null, []) { MaxPointChars = 10 };
        var (changes, _) = await TailoringAgent.RunAsync(model, context, "T", null, "D", CancellationToken.None);

        Assert.Equal((job.Id, job.Bullets[1].Id), (changes[0].EntryId, changes[0].BulletId));
        var sent = model.Requests[0].Input[0]["content"]!.GetValue<string>();
        Assert.DoesNotContain("0123456789abcdef", sent);
        Assert.Contains("\"entry_id\":\"E4\"", sent);
        Assert.Contains("B7", sent[..sent.IndexOf("===", StringComparison.Ordinal)]); // the over-length list uses the short reference too
    }

    [Fact]
    public async Task A_model_that_asks_for_a_tool_or_cannot_be_read_is_rejected()
    {
        var blind = new ScriptedModel(ScriptedModel.Calls(("c1", TailoringAgent.GetProfileTool, "{}")), ScriptedModel.Final(Answer));
        await Assert.ThrowsAsync<AiProviderException>(() => TailoringAgent.RunAsync(blind, Context(), "T", null, "D", CancellationToken.None));

        var garbled = new ScriptedModel(ScriptedModel.Final("not json"));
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

public class MostRecentPositionTests
{
    private static RawChange Add(string entry, string text) => new(ChangeTypes.AddBullet, entry, null, text, null, "The job names this.");
    private static TailoringRules.Result Enforce(string? recent, int extra, params RawChange?[] changes) =>
        TailoringRules.Enforce(changes, TailoringSample.Resume(), TailoringSample.Profile, TailoringSample.Reader, RelatedSkills.Default, extra, recentEntryIds: recent is null ? null : [recent]);

    [Fact]
    public void The_position_a_reader_looks_at_first_is_the_current_one_or_the_one_that_ended_latest()
    {
        var resume = TailoringSample.Resume();
        Assert.Equal("ent_1", TailoringRules.MostRecent(resume)!.Id);

        // Nothing marked current: the latest end date wins, whatever the order they are listed in.
        var experience = resume.Sections.Single(s => s.Type == SectionTypes.Experience);
        experience.Entries[0].Fields.Remove("current");
        experience.Entries[0].Fields["end"] = "2019-01";
        Assert.Equal("ent_2", TailoringRules.MostRecent(resume)!.Id);

        // No dates at all: the first one listed.
        foreach (var entry in experience.Entries) { entry.Fields.Remove("start"); entry.Fields.Remove("end"); }
        Assert.Equal("ent_1", TailoringRules.MostRecent(resume)!.Id);

        experience.Entries.Clear();
        Assert.Null(TailoringRules.MostRecent(resume));
    }

    [Fact]
    public void The_two_latest_positions_are_found_the_most_recent_first()
    {
        var resume = TailoringSample.Resume();
        var experience = resume.Sections.Single(s => s.Type == SectionTypes.Experience);
        experience.Entries.Insert(0, new ResumeEntry { Id = "ent_0", Fields = new() { ["employer"] = "Tailspin", ["title"] = "Intern", ["start"] = "2014-01", ["end"] = "2016-05" } });

        // Listed oldest first, and still the current one leads, then the one that ended latest.
        Assert.Equal(["ent_1", "ent_2"], TailoringRules.Recent(resume).Select(e => e.Id));
        Assert.Equal(["ent_1", "ent_2", "ent_0"], TailoringRules.Recent(resume, 5).Select(e => e.Id));

        experience.Entries.RemoveAll(e => e.Id != "ent_2");
        Assert.Equal(["ent_2"], TailoringRules.Recent(resume).Select(e => e.Id));
    }

    [Fact]
    public void In_the_latest_positions_points_with_nothing_for_the_job_make_way_for_the_new_ones_one_for_one()
    {
        var resume = TailoringSample.Resume();
        var experience = resume.Sections.Single(s => s.Type == SectionTypes.Experience);
        ResumeBullet Point(string id, string text) => new() { Id = id, Text = text };
        experience.Entries[0].Bullets.AddRange([
            Point("b1a", "Tuned SQL Server queries behind the payments reports."),
            Point("b1b", "Organised the team's summer outing."),
            Point("b1c", "Kept the office plants alive."),
            Point("b1d", "Environment: C#, SQL Server"),
        ]);
        experience.Entries[1].Bullets.AddRange([Point("b3a", "Wrote the weekly newsletter."), Point("b3b", "Answered the support phone on Fridays.")]);
        string[] terms = ["C#", "SQL Server", "payments", "Docker"];
        TailoringChange New(string id, string entry) => new(id, ChangeTypes.AddBullet, entry, null, "x", "", "Packaged the ledger services with Docker for release.", "r", null);

        // One new point on the latest position: one point goes, the last listed that names none of the job's terms.
        var one = TailoringRules.ProposeSwaps(resume, [New("chg_1", "ent_1")], terms, ["ent_1", "ent_2"], 2, TailoringSample.Reader, RelatedSkills.Default);
        var swap = Assert.Single(one);
        Assert.Equal(("chg_2", ChangeTypes.RemoveBullet, "ent_1", "b1c", "Kept the office plants alive.", true), (swap.Id, swap.Type, swap.EntryId, swap.BulletId, swap.Before, swap.ForNewPoints));
        Assert.Contains("in favour of the new points", swap.Reason);

        // Three new points: the position still keeps three of its own, so two go, and never a relevant one or the "Environment:" line.
        var three = TailoringRules.ProposeSwaps(resume, [New("chg_1", "ent_1"), New("chg_2", "ent_1"), New("chg_3", "ent_1")], terms, ["ent_1", "ent_2"], 4, TailoringSample.Reader, RelatedSkills.Default);
        Assert.Equal(["Kept the office plants alive.", "Organised the team's summer outing."], three.Select(s => s.Before));

        // The position before it has three points of its own: it keeps them, new points or not.
        Assert.Empty(TailoringRules.ProposeSwaps(resume, [New("chg_1", "ent_2")], terms, ["ent_1", "ent_2"], 2, TailoringSample.Reader, RelatedSkills.Default));
        // No new points, or not one of the latest positions: nothing is taken out.
        Assert.Empty(TailoringRules.ProposeSwaps(resume, [], terms, ["ent_1", "ent_2"], 1, TailoringSample.Reader, RelatedSkills.Default));
        Assert.Empty(TailoringRules.ProposeSwaps(resume, [New("chg_1", "ent_1")], terms, ["ent_2"], 2, TailoringSample.Reader, RelatedSkills.Default));

        // A point already going is not chosen again to save space, and no longer counts towards what the position keeps.
        int Lines(ResumeContent c) => c.Sections.SelectMany(s => s.Entries).Sum(e => e.Bullets.Count);
        var (removals, _) = TailoringRules.ProposeRemovals(resume, [.. three], terms, c => Lines(c) - (Lines(resume) - 4), 2, 6, TailoringSample.Reader, RelatedSkills.Default);
        Assert.DoesNotContain(removals, r => three.Any(s => s.BulletId == r.BulletId));
        Assert.DoesNotContain(removals, r => r.EntryId == "ent_1");
    }

    [Fact]
    public void The_jobs_skills_missing_from_it_are_those_the_person_has_but_does_not_show_there()
    {
        var resume = TailoringSample.Resume();
        var recent = TailoringRules.MostRecent(resume)!;

        // C# is already there; Java is shown at an older position; Docker and Azure are in the skills list or profile;
        // Kafka the person has nowhere, so it is not something to write a point about.
        var missing = TailoringRules.MissingFromRecent(resume, recent, ["C#", "Java", "Docker", "Kafka", "Azure", "Docker"], TailoringSample.Profile, TailoringSample.Reader, RelatedSkills.Default);

        Assert.Equal(["Java", "Docker", "Azure"], missing);
    }

    [Fact]
    public void A_few_points_may_always_be_suggested_for_it_and_one_that_names_a_skill_it_does_not_state_is_marked()
    {
        // No extra points were asked for (the page is full), yet the most recent position may take some.
        var result = Enforce("ent_1", extra: 0,
            Add("ent_1", "Containerised the ledger services with Docker for repeatable releases."),
            Add("ent_1", "Moved the ledger's reporting jobs to Java services shared with the order team."),
            Add("ent_1", "Reviewed designs for the payments team each sprint."),
            Add("ent_1", "Wrote runbooks for the payments team's on-call rota."),
            Add("ent_2", "Containerised the order services with Docker."));

        // Three at most, and none on an older position.
        Assert.Equal(3, result.Changes.Count);
        Assert.All(result.Changes, c => Assert.Equal("ent_1", c.EntryId));
        // Docker (skills list and profile) and Java (an older position) are not stated at this position: the person must confirm.
        Assert.Equal(["Docker"], result.Changes[0].Unstated);
        Assert.Equal(["Java"], result.Changes[1].Unstated);
        // A point that names no new skill claims nothing new about tools.
        Assert.Null(result.Changes[2].Unstated);
    }

    [Fact]
    public void A_skill_the_person_has_nowhere_still_cannot_be_written_into_it_and_other_positions_are_unchanged()
    {
        Assert.Empty(Enforce("ent_1", extra: 0, Add("ent_1", "Built event pipelines with Kafka for the ledger.")).Changes);
        // Without being the most recent position, nothing may be added when no extra points were asked for,
        // and a skill from another position may not be borrowed.
        Assert.Empty(Enforce(null, extra: 0, Add("ent_1", "Containerised the ledger services with Docker.")).Changes);
        // A skill shown only at another position may be borrowed by the most recent one alone.
        Assert.Empty(Enforce(null, extra: 1, Add("ent_1", "Moved the ledger's reporting jobs to Java services for the order team.")).Changes);
    }

    [Fact]
    public void The_tailor_is_told_which_position_it_is_and_which_skills_to_show_there()
    {
        var context = new TailoringContext(TailoringSample.Resume(), new AgentProfile(null, null, null, []), null, null, [])
        { Recent = [new RecentPosition("ent_1", ["Docker", "Azure"]), new RecentPosition("ent_2", ["Kubernetes"])] };

        var input = TailoringAgent.UserInput(context, "Backend Engineer", "Contoso", "Build services with Docker on Azure.");

        Assert.Contains("Most recent position: entry_id ent_1.", input);
        Assert.Contains("Skills this job names that it does not mention, most important first: Docker, Azure.", input);
        Assert.Contains("Suggest up to 3 new point(s) on it", input);
        // The one before it is named too, with what it lacks.
        Assert.Contains("Position before it: entry_id ent_2. Skills this job names that it does not mention, most important first: Kubernetes.", input);

        // Nothing missing: the position is still named, so it is reworded first, but no points are asked for.
        var none = TailoringAgent.UserInput(context with { Recent = [new RecentPosition("ent_1", [])] }, "Backend Engineer", "Contoso", "Build services.");
        Assert.Contains("Most recent position: entry_id ent_1.", none);
        Assert.DoesNotContain("Suggest up to", none);
    }
}
