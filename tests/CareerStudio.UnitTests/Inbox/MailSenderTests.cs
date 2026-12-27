using CareerStudio.Modules.Inbox.ExternalServices;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace CareerStudio.UnitTests.Inbox;

public class MailSenderTests
{
    private sealed class Env(string name) : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = name;
        public string ApplicationName { get; set; } = "t";
        public string ContentRootPath { get; set; } = "";
        public Microsoft.Extensions.FileProviders.IFileProvider ContentRootFileProvider { get; set; } = null!;
    }

    [Fact]
    public void The_real_sender_cannot_be_built_in_the_test_environment()
    {
        var e = Assert.Throws<InvalidOperationException>(() => new GoogleMailSender(new HttpClient(), Options.Create(new GmailOptions()), Options.Create(new CareerStudio.Modules.Inbox.Managers.MailOptions()), new Env("Testing"), NullLogger<GoogleMailSender>.Instance));
        Assert.Contains("test environment", e.Message);
        // Anywhere else it builds.
        Assert.NotNull(new GoogleMailSender(new HttpClient(), Options.Create(new GmailOptions()), Options.Create(new CareerStudio.Modules.Inbox.Managers.MailOptions()), new Env("Production"), NullLogger<GoogleMailSender>.Instance));
    }

    [Fact]
    public void Line_breaks_in_a_subject_or_a_recipient_cannot_add_headers_to_the_sent_message()
    {
        var raw = System.Text.Encoding.ASCII.GetString(CareerStudio.Modules.Inbox.BusinessObjects.DraftMime.Build(
            new DraftEmail("jobs@contoso.example", "Re: Job\r\nBcc: evil@evil.example", "Hi", "t1", "<m1@contoso.example>\r\nBcc: evil@evil.example", null)));
        Assert.DoesNotContain("\r\nBcc:", raw);
        Assert.DoesNotContain("In-Reply-To: <m1@contoso.example>", raw); // a Message-ID with a break in it is dropped, not repaired
        Assert.Throws<ArgumentException>(() => CareerStudio.Modules.Inbox.BusinessObjects.DraftMime.Build(new DraftEmail("a@b.example\r\nBcc: evil@evil.example", "s", "b", null, null, null)));
    }

    private sealed class Handler(int status, string body) : HttpMessageHandler
    {
        public int Calls;
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Calls++;
            return Task.FromResult(request.RequestUri!.Host == "oauth2.googleapis.com"
                ? new HttpResponseMessage(System.Net.HttpStatusCode.OK) { Content = new StringContent("{\"access_token\":\"a\"}", System.Text.Encoding.UTF8, "application/json") }
                : new HttpResponseMessage((System.Net.HttpStatusCode)status) { Content = new StringContent(body, System.Text.Encoding.UTF8, "application/json") });
        }
    }

    private static GoogleMailSender Sender(Handler handler, bool enabled = true) => new(new HttpClient(handler), Options.Create(new GmailOptions()),
        Options.Create(new CareerStudio.Modules.Inbox.Managers.MailOptions { SendEnabled = enabled }), new Env("Production"), NullLogger<GoogleMailSender>.Instance);

    private static readonly DraftEmail Mail = new("jobs@contoso.example", "Re: x", "Hi", null, null, null);

    [Theory]
    [InlineData(403, "{\"error\":{\"code\":403,\"status\":\"PERMISSION_DENIED\",\"errors\":[{\"reason\":\"insufficientPermissions\"}]}}", MailSendFailure.Reconnect)]
    [InlineData(403, "{\"error\":{\"code\":403,\"status\":\"PERMISSION_DENIED\",\"details\":[{\"reason\":\"ACCESS_TOKEN_SCOPE_INSUFFICIENT\"}]}}", MailSendFailure.Reconnect)]
    [InlineData(403, "{\"error\":{\"code\":403,\"errors\":[{\"reason\":\"userRateLimitExceeded\"}]}}", MailSendFailure.Rejected)]
    [InlineData(403, "{\"error\":{\"code\":403,\"errors\":[{\"reason\":\"dailyLimitExceeded\"}]}}", MailSendFailure.Rejected)]
    [InlineData(403, "not json at all", MailSendFailure.Rejected)]
    [InlineData(401, "{}", MailSendFailure.Reconnect)]
    [InlineData(400, "{\"error\":{\"errors\":[{\"reason\":\"invalidArgument\"}]}}", MailSendFailure.Rejected)]
    [InlineData(503, "{}", MailSendFailure.Unknown)]
    public async Task Only_a_refusal_about_the_permission_or_the_sign_in_means_connect_again(int status, string body, MailSendFailure expected)
    {
        var e = await Assert.ThrowsAsync<MailSendException>(() => Sender(new Handler(status, body)).SendAsync("token", Mail, CancellationToken.None));
        Assert.Equal(expected, e.Failure);
    }

    [Fact]
    public async Task A_copy_where_sending_is_not_switched_on_refuses_before_any_network_call()
    {
        var handler = new Handler(200, "{\"id\":\"m1\"}");
        var sender = Sender(handler, enabled: false);
        Assert.False(sender.Enabled);
        var e = await Assert.ThrowsAsync<MailSendException>(() => sender.SendAsync("token", Mail, CancellationToken.None));
        Assert.Equal(MailSendFailure.Rejected, e.Failure);
        Assert.Equal(0, handler.Calls);
        Assert.True(Sender(new Handler(200, "{\"id\":\"m1\"}")).Enabled);
    }
}
