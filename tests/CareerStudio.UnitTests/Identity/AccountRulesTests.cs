using CareerStudio.Modules.Identity.BusinessObjects;

namespace CareerStudio.UnitTests.Identity;

public class AccountRulesTests
{
    [Theory]
    [InlineData("  Avery@Example.COM ", "avery@example.com")]
    [InlineData(null, "")]
    public void Emails_are_compared_trimmed_and_in_lower_case(string? typed, string expected) =>
        Assert.Equal(expected, AccountRules.NormalizeEmail(typed));

    [Theory]
    [InlineData("avery@example.com")]
    [InlineData("avery.example+jobs@mail.example.co")]
    public void A_usual_email_address_is_accepted(string email) => Assert.Null(AccountRules.EmailProblem(email));

    [Theory]
    [InlineData("")]
    [InlineData("avery")]
    [InlineData("avery@")]
    [InlineData("@example.com")]
    [InlineData("avery@example")]
    [InlineData("avery@example.")]
    [InlineData("avery @example.com")]
    [InlineData("Avery <avery@example.com>")]
    public void Anything_else_is_refused(string email) => Assert.NotNull(AccountRules.EmailProblem(email));

    [Fact]
    public void A_very_long_email_address_is_refused() =>
        Assert.NotNull(AccountRules.EmailProblem(new string('a', 250) + "@example.com"));

    [Theory]
    [InlineData("Correct-horse-9")]
    [InlineData("Tr4ctor-lamp-9")]
    [InlineData("Ab1!defg")]
    public void A_password_that_meets_every_rule_is_accepted(string password) =>
        Assert.Null(AccountRules.PasswordProblem(password, "avery@example.com"));

    [Theory]
    [InlineData(null)]
    [InlineData("short")]
    [InlineData("Ab1!def")]
    [InlineData("nouppercase-9")]
    [InlineData("NoNumber-here")]
    [InlineData("NoSpecial99")]
    [InlineData("Password123!")]
    [InlineData("P@ssw0rd")]
    [InlineData("WELCOME@123")]
    public void A_password_that_is_short_misses_a_rule_or_is_one_everyone_tries_is_refused(string? password) =>
        Assert.NotNull(AccountRules.PasswordProblem(password, "avery@example.com"));

    [Fact]
    public void The_name_before_the_at_sign_is_not_a_password() =>
        Assert.NotNull(AccountRules.PasswordProblem("Avery-example1", "Avery-example1@example.com"));

    [Theory]
    [InlineData("nouppercase-9", "uppercase")]
    [InlineData("NoNumber-here", "number")]
    [InlineData("NoSpecial99", "special character")]
    [InlineData("Ab1!", "at least 8")]
    public void The_message_names_the_rule_that_is_missing(string password, string expected) =>
        Assert.Contains(expected, AccountRules.PasswordProblem(password, "avery@example.com"));

    [Fact]
    public void A_password_over_the_limit_is_refused() =>
        Assert.NotNull(AccountRules.PasswordProblem(new string('x', 60) + new string('Y', 60) + "abcdef1!ij", "avery@example.com"));
}
