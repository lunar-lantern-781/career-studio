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
    [InlineData("correct horse battery")]
    [InlineData("Tr4ctor-lamp-9")]
    public void A_long_varied_password_is_accepted(string password) =>
        Assert.Null(AccountRules.PasswordProblem(password, "avery@example.com"));

    [Theory]
    [InlineData(null)]
    [InlineData("short")]
    [InlineData("123456789")]
    [InlineData("password123")]
    [InlineData("QWERTYUIOP")]
    [InlineData("aaaaaaaaaaaa")]
    [InlineData("abababababab")]
    [InlineData("avery@example.com")]
    public void A_short_common_or_repetitive_password_is_refused(string? password) =>
        Assert.NotNull(AccountRules.PasswordProblem(password, "avery@example.com"));

    [Fact]
    public void The_name_before_the_at_sign_is_not_a_password() =>
        Assert.NotNull(AccountRules.PasswordProblem("averyexample", "averyexample@example.com"));

    [Fact]
    public void A_password_over_the_limit_is_refused() =>
        Assert.NotNull(AccountRules.PasswordProblem(new string('x', 60) + new string('y', 60) + "abcdefghij", "avery@example.com"));
}
