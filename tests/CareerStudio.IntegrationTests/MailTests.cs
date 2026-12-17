using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using CareerStudio.Modules.Ai.ExternalServices;
using CareerStudio.Modules.Identity.ExternalServices;
using CareerStudio.Modules.Inbox.DataObjects;
using CareerStudio.Modules.Inbox.ExternalServices;
using CareerStudio.Modules.Shared.Persistence;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace CareerStudio.IntegrationTests;

/// <summary>Stands in for Google: gives out a permission for a code, and the mail the test put in the inbox.</summary>
public sealed class FakeGmail : IGmailClient
{
    public bool IsConfigured { get; set; } = true;
    public List<GmailMessage> Inbox { get; } = [];
    public List<GmailMessage> Promotions { get; } = [];
    public List<int> PromotionCaps { get; } = [];
    public GmailException? Fail { get; set; }
    public List<string> Revoked { get; } = [];
    public List<(string Token, DateTime Since)> Asked { get; } = [];
    /// <summary>Whether the person allows drafts when they connect.</summary>
    public bool AllowDrafts { get; set; } = true;
    public List<(string Token, DraftEmail Draft)> Drafts { get; } = [];
    public GmailException? FailDraft { get; set; }

    public string AuthUrl(string state, string redirectUri) => $"https://accounts.google.example/auth?state={Uri.EscapeDataString(state)}&redirect_uri={Uri.EscapeDataString(redirectUri)}";

    public Task<GmailGrant> ExchangeAsync(string code, string redirectUri, CancellationToken ct) =>
        code == "good-code" ? Task.FromResult(new GmailGrant("refresh-token-1", "avery@gmail.example", AllowDrafts)) : throw new GmailException("Google did not accept the connection.");

    public Task<string> CreateDraftAsync(string refreshToken, DraftEmail draft, CancellationToken ct)
    {
        if (FailDraft is not null) throw FailDraft;
        Drafts.Add((refreshToken, draft));
        return Task.FromResult($"draft-{Drafts.Count}");
    }

    public Task<IReadOnlyList<GmailMessage>> RecentAsync(string refreshToken, DateTime since, int max, CancellationToken ct, bool promotions = false)
    {
        if (Fail is not null) throw Fail;
        Asked.Add((refreshToken, since));
        if (promotions) PromotionCaps.Add(max);
        return Task.FromResult<IReadOnlyList<GmailMessage>>((promotions ? Promotions : Inbox).Where(m => m.ReceivedAt > since).Take(max).ToList());
    }

    public Task RevokeAsync(string refreshToken, CancellationToken ct)
    {
        Revoked.Add(refreshToken);
        return Task.CompletedTask;
    }
}

public class MailFactory : ApiFactory
{
    public const string InboundSecret = "inbound-secret-for-tests-0001";
    public const string RunSecret = "run-secret-for-tests-00000001";
    public FakeEmailSender Email { get; } = new();
    public FakeGmail Gmail { get; } = new();
    public FakeAgentModel? Model { get; protected set; }

    protected override Dictionary<string, string?> ExtraSettings => new()
    {
        ["Mail:InboundDomain"] = "in.example.test",
        ["Mail:InboundSecret"] = InboundSecret,
        ["Mail:RunSecret"] = RunSecret,
        ["Mail:PublicUrl"] = "https://app.example.test",
        ["Mail:MorningRun"] = "true",
        ["Mail:TokenKey"] = "a-key-for-tests-that-is-long-enough-0001",
        ["Mail:ManualChecksPerDay"] = "3",
        ["Mail:DailyReceivedPerAccount"] = "6",
        ["RateLimit:ImportsPerMinute"] = "100000",
    };

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureTestServices(services =>
        {
            services.AddSingleton<IEmailSender>(Email);
            services.AddSingleton<IGmailClient>(Gmail);
            if (Model is not null) services.AddSingleton<IAgentModel>(Model);
        });
    }

    /// <summary>A new account and a client for it that does not follow redirects, so where Google's return sends the person can be read.</summary>
    public async Task<(HttpClient Client, Guid UserId, string Email)> NewAccountAsync()
    {
        var userId = Guid.CreateVersion7();
        var email = $"{userId:N}@example.test";
        await using (var scope = Services.CreateAsyncScope())
            await scope.ServiceProvider.GetRequiredService<DatabaseInitializer>().EnsureUserAsync(userId, email, $"test:{userId:N}");
        // Mail is only taken in for, and sent to, an address the person has confirmed.
        await ConfirmAsync(userId);
        var client = CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
        client.DefaultRequestHeaders.Add(UserHeader, userId.ToString());
        client.DefaultRequestHeaders.Add("X-CareerStudio-Client", "web");
        return (client, userId, email);
    }

    public Task ConfirmAsync(Guid userId, bool confirmed = true) => WithDbAsync(async db =>
    {
        var user = await db.Users.SingleAsync(u => u.Id == userId);
        user.EmailVerifiedAt = confirmed ? DateTime.UtcNow : null;
        return await db.SaveChangesAsync();
    });

    public async Task<HttpResponseMessage> ForwardAsync(object email, string? secret = InboundSecret)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/hooks/mail/inbound") { Content = JsonContent.Create(email) };
        if (secret is not null) request.Headers.Add("X-CareerStudio-Hook", secret);
        return await CreateClient().SendAsync(request);
    }

    public async Task<JsonObject> RunAsync()
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/hooks/mail/run");
        request.Headers.Add("X-CareerStudio-Hook", RunSecret);
        return await (await CreateClient().SendAsync(request)).ReadJsonAsync();
    }
}

public class MailWithAiFactory : MailFactory
{
    public MailWithAiFactory() => Model = new FakeAgentModel();
}

internal static class MailSamples
{
    public const string Requirement = """
        Hi Avery,

        We have an opening for a Senior .NET Developer with our client.

        Client: Contoso Bank
        Location: Austin, TX (hybrid)
        Duration: 12 months

        Must have 8+ years of experience with C#, ASP.NET Core and SQL Server. Azure is a plus.
        Please send your updated resume if you are interested.
        """;

    public static object Email(string to, string subject = "Urgent requirement - Senior .NET Developer | Austin, TX", string text = Requirement, string? id = "<m1@fabrikam.example>", string from = "Dana Lee <dana@fabrikam-staffing.example>") =>
        new { to, from, subject, text, messageId = id, date = "Mon, 07 Dec 2026 15:14:00 +0000" };
}

/// <summary>Without the AI: the built-in rules decide what is a job requirement.</summary>
public class MailTests(MailFactory factory) : IClassFixture<MailFactory>
{
    private const string Url = "/api/v1/mail";

    [Fact]
    public async Task Nothing_is_taken_in_for_or_sent_to_an_address_nobody_has_confirmed()
    {
        // Anyone could start an account with someone else's address; mail features must not then write to that person.
        var (client, userId, _) = await factory.NewAccountAsync();
        await factory.ConfirmAsync(userId, confirmed: false);
        var address = (await (await client.GetAsync(Url)).ReadJsonAsync())["forwardAddress"]!.GetValue<string>();

        // The door answers as it always does, but the email is dropped.
        Assert.Equal(HttpStatusCode.Accepted, (await factory.ForwardAsync(MailSamples.Email(address, id: "<unconfirmed-1@x.example>"))).StatusCode);
        Assert.Empty((await (await client.GetAsync($"{Url}/leads")).ReadJsonAsync())["items"]!.AsArray());

        // The morning email cannot be switched on, and Gmail cannot be checked.
        await (await client.PutAsJsonAsync($"{Url}/digest", new { on = true, hour = 0, timeZone = "America/Chicago" })).AssertProblemAsync(HttpStatusCode.Forbidden, "email_unconfirmed");
        await (await client.PostAsync($"{Url}/check", null)).AssertProblemAsync(HttpStatusCode.Forbidden, "email_unconfirmed");
        // Switching it off is always allowed.
        Assert.Equal(HttpStatusCode.OK, (await client.PutAsJsonAsync($"{Url}/digest", new { on = false, hour = 0, timeZone = "America/Chicago" })).StatusCode);

        // One that was switched on before, for an address since found unconfirmed, is passed over by the morning run.
        await factory.ConfirmAsync(userId);
        await client.PutAsJsonAsync($"{Url}/digest", new { on = true, hour = 0, timeZone = "America/Chicago" });
        await factory.ForwardAsync(MailSamples.Email(address, id: "<unconfirmed-2@x.example>"));
        await factory.ConfirmAsync(userId, confirmed: false);
        var sentBefore = factory.Email.Sent.Count;
        await factory.RunAsync();
        Assert.Equal(sentBefore, factory.Email.Sent.Count);
    }

    [Fact]
    public async Task Forwarded_job_emails_are_kept_as_requirements_and_everything_else_is_dropped()
    {
        var (client, userId, _) = await factory.NewAccountAsync();
        var status = await (await client.GetAsync(Url)).ReadJsonAsync();
        var address = status["forwardAddress"]!.GetValue<string>();
        Assert.Matches(@"^[a-z2-7]{16}@in\.example\.test$", address);
        Assert.Equal((0, false, false), (status["newCount"]!.GetValue<int>(), status["gmail"]!["connected"]!.GetValue<bool>(), status["digest"]!["on"]!.GetValue<bool>()));
        Assert.Null(status["forwardConfirm"]);
        // The address stays the same.
        Assert.Equal(address, (await (await client.GetAsync(Url)).ReadJsonAsync())["forwardAddress"]!.GetValue<string>());

        // The door is shut without its secret, and says nothing about whether an address exists.
        Assert.Equal(HttpStatusCode.NotFound, (await factory.ForwardAsync(MailSamples.Email(address), secret: null)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await factory.ForwardAsync(MailSamples.Email(address), secret: "wrong-secret-of-the-same-size!")).StatusCode);
        Assert.Equal(HttpStatusCode.Accepted, (await factory.ForwardAsync(MailSamples.Email("nobodyhasthisone@in.example.test"))).StatusCode);
        Assert.Equal(HttpStatusCode.Accepted, (await factory.ForwardAsync(MailSamples.Email("someone@elsewhere.example"))).StatusCode);
        Assert.Empty((await (await client.GetAsync($"{Url}/leads")).ReadJsonAsync())["items"]!.AsArray());

        // A requirement is kept; the same email again is not kept twice; a receipt and a chat are not kept at all.
        Assert.Equal(HttpStatusCode.Accepted, (await factory.ForwardAsync(MailSamples.Email($"Avery <{address.ToUpperInvariant()}>"))).StatusCode);
        await factory.ForwardAsync(MailSamples.Email(address));
        await factory.ForwardAsync(MailSamples.Email(address, "Your receipt from Northwind Coffee", "Thanks for your order. Total: $4.50. See you again soon at our Main Street shop.", "<m2@x.example>"));
        await factory.ForwardAsync(MailSamples.Email(address, "Quick question about a role", "Are you open to a new role? Call me.", "<m3@x.example>"));
        var leads = (await (await client.GetAsync($"{Url}/leads")).ReadJsonAsync())["items"]!.AsArray();
        var lead = Assert.Single(leads)!;
        Assert.Equal(("Senior .NET Developer", "Contoso Bank", "Austin, TX (hybrid)", "Dana Lee", "dana@fabrikam-staffing.example", "forward", "rules", "new"),
            (lead["title"]!.GetValue<string>(), lead["company"]!.GetValue<string>(), lead["location"]!.GetValue<string>(), lead["fromName"]!.GetValue<string>(),
             lead["fromAddress"]!.GetValue<string>(), lead["source"]!.GetValue<string>(), lead["method"]!.GetValue<string>(), lead["status"]!.GetValue<string>()));
        Assert.Equal("Duration: 12 months", lead["terms"]!.GetValue<string>());
        Assert.Null(lead["description"]); // the email's text is not in the list
        Assert.Equal(1, (await (await client.GetAsync(Url)).ReadJsonAsync())["newCount"]!.GetValue<int>());
        // Only the requirement left anything behind.
        Assert.Equal(1, await factory.WithDbAsync(db => db.Set<JobLead>().CountAsync(l => l.UserId == userId)));

        var id = lead["id"]!.GetValue<string>();
        var one = await (await client.GetAsync($"{Url}/leads/{id}")).ReadJsonAsync();
        Assert.StartsWith("Hi Avery,", one["description"]!.GetValue<string>());

        // It is this account's alone.
        var (other, _, _) = await factory.NewAccountAsync();
        Assert.Empty((await (await other.GetAsync($"{Url}/leads")).ReadJsonAsync())["items"]!.AsArray());
        Assert.Equal(HttpStatusCode.NotFound, (await other.GetAsync($"{Url}/leads/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await other.PostAsync($"{Url}/leads/{id}/add", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await other.PostAsync($"{Url}/leads/{id}/dismiss", null)).StatusCode);

        // Set aside and brought back; then added to the person's jobs, once however often it is asked.
        Assert.Equal("dismissed", (await (await client.PostAsync($"{Url}/leads/{id}/dismiss", null)).ReadJsonAsync())["status"]!.GetValue<string>());
        Assert.Equal(0, (await (await client.GetAsync(Url)).ReadJsonAsync())["newCount"]!.GetValue<int>());
        Assert.Equal("new", (await (await client.PostAsync($"{Url}/leads/{id}/restore", null)).ReadJsonAsync())["status"]!.GetValue<string>());
        var added = await (await client.PostAsync($"{Url}/leads/{id}/add", null)).ReadJsonAsync();
        Assert.Equal("added", added["status"]!.GetValue<string>());
        var positionId = added["positionId"]!.GetValue<string>();
        Assert.Equal(positionId, (await (await client.PostAsync($"{Url}/leads/{id}/add", null)).ReadJsonAsync())["positionId"]!.GetValue<string>());
        Assert.Equal("added", (await (await client.PostAsync($"{Url}/leads/{id}/dismiss", null)).ReadJsonAsync())["status"]!.GetValue<string>()); // a job already added is not set aside
        var position = await (await client.GetAsync($"/api/v1/positions/{positionId}")).ReadJsonAsync();
        Assert.Equal(("Senior .NET Developer", "Contoso Bank", "saved"), (position["title"]!.GetValue<string>(), position["clientName"]!.GetValue<string>(), position["stage"]!.GetValue<string>()));
        Assert.Contains("Must have 8+ years", position["description"]!.GetValue<string>());
        Assert.Single((await (await client.GetAsync("/api/v1/positions")).ReadJsonAsync())["items"]!.AsArray());
    }

    [Fact]
    public async Task Gmails_check_of_the_forwarding_address_is_shown_so_it_can_be_confirmed()
    {
        var (client, _, _) = await factory.NewAccountAsync();
        var address = (await (await client.GetAsync(Url)).ReadJsonAsync())["forwardAddress"]!.GetValue<string>();
        await factory.ForwardAsync(MailSamples.Email(address, "(#123456789) Gmail Forwarding Confirmation - Receive Mail from avery@gmail.example",
            "avery@gmail.example has requested to automatically forward mail to your email address.\nConfirmation code: 123456789\nhttps://mail-settings.google.com/mail/vf-abc123\nThanks", "<c1@google.com>", "Gmail Team <forwarding-noreply@google.com>"));
        var confirm = (await (await client.GetAsync(Url)).ReadJsonAsync())["forwardConfirm"]!;
        Assert.Equal(("123456789", "https://mail-settings.google.com/mail/vf-abc123"), (confirm["code"]!.GetValue<string>(), confirm["link"]!.GetValue<string>()));
        Assert.Empty((await (await client.GetAsync($"{Url}/leads")).ReadJsonAsync())["items"]!.AsArray());
    }

    [Fact]
    public async Task The_morning_email_goes_once_a_day_to_the_accounts_own_address_with_what_is_new()
    {
        var (client, _, email) = await factory.NewAccountAsync();
        var address = (await (await client.GetAsync(Url)).ReadJsonAsync())["forwardAddress"]!.GetValue<string>();

        // What is asked for is checked.
        foreach (var bad in new object?[] { new { }, new { on = true, hour = 24, timeZone = "UTC" }, new { on = true, hour = 8, timeZone = "Mars/Olympus" }, new { on = true, hour = 8 }, new { hour = 8, timeZone = "UTC" } })
            await (await client.PutAsJsonAsync($"{Url}/digest", bad)).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        // Hour 0 in a real time zone: whatever the time is now, today's run is due.
        var set = await (await client.PutAsJsonAsync($"{Url}/digest", new { on = true, hour = 0, timeZone = "America/Chicago" })).ReadJsonAsync();
        Assert.Equal((true, 0, "America/Chicago", true), (set["digest"]!["on"]!.GetValue<bool>(), set["digest"]!["hour"]!.GetValue<int>(), set["digest"]!["timeZone"]!.GetValue<string>(), set["canEmail"]!.GetValue<bool>()));

        // The run cannot be started without its secret.
        Assert.Equal(HttpStatusCode.NotFound, (await factory.CreateClient().PostAsync("/hooks/mail/run", null)).StatusCode);

        // Nothing new: the run happens, and no email is sent.
        var before = factory.Email.CountTo(email);
        await factory.RunAsync();
        Assert.Equal(before, factory.Email.CountTo(email));

        // The next day there is something. (The run is once a day: put it back to yesterday.)
        await factory.ForwardAsync(MailSamples.Email(address, id: "<digest-1@x.example>"));
        await factory.ForwardAsync(MailSamples.Email(address, "Opening: Project Manager | Remote", MailSamples.Requirement.Replace("Senior .NET Developer", "Project Manager"), "<digest-2@x.example>"));
        await factory.RunAsync();
        Assert.Equal(before, factory.Email.CountTo(email)); // already ran today
        await factory.WithDbAsync(async db =>
        {
            await db.Set<MailSettings>().Where(s => s.ForwardKey == address.Substring(0, 16)).ExecuteUpdateAsync(u => u.SetProperty(s => s.DigestRanOn, DateOnly.FromDateTime(DateTime.UtcNow.AddDays(-2))));
            return 0;
        });
        await factory.RunAsync();
        Assert.Equal(before + 1, factory.Email.CountTo(email));
        var sent = factory.Email.LatestTo(email);
        Assert.Equal("2 new job requirements in your email", sent.Subject);
        Assert.Contains("Senior .NET Developer", sent.TextBody);
        Assert.Contains("Project Manager", sent.TextBody);
        Assert.Contains("https://app.example.test/job-emails", sent.TextBody);
        Assert.Contains("From Dana Lee", sent.TextBody);

        // What has been emailed is not emailed again.
        await factory.WithDbAsync(async db =>
        {
            await db.Set<MailSettings>().Where(s => s.ForwardKey == address.Substring(0, 16)).ExecuteUpdateAsync(u => u.SetProperty(s => s.DigestRanOn, DateOnly.FromDateTime(DateTime.UtcNow.AddDays(-2))));
            return 0;
        });
        await factory.RunAsync();
        Assert.Equal(before + 1, factory.Email.CountTo(email));

        // Switched off: no run for this account at all.
        await client.PutAsJsonAsync($"{Url}/digest", new { on = false, hour = 0, timeZone = "America/Chicago" });
        await factory.ForwardAsync(MailSamples.Email(address, id: "<digest-3@x.example>", subject: "Hiring for Data Engineer at Contoso"));
        await factory.WithDbAsync(async db =>
        {
            await db.Set<MailSettings>().Where(s => s.ForwardKey == address.Substring(0, 16)).ExecuteUpdateAsync(u => u.SetProperty(s => s.DigestRanOn, DateOnly.FromDateTime(DateTime.UtcNow.AddDays(-2))));
            return 0;
        });
        await factory.RunAsync();
        Assert.Equal(before + 1, factory.Email.CountTo(email));
    }

    [Fact]
    public async Task Gmail_is_connected_with_the_persons_own_permission_read_and_given_up()
    {
        var (client, userId, _) = await factory.NewAccountAsync();
        Assert.True((await (await client.GetAsync(Url)).ReadJsonAsync())["gmail"]!["available"]!.GetValue<bool>());
        await (await client.PostAsync($"{Url}/check", null)).AssertProblemAsync(HttpStatusCode.Conflict, "gmail_not_connected");

        var url = new Uri((await (await client.GetAsync($"{Url}/gmail/connect")).ReadJsonAsync())["url"]!.GetValue<string>());
        var query = System.Web.HttpUtility.ParseQueryString(url.Query);
        Assert.Equal("https://app.example.test/api/v1/mail/gmail/callback", query["redirect_uri"]);
        var state = query["state"]!;
        Assert.DoesNotContain(userId.ToString("N"), state); // who asked is not readable in it

        async Task<string> ReturnAsync(HttpClient who, string q)
        {
            var response = await who.GetAsync($"{Url}/gmail/callback?{q}");
            Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
            return response.Headers.Location!.ToString();
        }
        // Said no at Google; a note this application did not write; someone else's note; a code Google refuses.
        Assert.Equal("https://app.example.test/job-emails?gmail=declined", await ReturnAsync(client, "error=access_denied"));
        Assert.Equal("https://app.example.test/job-emails?gmail=expired", await ReturnAsync(client, "code=good-code&state=made-up"));
        var (other, _, _) = await factory.NewAccountAsync();
        Assert.Equal("https://app.example.test/job-emails?gmail=expired", await ReturnAsync(other, $"code=good-code&state={Uri.EscapeDataString(state)}"));
        Assert.False((await (await other.GetAsync(Url)).ReadJsonAsync())["gmail"]!["connected"]!.GetValue<bool>());
        Assert.Equal("https://app.example.test/job-emails?gmail=failed", await ReturnAsync(client, $"code=bad-code&state={Uri.EscapeDataString(state)}"));
        Assert.False((await (await client.GetAsync(Url)).ReadJsonAsync())["gmail"]!["connected"]!.GetValue<bool>());

        Assert.Equal("https://app.example.test/job-emails?gmail=connected", await ReturnAsync(client, $"code=good-code&state={Uri.EscapeDataString(state)}"));
        var gmail = (await (await client.GetAsync(Url)).ReadJsonAsync())["gmail"]!;
        Assert.Equal((true, "avery@gmail.example"), (gmail["connected"]!.GetValue<bool>(), gmail["address"]!.GetValue<string>()));
        // What Google gave is kept encrypted, and is never sent to the browser.
        var kept = await factory.WithDbAsync(db => db.Set<MailSettings>().Where(s => s.UserId == userId).Select(s => s.GmailToken).SingleAsync());
        Assert.DoesNotContain("refresh-token-1", kept);
        Assert.StartsWith("v1.", kept); // sealed with the key from outside the database, not with keys kept in it
        Assert.DoesNotContain("refresh-token-1", await (await client.GetAsync(Url)).Content.ReadAsStringAsync());

        // A look at the inbox: the requirement is kept, the rest is not; a second look reads only what is newer.
        factory.Gmail.Inbox.Clear();
        factory.Gmail.Inbox.Add(new GmailMessage("g1", "Dana Lee <dana@fabrikam-staffing.example>", "Urgent requirement - Senior .NET Developer | Austin, TX", MailSamples.Requirement, DateTime.UtcNow.AddHours(-3)));
        factory.Gmail.Inbox.Add(new GmailMessage("g2", "Northwind <shop@northwind.example>", "Your receipt", "Thanks for your order. Total: $4.50.", DateTime.UtcNow.AddHours(-2)));
        var looked = await (await client.PostAsync($"{Url}/check", null)).ReadJsonAsync();
        Assert.Equal((2, 1), (looked["checked"]!.GetValue<int>(), looked["found"]!.GetValue<int>()));
        Assert.Equal("refresh-token-1", factory.Gmail.Asked.Last().Token);
        var lead = Assert.Single((await (await client.GetAsync($"{Url}/leads")).ReadJsonAsync())["items"]!.AsArray())!;
        Assert.Equal(("gmail", "Senior .NET Developer"), (lead["source"]!.GetValue<string>(), lead["title"]!.GetValue<string>()));
        Assert.NotNull((await (await client.GetAsync(Url)).ReadJsonAsync())["gmail"]!["checkedAt"]);
        var again = await (await client.PostAsync($"{Url}/check", null)).ReadJsonAsync();
        Assert.Equal((0, 0), (again["checked"]!.GetValue<int>(), again["found"]!.GetValue<int>()));

        // Google no longer accepts the permission: the page is told to connect again. Then the day's checks run out.
        factory.Gmail.Fail = new GmailException("no", reconnect: true);
        try
        {
            await (await client.PostAsync($"{Url}/check", null)).AssertProblemAsync(HttpStatusCode.BadGateway, "gmail_failed");
            Assert.Contains("Connect Gmail again", (await (await client.GetAsync(Url)).ReadJsonAsync())["gmail"]!["problem"]!.GetValue<string>());
        }
        finally
        {
            factory.Gmail.Fail = null;
        }
        await (await client.PostAsync($"{Url}/check", null)).AssertProblemAsync(HttpStatusCode.TooManyRequests, "check_limit_reached");

        // Given up: Google is told, nothing of the connection is kept, and what was found stays.
        var off = await (await client.DeleteAsync($"{Url}/gmail")).ReadJsonAsync();
        Assert.False(off["gmail"]!["connected"]!.GetValue<bool>());
        Assert.Contains("refresh-token-1", factory.Gmail.Revoked);
        Assert.Null(await factory.WithDbAsync(db => db.Set<MailSettings>().Where(s => s.UserId == userId).Select(s => s.GmailToken).SingleAsync()));
        Assert.Single((await (await client.GetAsync($"{Url}/leads")).ReadJsonAsync())["items"]!.AsArray());
    }

    [Fact]
    public async Task Everything_kept_about_the_accounts_email_can_be_deleted_and_the_old_address_stops_working()
    {
        var (client, userId, _) = await factory.NewAccountAsync();
        var address = (await (await client.GetAsync(Url)).ReadJsonAsync())["forwardAddress"]!.GetValue<string>();
        await factory.ForwardAsync(MailSamples.Email(address, id: "<del-1@x.example>"));
        var id = (await (await client.GetAsync($"{Url}/leads")).ReadJsonAsync())["items"]![0]!["id"]!.GetValue<string>();
        var positionId = (await (await client.PostAsync($"{Url}/leads/{id}/add", null)).ReadJsonAsync())["positionId"]!.GetValue<string>();

        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync(Url)).StatusCode);
        Assert.Equal(0, await factory.WithDbAsync(db => db.Set<JobLead>().CountAsync(l => l.UserId == userId)));
        var fresh = (await (await client.GetAsync(Url)).ReadJsonAsync())["forwardAddress"]!.GetValue<string>();
        Assert.NotEqual(address, fresh);
        await factory.ForwardAsync(MailSamples.Email(address, id: "<del-2@x.example>"));
        Assert.Empty((await (await client.GetAsync($"{Url}/leads")).ReadJsonAsync())["items"]!.AsArray());
        // The job that was added is the person's own, and stays.
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync($"/api/v1/positions/{positionId}")).StatusCode);
    }

    [Fact]
    public async Task Only_so_much_forwarded_mail_is_taken_in_a_day_and_none_of_it_without_signing_in_is_readable()
    {
        var (client, _, _) = await factory.NewAccountAsync();
        var address = (await (await client.GetAsync(Url)).ReadJsonAsync())["forwardAddress"]!.GetValue<string>();
        for (var i = 0; i < 8; i++) await factory.ForwardAsync(MailSamples.Email(address, id: $"<flood-{i}@x.example>"));
        Assert.Equal(6, (await (await client.GetAsync($"{Url}/leads")).ReadJsonAsync())["items"]!.AsArray().Count);

        await (await factory.CreateClient().GetAsync(Url)).AssertProblemAsync(HttpStatusCode.Unauthorized, "unauthenticated");
        await (await factory.CreateClient().GetAsync($"{Url}/leads")).AssertProblemAsync(HttpStatusCode.Unauthorized, "unauthenticated");
    }
}

/// <summary>With the AI: it says what is a requirement, and what it says is checked against the email.</summary>
public class MailWithAiTests(MailWithAiFactory factory) : IClassFixture<MailWithAiFactory>
{
    private const string Url = "/api/v1/mail";

    [Fact]
    public async Task The_ai_decides_what_is_a_requirement_and_cannot_add_what_the_email_does_not_say()
    {
        var (client, _, _) = await factory.NewAccountAsync();
        var status = await (await client.GetAsync(Url)).ReadJsonAsync();
        Assert.True(status["readByAi"]!.GetValue<bool>());
        var address = status["forwardAddress"]!.GetValue<string>();

        // It names a company and a place the email does not contain: those are not kept, and what the email states is used.
        factory.Model!.Fail = false;
        factory.Model.Answer = """{ "is_job_requirement": true, "title": "Senior .NET Developer", "company": "Globex Corporation", "location": "Seattle, WA" }""";
        var asked = factory.Model.UserInputs.Count;
        await factory.ForwardAsync(MailSamples.Email(address, id: "<ai-1@x.example>"));
        var lead = Assert.Single((await (await client.GetAsync($"{Url}/leads")).ReadJsonAsync())["items"]!.AsArray())!;
        Assert.Equal(("ai", "Senior .NET Developer", "Contoso Bank", "Austin, TX (hybrid)"), (lead["method"]!.GetValue<string>(), lead["title"]!.GetValue<string>(), lead["company"]!.GetValue<string>(), lead["location"]!.GetValue<string>()));
        var sent = factory.Model.UserInputs[asked];
        // A reading is an AI run like any other: it shows in the account's allowance, and so counts towards everyone's daily total.
        Assert.Equal(1, (await (await client.GetAsync("/api/v1/ai-budget")).ReadJsonAsync())["used"]!.GetValue<int>());
        Assert.Contains("From: Dana Lee", sent);
        Assert.DoesNotContain("dana@fabrikam-staffing.example", sent);

        // It says an email is not a requirement: nothing is kept, even though the rules would have kept it.
        factory.Model.Answer = """{ "is_job_requirement": false, "title": "", "company": "", "location": "" }""";
        await factory.ForwardAsync(MailSamples.Email(address, id: "<ai-2@x.example>"));
        Assert.Single((await (await client.GetAsync($"{Url}/leads")).ReadJsonAsync())["items"]!.AsArray());

        // Mail with nothing about a job in it is not sent to the AI at all.
        asked = factory.Model.UserInputs.Count;
        await factory.ForwardAsync(MailSamples.Email(address, "Dinner on Friday?", "Are you free on Friday evening? We were thinking of the new place on 5th.", "<ai-3@x.example>"));
        Assert.Equal(asked, factory.Model.UserInputs.Count);

        // The AI fails: the rules are used, and the email is not lost.
        factory.Model.Fail = true;
        try
        {
            await factory.ForwardAsync(MailSamples.Email(address, "Opening: Project Manager | Remote", MailSamples.Requirement.Replace("Senior .NET Developer", "Project Manager"), "<ai-4@x.example>"));
        }
        finally
        {
            factory.Model.Fail = false;
        }
        var all = (await (await client.GetAsync($"{Url}/leads")).ReadJsonAsync())["items"]!.AsArray();
        Assert.Equal(2, all.Count);
        Assert.Contains(all, l => l!["title"]!.GetValue<string>() == "Project Manager" && l["method"]!.GetValue<string>() == "rules");
    }
}

/// <summary>Preparing a reply: the job, the tailored resume, the reply, and the draft left in the person's own Gmail.</summary>
public class MailPrepareTests(MailFactory factory) : IClassFixture<MailFactory>
{
    private const string Url = "/api/v1/mail";

    private async Task<HttpClient> ConnectedAsync(bool drafts = true)
    {
        var (client, _, _) = await factory.NewAccountAsync();
        factory.Gmail.AllowDrafts = drafts;
        var state = System.Web.HttpUtility.ParseQueryString(new Uri((await (await client.GetAsync($"{Url}/gmail/connect")).ReadJsonAsync())["url"]!.GetValue<string>()).Query)["state"]!;
        Assert.Equal(HttpStatusCode.Redirect, (await client.GetAsync($"{Url}/gmail/callback?code=good-code&state={Uri.EscapeDataString(state)}")).StatusCode);
        factory.Gmail.AllowDrafts = true;
        return client;
    }

    private static GmailMessage Message(string id, string from = "Dana Lee <dana@fabrikam-staffing.example>") =>
        new(id, from, "Urgent requirement - Senior .NET Developer | Austin, TX", MailSamples.Requirement, DateTime.UtcNow.AddMinutes(-30))
            { ThreadId = "thread-" + id, MessageIdHeader = $"<{id}@fabrikam-staffing.example>", ReplyTo = "Recruiting <jobs@fabrikam-staffing.example>" };

    [Fact]
    public async Task A_reply_is_prepared_and_left_as_a_draft_in_the_recruiters_conversation_and_nothing_is_sent()
    {
        var client = await ConnectedAsync();
        Assert.True((await (await client.GetAsync(Url)).ReadJsonAsync())["gmail"]!["canDraft"]!.GetValue<bool>());
        factory.Gmail.Inbox.Clear();
        factory.Gmail.Inbox.Add(Message("p1"));
        await client.PostAsync($"{Url}/check", null);
        var id = (await (await client.GetAsync($"{Url}/leads")).ReadJsonAsync())["items"]![0]!["id"]!.GetValue<string>();

        // Without a resume there is nothing to attach: it says what to do, and makes no draft.
        var drafts = factory.Gmail.Drafts.Count;
        await (await client.PostAsync($"{Url}/leads/{id}/prepare", null)).AssertProblemAsync(HttpStatusCode.Conflict, "base_resume_missing");
        Assert.Equal(drafts, factory.Gmail.Drafts.Count);

        await client.SetBaseResumeAsync();
        var prepared = await (await client.PostAsync($"{Url}/leads/{id}/prepare", null)).ReadJsonAsync();
        Assert.Equal(("added", true), (prepared["status"]!.GetValue<string>(), prepared["hasDraft"]!.GetValue<bool>()));
        Assert.NotNull(prepared["preparedAt"]);
        var positionId = prepared["positionId"]!.GetValue<string>();

        // The draft: to where they asked replies to go, in their conversation, answering their message, with the resume attached.
        var (token, draft) = factory.Gmail.Drafts[^1];
        Assert.Equal(drafts + 1, factory.Gmail.Drafts.Count);
        Assert.Equal("refresh-token-1", token);
        Assert.Equal(("jobs@fabrikam-staffing.example", "Re: Urgent requirement - Senior .NET Developer | Austin, TX", "thread-p1", "<p1@fabrikam-staffing.example>"),
            (draft.To, draft.Subject, draft.ThreadId, draft.InReplyTo));
        Assert.NotNull(draft.Attachment);
        Assert.EndsWith(".docx", draft.Attachment!.FileName);
        Assert.True(draft.Attachment.Bytes.Length > 1_000);
        Assert.Equal((byte)'P', draft.Attachment.Bytes[0]); // a Word file is a zip
        // The reply is the one kept on the job, and the job has what was made for it.
        var kept = await (await client.GetAsync($"/api/v1/positions/{positionId}/reply")).ReadJsonAsync();
        Assert.Equal(kept["reply"]!["body"]!.GetValue<string>(), draft.Body);
        var row = (await (await client.GetAsync("/api/v1/positions")).ReadJsonAsync())["items"]!.AsArray().Single()!;
        Assert.True(row["hasReply"]!.GetValue<bool>());

        // Asked again: the same job, the resume is not tailored a second time, and the draft is made afresh.
        var tailored = row["tailoredCount"]!.GetValue<int>();
        var again = await (await client.PostAsync($"{Url}/leads/{id}/prepare", null)).ReadJsonAsync();
        Assert.Equal(positionId, again["positionId"]!.GetValue<string>());
        Assert.Equal(tailored, (await (await client.GetAsync("/api/v1/positions")).ReadJsonAsync())["items"]!.AsArray().Single()!["tailoredCount"]!.GetValue<int>());

        // Someone else cannot have it prepared.
        var (other, _, _) = await factory.NewAccountAsync();
        Assert.Equal(HttpStatusCode.NotFound, (await other.PostAsync($"{Url}/leads/{id}/prepare", null)).StatusCode);
    }

    [Fact]
    public async Task Without_permission_for_drafts_or_when_gmail_refuses_the_reply_is_still_prepared_and_says_where_it_is()
    {
        // Connected for reading only: prepared, with no draft, and told how to allow drafts.
        var readOnly = await ConnectedAsync(drafts: false);
        Assert.False((await (await readOnly.GetAsync(Url)).ReadJsonAsync())["gmail"]!["canDraft"]!.GetValue<bool>());
        await readOnly.SetBaseResumeAsync();
        factory.Gmail.Inbox.Clear();
        factory.Gmail.Inbox.Add(Message("p2"));
        await readOnly.PostAsync($"{Url}/check", null);
        var id = (await (await readOnly.GetAsync($"{Url}/leads")).ReadJsonAsync())["items"]![0]!["id"]!.GetValue<string>();
        var drafts = factory.Gmail.Drafts.Count;
        var prepared = await (await readOnly.PostAsync($"{Url}/leads/{id}/prepare", null)).ReadJsonAsync();
        Assert.False(prepared["hasDraft"]!.GetValue<bool>());
        Assert.Equal(drafts, factory.Gmail.Drafts.Count);
        Assert.Contains(prepared["prepNotes"]!.AsArray(), n => n!.GetValue<string>().Contains("Connect Gmail again and allow drafts"));
        Assert.NotNull((await (await readOnly.GetAsync($"/api/v1/positions/{prepared["positionId"]!.GetValue<string>()}/reply")).ReadJsonAsync())["reply"]);

        // Allowed, but Gmail refuses: the reply is kept and the person is told; the connection is marked to be made again.
        var client = await ConnectedAsync();
        await client.SetBaseResumeAsync();
        factory.Gmail.Inbox.Clear();
        factory.Gmail.Inbox.Add(Message("p3"));
        await client.PostAsync($"{Url}/check", null);
        var second = (await (await client.GetAsync($"{Url}/leads")).ReadJsonAsync())["items"]![0]!["id"]!.GetValue<string>();
        factory.Gmail.FailDraft = new GmailException("no", reconnect: true);
        try
        {
            var failed = await (await client.PostAsync($"{Url}/leads/{second}/prepare", null)).ReadJsonAsync();
            Assert.False(failed["hasDraft"]!.GetValue<bool>());
            Assert.Contains(failed["prepNotes"]!.AsArray(), n => n!.GetValue<string>().Contains("could not be put in Gmail"));
        }
        finally
        {
            factory.Gmail.FailDraft = null;
        }
        var gmail = (await (await client.GetAsync(Url)).ReadJsonAsync())["gmail"]!;
        Assert.Equal((false, true), (gmail["canDraft"]!.GetValue<bool>(), gmail["problem"]!.GetValue<string>().Contains("Connect Gmail again")));
    }

    [Fact]
    public async Task A_draft_never_goes_to_the_person_themselves()
    {
        // An email the person forwarded to themselves by hand: the sender is them. The recruiter's address in the text is used.
        var client = await ConnectedAsync();
        await client.SetBaseResumeAsync();
        factory.Gmail.Inbox.Clear();
        factory.Gmail.Inbox.Add(new GmailMessage("p4", "Avery <avery@gmail.example>", "Fwd: Opening: QA Lead | Remote",
            MailSamples.Requirement.Replace("Senior .NET Developer", "QA Lead") + "\nReply to dana@fabrikam-staffing.example with your resume.", DateTime.UtcNow.AddMinutes(-20)));
        await client.PostAsync($"{Url}/check", null);
        var id = (await (await client.GetAsync($"{Url}/leads")).ReadJsonAsync())["items"]![0]!["id"]!.GetValue<string>();
        var prepared = await (await client.PostAsync($"{Url}/leads/{id}/prepare", null)).ReadJsonAsync();
        if (prepared["hasDraft"]!.GetValue<bool>()) Assert.Equal("dana@fabrikam-staffing.example", factory.Gmail.Drafts[^1].Draft.To);
        else Assert.Contains(prepared["prepNotes"]!.AsArray(), n => n!.GetValue<string>().Contains("recruiter's address could not be found"));
        Assert.DoesNotContain(factory.Gmail.Drafts, d => d.Draft.To == "avery@gmail.example");
    }

    [Fact]
    public async Task With_the_rule_on_a_check_names_the_new_requirements_that_name_enough_top_strengths()
    {
        var client = await ConnectedAsync();
        foreach (var bad in new object?[] { new { }, new { on = true }, new { on = true, minTopStrengths = 0 }, new { on = true, minTopStrengths = 6 }, new { minTopStrengths = 2 } })
            await (await client.PutAsJsonAsync($"{Url}/auto-prepare", bad)).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        var etag = (await client.GetAsync("/api/v1/profile")).ETagOf();
        static object Skill(string name, bool top) => new { name, level = "advanced", years = 5, topStrength = top };
        var saved = await client.SendJsonAsync(HttpMethod.Put, "/api/v1/profile", new { fullName = "Avery Example", skills = new[] { Skill("C#", true), Skill("Azure", true), Skill("Kubernetes", true), Skill("SQL Server", false) } }, etag);
        Assert.True(saved.IsSuccessStatusCode, await saved.Content.ReadAsStringAsync());

        // Off: a check finds requirements and asks for nothing to be prepared.
        factory.Gmail.Inbox.Clear();
        factory.Gmail.Inbox.Add(Message("a1"));
        var off = await (await client.PostAsync($"{Url}/check", null)).ReadJsonAsync();
        Assert.Equal((1, 0), (off["found"]!.GetValue<int>(), off["toPrepare"]!.AsArray().Count));

        // On, for two top strengths: the one that names C# and Azure is named; the one that names neither is not.
        var set = await (await client.PutAsJsonAsync($"{Url}/auto-prepare", new { on = true, minTopStrengths = 2 })).ReadJsonAsync();
        Assert.Equal((true, 2), (set["auto"]!["on"]!.GetValue<bool>(), set["auto"]!["minTopStrengths"]!.GetValue<int>()));
        factory.Gmail.Inbox.Add(Message("a2") with { ReceivedAt = DateTime.UtcNow.AddSeconds(5) });
        factory.Gmail.Inbox.Add(new GmailMessage("a3", "Lee <lee@x.example>", "Opening: Forklift Driver | Dallas, TX",
            "We have an opening for a Forklift Driver with our client. Location: Dallas, TX. Duration: 6 months. Must have 2 years of experience in a warehouse. Please send your resume.", DateTime.UtcNow.AddSeconds(6)));
        var on = await (await client.PostAsync($"{Url}/check", null)).ReadJsonAsync();
        Assert.Equal(2, on["found"]!.GetValue<int>());
        var leads = (await (await client.GetAsync($"{Url}/leads")).ReadJsonAsync())["items"]!.AsArray();
        var match = leads.Single(l => l!["title"]!.GetValue<string>() == "Senior .NET Developer" && l["id"]!.GetValue<string>() == on["toPrepare"]![0]!.GetValue<string>())!;
        Assert.Single(on["toPrepare"]!.AsArray());
        Assert.Equal(2, match["topStrengthsNamed"]!.GetValue<int>());
        Assert.Equal(0, leads.Single(l => l!["title"]!.GetValue<string>() == "Forklift Driver")!["topStrengthsNamed"]!.GetValue<int>());
    }

    [Fact]
    public async Task The_promotions_switch_is_off_by_default_can_be_set_and_needs_an_account()
    {
        var client = await ConnectedAsync();
        Assert.False((await (await client.GetAsync(Url)).ReadJsonAsync())["gmail"]!["includePromotions"]!.GetValue<bool>());
        await (await client.PutAsJsonAsync($"{Url}/gmail/promotions", new { })).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        var on = await (await client.PutAsJsonAsync($"{Url}/gmail/promotions", new { on = true })).ReadJsonAsync();
        Assert.True(on["gmail"]!["includePromotions"]!.GetValue<bool>());
        Assert.True((await (await client.GetAsync(Url)).ReadJsonAsync())["gmail"]!["includePromotions"]!.GetValue<bool>());
        var off = await (await client.PutAsJsonAsync($"{Url}/gmail/promotions", new { on = false })).ReadJsonAsync();
        Assert.False(off["gmail"]!["includePromotions"]!.GetValue<bool>());

        var anonymous = factory.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost"), AllowAutoRedirect = false });
        anonymous.DefaultRequestHeaders.Add("X-CareerStudio-Client", "web");
        await (await anonymous.PutAsJsonAsync($"{Url}/gmail/promotions", new { on = true })).AssertProblemAsync(HttpStatusCode.Unauthorized, "unauthenticated");
    }

    [Fact]
    public async Task A_check_reads_promotions_separately_only_when_the_switch_is_on()
    {
        var client = await ConnectedAsync();
        factory.Gmail.Inbox.Clear();
        factory.Gmail.Promotions.Clear();
        factory.Gmail.PromotionCaps.Clear();
        factory.Gmail.Inbox.Add(Message("m1"));
        factory.Gmail.Promotions.Add(Message("pr1") with { Subject = "Urgent requirement - Senior .NET Developer | Dallas, TX" });
        var off = await (await client.PostAsync($"{Url}/check", null)).ReadJsonAsync();
        Assert.Equal(1, off["checked"]!.GetValue<int>());
        Assert.Empty(factory.Gmail.PromotionCaps);

        await client.PutAsJsonAsync($"{Url}/gmail/promotions", new { on = true });
        factory.Gmail.Inbox.Add(Message("m2") with { ReceivedAt = DateTime.UtcNow.AddSeconds(5) });
        factory.Gmail.Promotions.Add(Message("m2") with { ReceivedAt = DateTime.UtcNow.AddSeconds(5) });
        factory.Gmail.Promotions.Add(Message("pr2") with { ReceivedAt = DateTime.UtcNow.AddSeconds(6) });
        var on = await (await client.PostAsync($"{Url}/check", null)).ReadJsonAsync();
        Assert.Equal(2, on["checked"]!.GetValue<int>());
        Assert.Equal([25], factory.Gmail.PromotionCaps);
    }

    [Fact]
    public async Task A_job_made_from_an_email_carries_that_email_to_its_reply_tab_and_other_jobs_and_people_get_nothing()
    {
        var client = await ConnectedAsync();
        factory.Gmail.Inbox.Clear();
        factory.Gmail.Inbox.Add(Message("pf1"));
        await client.PostAsync($"{Url}/check", null);
        var id = (await (await client.GetAsync($"{Url}/leads")).ReadJsonAsync())["items"]![0]!["id"]!.GetValue<string>();

        // Just added as a job: the email is there to reply to, with nothing written or drafted yet.
        var added = await (await client.PostAsync($"{Url}/leads/{id}/add", null)).ReadJsonAsync();
        var positionId = added["positionId"]!.GetValue<string>();
        var before = await (await client.GetAsync($"/api/v1/positions/{positionId}/reply")).ReadJsonAsync();
        Assert.Null(before["reply"]);
        var source = before["sourceEmail"]!;
        Assert.Equal(("Dana Lee", "dana@fabrikam-staffing.example", "jobs@fabrikam-staffing.example", "Urgent requirement - Senior .NET Developer | Austin, TX", false),
            (source["fromName"]!.GetValue<string>(), source["fromAddress"]!.GetValue<string>(), source["replyTo"]!.GetValue<string>(), source["subject"]!.GetValue<string>(), source["hasDraft"]!.GetValue<bool>()));
        Assert.Contains("Senior .NET Developer", source["body"]!.GetValue<string>());
        Assert.NotNull(source["receivedAt"]);
        Assert.Equal(id, source["leadId"]!.GetValue<string>());
        var detail = await (await client.GetAsync($"/api/v1/positions/{positionId}")).ReadJsonAsync();
        Assert.Equal(source["subject"]!.GetValue<string>(), detail["sourceEmail"]!["subject"]!.GetValue<string>());

        // Prepared in one call: it comes back with the job's id once the reply is written, and the Reply tab then holds both.
        await client.SetBaseResumeAsync();
        var prepared = await (await client.PostAsync($"{Url}/leads/{id}/prepare", null)).ReadJsonAsync();
        Assert.Equal(positionId, prepared["positionId"]!.GetValue<string>());
        var after = await (await client.GetAsync($"/api/v1/positions/{positionId}/reply")).ReadJsonAsync();
        Assert.NotNull(after["reply"]!["body"]);
        Assert.True(after["sourceEmail"]!["hasDraft"]!.GetValue<bool>());
        Assert.NotNull(after["sourceEmail"]!["preparedAt"]);

        // A job that did not come from email has none of it; someone else is told the job does not exist.
        var own = (await client.CreatePositionAsync())["id"]!.GetValue<string>();
        Assert.Null((await (await client.GetAsync($"/api/v1/positions/{own}/reply")).ReadJsonAsync())["sourceEmail"]);
        Assert.Null((await (await client.GetAsync($"/api/v1/positions/{own}")).ReadJsonAsync())["sourceEmail"]);
        var (other, _, _) = await factory.NewAccountAsync();
        Assert.Equal(HttpStatusCode.NotFound, (await other.GetAsync($"/api/v1/positions/{positionId}/reply")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await other.GetAsync($"/api/v1/positions/{positionId}")).StatusCode);
    }
}
