using CareerStudio.Modules.Identity.BusinessObjects;

namespace CareerStudio.UnitTests.Identity;

public class AccountEmailsTests
{
    [Fact]
    public void The_link_keeps_its_secret_after_the_hash_sign_where_servers_do_not_see_it()
    {
        Assert.Equal("https://app.example/verify-email#token=abc", AccountEmails.VerifyLink("https://app.example/", "abc"));
        Assert.Equal("https://app.example/reset-password#token=abc", AccountEmails.ResetLink("https://app.example", "abc"));
    }

    [Fact]
    public void Each_email_has_the_link_in_text_and_in_html_and_says_what_to_do_if_it_was_not_asked_for()
    {
        foreach (var message in new[] { AccountEmails.Verify("avery@example.com", "https://app.example", "tok-1"), AccountEmails.Reset("avery@example.com", "https://app.example", "tok-1"), AccountEmails.Signup("avery@example.com", "Avery", "https://app.example", "tok-1") })
        {
            Assert.Equal("avery@example.com", message.To);
            Assert.Contains("#token=tok-1", message.TextBody);
            Assert.Contains("#token=tok-1", message.HtmlBody);
            Assert.Contains("ignore this email", message.TextBody);
            Assert.Contains("ignore this email", message.HtmlBody);
        }
    }

    [Fact]
    public void The_sign_up_email_greets_by_first_name_without_letting_it_inject_html()
    {
        var message = AccountEmails.Signup("avery@example.com", "<i>Avery</i>", "https://app.example", "t");

        Assert.Contains("complete-signup#token=t", message.TextBody);
        Assert.DoesNotContain("<i>", message.HtmlBody);
    }

    [Fact]
    public void An_address_with_markup_in_it_cannot_inject_html()
    {
        var message = AccountEmails.Reset("avery@example.com", "https://app.example/\"><script>alert(1)</script>", "t");

        Assert.DoesNotContain("<script>", message.HtmlBody);
    }
}
