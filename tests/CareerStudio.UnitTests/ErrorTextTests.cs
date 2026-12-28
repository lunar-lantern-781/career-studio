using CareerStudio.Modules.Identity.Managers;
using CareerStudio.Modules.Resumes.BusinessObjects;
using CareerStudio.Modules.Shared;

namespace CareerStudio.UnitTests;

/// <summary>The texts a person reads that are worked out: minutes left, what was not found, how long a text is.</summary>
public class ErrorTextTests
{
    private static readonly DateTime Now = new(2026, 12, 27, 12, 0, 0, DateTimeKind.Utc);

    [Theory]
    [InlineData(0, 1)]
    [InlineData(20, 1)]
    [InlineData(60, 1)]
    [InlineData(61, 2)]
    [InlineData(14 * 60 + 1, 15)]
    [InlineData(15 * 60, 15)]
    public void Minutes_left_on_a_lock_are_rounded_up_and_never_below_one(int seconds, int minutes) =>
        Assert.Equal(minutes, AccountManager.MinutesLeft(Now.AddSeconds(seconds), Now));

    [Fact]
    public void The_lock_text_says_how_long_to_wait_and_what_else_to_do()
    {
        Assert.Equal("Too many wrong passwords. Try again in 1 minute, or reset your password from Sign in.", AccountManager.LockedText(Now.AddSeconds(30), Now));
        Assert.Equal("Too many wrong passwords. Try again in 9 minutes, or reset your password from Sign in.", AccountManager.LockedText(Now.AddMinutes(9), Now));
    }

    [Fact]
    public void A_missing_thing_is_named_the_way_the_person_calls_it_and_says_what_to_do()
    {
        var text = new NotFoundException("That job").Message;
        Assert.Equal("That job was not found. It may have been deleted. Go back to the list and open it again.", text);
        Assert.DoesNotContain("Position", new NotFoundException("That job email").Message);
    }

    [Fact]
    public void A_text_that_is_too_long_says_the_limit_and_how_long_it_is()
    {
        var errors = new ValidationErrors();
        ContentValidator.CheckLength(errors, "content.contact.fullName", new string('x', 130), 120);
        var message = Assert.Single(Assert.Single(errors.ToDictionary()).Value);
        Assert.Equal("Must be 120 characters or fewer. It is now 130.", message);
    }
}

public class ErrorTextWorkedOutTests
{
    [Theory]
    [InlineData("2026-12-27T00:00:00Z", "in about 24 hours")]
    [InlineData("2026-12-27T20:30:00Z", "in about 4 hours")]
    [InlineData("2026-12-27T23:30:00Z", "in about 1 hour")]
    public void The_daily_limit_says_how_long_until_it_starts_again_not_a_time_zone(string now, string expected) =>
        Assert.Equal(expected, CareerStudio.Modules.Ai.Managers.AiBudget.ResetsIn(DateTimeOffset.Parse(now, System.Globalization.CultureInfo.InvariantCulture)));

    [Theory]
    [InlineData("experience", "jobs")]
    [InlineData("projects", "projects")]
    [InlineData("education", "education entries")]
    [InlineData("certifications", "certifications")]
    public void A_full_list_names_what_it_holds(string path, string noun) =>
        Assert.Equal(noun, CareerStudio.Modules.Profiles.Managers.ProfileRecordsManager.Noun(path));
}
