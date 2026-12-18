using CareerStudio.Modules.Jobs.BusinessObjects;

namespace CareerStudio.UnitTests.Jobs;

public class TailoringEditRulesTests
{
    private static readonly TailoringChange[] Changes =
    [
        new("c1", ChangeTypes.RewriteBullet, "e", "b1", "x", "Old.", "Suggested.", "r", null),
        new("c2", ChangeTypes.RewriteSummary, "s", null, "Summary", "Old summary.", "New summary.", "r", null),
        new("c3", ChangeTypes.ReorderSkills, "k", null, "Skills", "", "", "r", null),
    ];

    [Fact]
    public void No_edits_returns_the_changes_untouched()
    {
        Assert.Equal(Changes, TailoringRules.ApplyEdits(Changes, ["c1"], null).Changes);
        Assert.Equal(Changes, TailoringRules.ApplyEdits(Changes, ["c1"], new Dictionary<string, string>()).Changes);
    }

    [Fact]
    public void An_edit_replaces_after_and_keeps_the_suggestion()
    {
        var (changes, errors) = TailoringRules.ApplyEdits(Changes, ["c1", "c2"], new Dictionary<string, string> { ["c1"] = "  Mine.\u0001 ", ["c2"] = "Line one\r\nLine two" });
        Assert.Null(errors);
        Assert.Equal(("Mine.", "Suggested."), (changes![0].After, changes[0].Suggested));
        Assert.Equal("Line one\nLine two", changes[1].After);
        Assert.Null(changes[2].Suggested);
    }

    [Fact]
    public void A_bullet_edit_is_one_line()
    {
        var (changes, _) = TailoringRules.ApplyEdits(Changes, ["c1"], new Dictionary<string, string> { ["c1"] = "a\nb" });
        Assert.Equal("a b", changes![0].After);
    }

    [Theory]
    [InlineData("zzz", "c1")]
    [InlineData("c1", "c2")]
    [InlineData("c3", "c3")]
    public void Bad_ids_and_types_are_refused(string editId, string accepted)
    {
        var (changes, errors) = TailoringRules.ApplyEdits(Changes, [accepted], new Dictionary<string, string> { [editId] = "Text" });
        Assert.Null(changes);
        Assert.Equal([$"edits.{editId}"], errors!.Keys);
    }

    [Theory]
    [InlineData("")]
    [InlineData("  \u0003 ")]
    public void Empty_text_is_refused(string text) =>
        Assert.NotNull(TailoringRules.ApplyEdits(Changes, ["c1"], new Dictionary<string, string> { ["c1"] = text }).Errors);

    [Fact]
    public void The_resume_editors_limits_apply()
    {
        Assert.Null(TailoringRules.ApplyEdits(Changes, ["c1"], new Dictionary<string, string> { ["c1"] = new string('a', 1000) }).Errors);
        Assert.NotNull(TailoringRules.ApplyEdits(Changes, ["c1"], new Dictionary<string, string> { ["c1"] = new string('a', 1001) }).Errors);
        Assert.Null(TailoringRules.ApplyEdits(Changes, ["c2"], new Dictionary<string, string> { ["c2"] = new string('a', 4000) }).Errors);
        Assert.NotNull(TailoringRules.ApplyEdits(Changes, ["c2"], new Dictionary<string, string> { ["c2"] = new string('a', 4001) }).Errors);
    }

    [Fact]
    public void Every_bad_edit_is_reported_on_its_own_path()
    {
        var (changes, errors) = TailoringRules.ApplyEdits(Changes, ["c1", "c2", "c3"], new Dictionary<string, string>
        { ["c1"] = new string('a', 1001), ["c2"] = "Fine summary.", ["c3"] = "x" });
        Assert.Null(changes);
        Assert.Equal(["edits.c1", "edits.c3"], errors!.Keys.Order());
    }

    [Fact]
    public void Bidi_overrides_and_isolates_are_stripped_from_edited_wording()
    {
        var sneaky = "Led\u202E the team\u202A\u202B\u202C\u202D\u2066\u2067\u2068\u2069.";
        var (changes, errors) = TailoringRules.ApplyEdits(Changes, ["c1", "c2"], new Dictionary<string, string> { ["c1"] = sneaky, ["c2"] = sneaky });
        Assert.Null(errors);
        Assert.Equal("Led the team.", changes![0].After);
        Assert.Equal("Led the team.", changes[1].After);
        Assert.Equal("", CareerStudio.Modules.Resumes.BusinessObjects.TextSanitizer.SingleLine("\u202E\u2069"));
    }
}
