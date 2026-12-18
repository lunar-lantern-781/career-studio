using CareerStudio.Modules.Jobs.BusinessObjects;
using CareerStudio.Modules.Resumes.BusinessObjects;

namespace CareerStudio.UnitTests.Jobs;

/// <summary>Taking applied tailoring changes back, and putting them back, on the current resume from their stored before and after.</summary>
public class TailoringAdjustRulesTests
{
    private static ResumeBullet B(string id, string text) => new() { Id = id, Text = text };

    private static ResumeContent Resume() => new()
    {
        Sections =
        [
            new() { Id = "s1", Type = SectionTypes.Summary, Entries = [new() { Id = "sum", Fields = new() { ["text"] = "Backend engineer." } }] },
            new() { Id = "s2", Type = SectionTypes.Skills, Entries = [new() { Id = "sk", Fields = new() { ["name"] = "Tech" }, Bullets = [B("k1", "C#"), B("k2", "SQL"), B("k3", "Docker")] }] },
            new() { Id = "s3", Type = SectionTypes.Experience, Entries = [new() { Id = "job", Fields = new() { ["title"] = "Lead", ["employer"] = "Northwind" }, Bullets = [B("b1", "Built APIs."), B("b2", "Mentored 5 engineers.")] }] },
        ],
    };

    private static ResumeEntry Entry(ResumeContent c, string id) => c.Sections.SelectMany(s => s.Entries).Single(e => e.Id == id);
    private static string[] Texts(ResumeContent c, string id) => Entry(c, id).Bullets.Select(b => b.Text).ToArray();

    private static TailoringChange Rewrite() => new("c1", ChangeTypes.RewriteBullet, "job", "b2", "Lead · Northwind", "Mentored 5 engineers.", "Coached 5 engineers.", "r", null);

    [Fact]
    public void A_rewrite_is_taken_back_and_put_back()
    {
        var resume = Resume();
        Entry(resume, "job").Bullets[1].Text = "Coached 5 engineers.";

        Assert.Equal((AdjustResult.Changed, null), TailoringRules.Reverse(resume, Rewrite()));
        Assert.Equal("Mentored 5 engineers.", Texts(resume, "job")[1]);
        Assert.Equal((AdjustResult.NoChange, null), TailoringRules.Reverse(resume, Rewrite())); // already back
        Assert.Equal((AdjustResult.Changed, null), TailoringRules.Forward(resume, Rewrite()));
        Assert.Equal("Coached 5 engineers.", Texts(resume, "job")[1]);
    }

    [Fact]
    public void A_point_edited_by_hand_is_left_alone_both_ways()
    {
        var resume = Resume();
        Entry(resume, "job").Bullets[1].Text = "Coached my five engineers.";

        Assert.Equal((AdjustResult.Kept, TailoringRules.EditedByYou), TailoringRules.Reverse(resume, Rewrite()));
        Assert.Equal((AdjustResult.Kept, TailoringRules.EditedByYou), TailoringRules.Forward(resume, Rewrite()));
        Assert.Equal("Coached my five engineers.", Texts(resume, "job")[1]);
    }

    [Fact]
    public void A_point_that_is_gone_is_reported_not_found()
    {
        var resume = Resume();
        Entry(resume, "job").Bullets.RemoveAt(1);
        Assert.Equal((AdjustResult.Kept, TailoringRules.NotFound), TailoringRules.Reverse(resume, Rewrite()));
        Assert.Equal((AdjustResult.Kept, TailoringRules.NotFound), TailoringRules.Reverse(new ResumeContent(), Rewrite()));
    }

    [Fact]
    public void The_summary_is_taken_back_and_put_back_unless_edited()
    {
        var change = new TailoringChange("c2", ChangeTypes.RewriteSummary, "sum", null, "Summary", "Backend engineer.", "Senior backend engineer.", "r", null);
        var resume = Resume();
        Entry(resume, "sum").Fields["text"] = "Senior backend engineer.";

        Assert.Equal(AdjustResult.Changed, TailoringRules.Reverse(resume, change).Result);
        Assert.Equal("Backend engineer.", Entry(resume, "sum").Field("text"));
        Assert.Equal(AdjustResult.Changed, TailoringRules.Forward(resume, change).Result);
        Entry(resume, "sum").Fields["text"] = "Mine.";
        Assert.Equal((AdjustResult.Kept, TailoringRules.EditedByYou), TailoringRules.Reverse(resume, change));
    }

    [Fact]
    public void A_skills_order_is_restored_around_skills_added_since()
    {
        var change = new TailoringChange("c3", ChangeTypes.ReorderSkills, "sk", null, "Skills", "C#, SQL, Docker", "Docker, C#, SQL", "r", ["k3", "k1", "k2"]) { BeforeOrder = ["k1", "k2", "k3"] };
        var resume = Resume();
        var skills = Entry(resume, "sk");
        skills.Bullets = [B("k3", "Docker"), B("k1", "C#"), B("k4", "Terraform"), B("k2", "SQL")]; // reordered, then one added in the middle

        Assert.Equal(AdjustResult.Changed, TailoringRules.Reverse(resume, change).Result);
        Assert.Equal(["C#", "SQL", "Terraform", "Docker"], Texts(resume, "sk")); // the three moved items take back their earlier order; the new one stays in its place
        Assert.Equal(AdjustResult.NoChange, TailoringRules.Reverse(resume, change).Result);
        Assert.Equal(AdjustResult.Changed, TailoringRules.Forward(resume, change).Result);
        Assert.Equal(["Docker", "C#", "Terraform", "SQL"], Texts(resume, "sk"));
    }

    [Fact]
    public void A_skills_order_changed_by_hand_is_kept_and_an_older_proposal_without_before_ids_still_works()
    {
        var change = new TailoringChange("c3", ChangeTypes.ReorderSkills, "sk", null, "Skills", "C#, SQL, Docker", "Docker, C#, SQL", "r", ["k3", "k1", "k2"]);
        var resume = Resume();
        Entry(resume, "sk").Bullets = [B("k3", "Docker"), B("k2", "SQL"), B("k1", "C#")]; // moved again by hand
        Assert.Equal((AdjustResult.Kept, TailoringRules.EditedByYou), TailoringRules.Reverse(resume, change));

        Entry(resume, "sk").Bullets = [B("k3", "Docker"), B("k1", "C#"), B("k2", "SQL")];
        Assert.Equal(AdjustResult.Changed, TailoringRules.Reverse(resume, change).Result); // before order read from the stored text
        Assert.Equal(["C#", "SQL", "Docker"], Texts(resume, "sk"));
    }

    [Theory]
    [InlineData(ChangeTypes.AddBullet, "job")]
    [InlineData(ChangeTypes.AddSkill, "sk")]
    [InlineData(ChangeTypes.SuggestSkill, "sk")]
    public void An_added_point_or_skill_is_removed_and_re_added(string type, string entry)
    {
        var change = new TailoringChange("c4", type, entry, null, "x", "", "Added thing", "r", null);
        var resume = Resume();
        Assert.Equal(AdjustResult.NoChange, TailoringRules.Reverse(resume, change).Result); // not there: nothing to take out
        Assert.Equal(AdjustResult.Changed, TailoringRules.Forward(resume, change).Result);
        Assert.Contains("Added thing", Texts(resume, entry));
        Assert.Equal(AdjustResult.NoChange, TailoringRules.Forward(resume, change).Result);
        Assert.Equal(AdjustResult.Changed, TailoringRules.Reverse(resume, change).Result);
        Assert.DoesNotContain("Added thing", Texts(resume, entry));
    }

    [Fact]
    public void An_added_point_that_was_reworded_by_hand_is_kept()
    {
        var change = new TailoringChange("c4", ChangeTypes.AddBullet, "job", null, "x", "", "Led the migration.", "r", null);
        var resume = Resume();
        Entry(resume, "job").Bullets.Add(B("n", "led the  migration.")); // same words, spacing and case changed
        Assert.Equal((AdjustResult.Kept, TailoringRules.EditedByYou), TailoringRules.Reverse(resume, change));
    }

    [Fact]
    public void A_removed_point_is_put_back_before_a_closing_environment_line_and_taken_out_again()
    {
        var change = new TailoringChange("c5", ChangeTypes.RemoveBullet, "job", "b9", "x", "Old point.", "", "r", null);
        var resume = Resume();
        Entry(resume, "job").Bullets.Add(B("env", "Environment: C#, SQL Server, Azure"));

        Assert.Equal(AdjustResult.Changed, TailoringRules.Reverse(resume, change).Result);
        Assert.Equal(["Built APIs.", "Mentored 5 engineers.", "Old point.", "Environment: C#, SQL Server, Azure"], Texts(resume, "job"));
        Assert.Equal(AdjustResult.NoChange, TailoringRules.Reverse(resume, change).Result);
        Assert.Equal(AdjustResult.Changed, TailoringRules.Forward(resume, change).Result);
        Assert.DoesNotContain("Old point.", Texts(resume, "job"));
        Assert.Equal(AdjustResult.NoChange, TailoringRules.Forward(resume, change).Result);
    }

    [Fact]
    public void A_new_point_or_wording_taken_out_by_hand_is_recognised_but_an_edited_rewrite_is_not()
    {
        var resume = Resume();
        var added = new TailoringChange("c4", ChangeTypes.AddBullet, "job", null, "x", "", "Led the migration.", "r", null);
        Assert.True(TailoringRules.WasTakenOut(resume, added));
        Entry(resume, "job").Bullets.Add(B("n", "Led the migration."));
        Assert.False(TailoringRules.WasTakenOut(resume, added));

        Entry(resume, "job").Bullets[1].Text = "Edited by hand.";
        Assert.False(TailoringRules.WasTakenOut(resume, Rewrite()));
        Entry(resume, "job").Bullets.RemoveAt(1);
        Assert.True(TailoringRules.WasTakenOut(resume, Rewrite()));
    }

    [Theory]
    [InlineData("saved", false, "saved")]
    [InlineData("saved", true, "tailored")]
    [InlineData("applied", true, "applied")]
    [InlineData("interviewing", false, "interviewing")]
    [InlineData("closed", true, "closed")]
    public void Tailored_is_shown_only_for_a_saved_job_with_a_tailored_resume(string stage, bool tailored, string expected) =>
        Assert.Equal(expected, CareerStudio.Modules.Jobs.DataObjects.PositionStages.Pipeline(stage, tailored));
}
