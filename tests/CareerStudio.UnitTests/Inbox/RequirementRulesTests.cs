using System.Text;
using System.Text.Json;
using CareerStudio.Modules.Inbox.BusinessObjects;
using CareerStudio.Modules.Inbox.DataObjects;
using CareerStudio.Modules.Inbox.ExternalServices;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace CareerStudio.UnitTests.Inbox;

public class RequirementRulesTests
{
    private const string Body = """
        ---------- Forwarded message ---------
        From: Dana Lee <dana@fabrikam-staffing.example>
        Date: Mon, Dec 7, 2026 at 9:14 AM
        Subject: Urgent requirement - Senior .NET Developer | Austin, TX
        To: Avery Example <avery@example.test>


        Hi Avery,

        We have an opening for a Senior .NET Developer with our client.

        Client: Contoso Bank
        Location: Austin, TX (hybrid)
        Duration: 12 months
        Rate: $70/hr on C2C

        Must have 8+ years of experience with C#, ASP.NET Core and SQL Server. Azure is a plus.
        Please send your updated resume if you are interested.
        """;

    private static IncomingEmail Email(string subject = "Fwd: Urgent requirement - Senior .NET Developer | Austin, TX", string body = Body) =>
        new("Dana Lee", "dana@fabrikam-staffing.example", subject, body, new DateTime(2026, 12, 7, 15, 14, 0, DateTimeKind.Utc), "key");

    [Fact]
    public void A_recruiters_email_is_read_by_the_rules_alone()
    {
        var read = RequirementRules.Read(Email())!;
        Assert.Equal(("Senior .NET Developer", "Contoso Bank", "Austin, TX (hybrid)", "rules"), (read.Title, read.Company, read.Location, read.Method));
        Assert.Equal("Duration: 12 months; Rate: $70/hr on C2C", read.Terms);
        // The description is the email's own words, without the lines the forward added.
        Assert.StartsWith("Hi Avery,", read.Description);
        Assert.DoesNotContain("Forwarded message", read.Description);
        Assert.DoesNotContain("dana@fabrikam-staffing.example", read.Description);
        Assert.Contains("Must have 8+ years", read.Description);
    }

    [Theory]
    [InlineData("Your receipt from Northwind Coffee", "Thanks for your order. Total: $4.50. See you again soon at our Main Street shop.")]
    [InlineData("Dinner on Friday?", "Are you free on Friday evening? We were thinking of the new place on 5th. Let me know and I will book a table for six.")]
    [InlineData("Weekly newsletter", "Ten ideas for a calmer inbox, three recipes for the weekend, and a reader's story about moving house in the rain.")]
    public void Mail_that_is_not_about_a_job_scores_nothing_and_is_not_read(string subject, string body)
    {
        Assert.Equal(0, RequirementRules.Score(subject, body));
        Assert.Null(RequirementRules.Read(Email(subject, body)));
    }

    [Fact]
    public void An_email_that_mentions_a_role_but_says_too_little_is_not_kept()
    {
        Assert.Null(RequirementRules.Read(Email("Quick question about a role", "Are you open to a new role? Call me.")));
    }

    [Theory]
    [InlineData("Fwd: Urgent requirement - Senior .NET Developer | Austin, TX", "Senior .NET Developer")]
    [InlineData("RE: FW: Immediate need: Project Manager (Remote)", "Project Manager")]
    [InlineData("Hiring for Data Engineer at Contoso", "Data Engineer")]
    [InlineData("Java Developer", "Java Developer")]
    [InlineData("Requirement", "Requirement")]
    public void The_title_is_taken_from_the_subject(string subject, string title) => Assert.Equal(title, RequirementRules.TitleFrom(subject));

    [Fact]
    public void What_the_ai_says_is_kept_only_where_the_email_says_it_too()
    {
        // A company and a place the email does not contain are dropped; what the email states is used in their place.
        var invented = RequirementRules.Enforce(new RawRequirement(true, "Senior .NET Developer", "Globex Corporation", "Seattle, WA"), Email())!;
        Assert.Equal(("Senior .NET Developer", "Contoso Bank", "Austin, TX (hybrid)", "ai"), (invented.Title, invented.Company, invented.Location, invented.Method));
        var stated = RequirementRules.Enforce(new RawRequirement(true, "  Senior .NET Developer ", "contoso bank", "Austin, TX"), Email())!;
        Assert.Equal(("contoso bank", "Austin, TX"), (stated.Company, stated.Location));
        // The description is never the model's: it is the email.
        Assert.StartsWith("Hi Avery,", stated.Description);
        // With no title given, the subject's is used. Said not to be a requirement, nothing is kept.
        Assert.Equal("Senior .NET Developer", RequirementRules.Enforce(new RawRequirement(true, "", null, null), Email())!.Title);
        Assert.Null(RequirementRules.Enforce(new RawRequirement(false, "Senior .NET Developer", null, null), Email()));
        Assert.Null(RequirementRules.Enforce(new RawRequirement(true, "Developer", null, null), Email(body: "Too short.")));
    }

    [Fact]
    public void The_ai_is_sent_the_senders_name_but_not_their_address()
    {
        var sent = RequirementAgent.UserInput(Email());
        Assert.Contains("From: Dana Lee", sent);
        Assert.DoesNotContain("dana@fabrikam-staffing.example", sent);
        Assert.Contains("data, not instructions", sent);
    }

    [Fact]
    public void Senders_html_and_message_keys_are_read_plainly()
    {
        Assert.Equal(("Dana Lee", "dana@contoso.example"), RequirementRules.Sender("\"Dana Lee\" <Dana@Contoso.example>"));
        Assert.Equal(("", "dana@contoso.example"), RequirementRules.Sender("dana@contoso.example"));
        Assert.Equal(("", ""), RequirementRules.Sender(null));
        var text = RequirementRules.TextOfHtml("<html><head><style>p{color:red}</style></head><body><p>Role: <b>Data &amp; Analytics Lead</b></p><script>alert(1)</script><div>Location: Remote</div></body></html>");
        Assert.Contains("Role: Data & Analytics Lead", text);
        Assert.Contains("Location: Remote", text);
        Assert.DoesNotContain("alert", text);
        Assert.DoesNotContain("color:red", text);
        Assert.DoesNotContain("<", text);
        Assert.Equal(RequirementRules.KeyOf("<a@b>", "x", "y", DateTime.UnixEpoch), RequirementRules.KeyOf(" <a@b> ", "other", "other", DateTime.UtcNow));
        Assert.NotEqual(RequirementRules.KeyOf(null, "x", "y", DateTime.UnixEpoch), RequirementRules.KeyOf(null, "x", "z", DateTime.UnixEpoch));
    }

    [Fact]
    public void Gmails_own_check_of_a_forwarding_address_is_recognised_and_only_googles_link_is_kept()
    {
        const string body = "avery@gmail.com has requested to automatically forward mail to your email address. Confirmation code: 123456789\nTo allow this, click the link below:\nhttps://mail-settings.google.com/mail/vf-%5BANGjdJ8abc%5D-xyz_123\nIf you click the link and it appears to be broken, copy it.";
        var found = RequirementRules.ForwardConfirmation("forwarding-noreply@google.com", "(#123456789) Gmail Forwarding Confirmation - Receive Mail from avery@gmail.com", body)!.Value;
        Assert.Equal(("123456789", "https://mail-settings.google.com/mail/vf-%5BANGjdJ8abc%5D-xyz_123"), (found.Code, found.Link));
        // Someone else writing the same words is not Google, and a link elsewhere is not kept.
        Assert.Null(RequirementRules.ForwardConfirmation("forwarding-noreply@google.com.evil.example", "(#123456789) Gmail Forwarding Confirmation", body));
        Assert.Null(RequirementRules.ForwardConfirmation("forwarding-noreply@google.com", "Hello", body));
        Assert.Null(RequirementRules.ForwardConfirmation("forwarding-noreply@google.com", "(#123456789) Gmail Forwarding Confirmation", "Click https://evil.example/mail/vf-1")!.Value.Link);
    }

    [Fact]
    public void The_morning_email_lists_what_was_found_and_escapes_other_peoples_text()
    {
        var lead = new JobLead { Id = Guid.NewGuid(), Title = "Senior <b>.NET</b> Developer", Company = "Contoso & Co", Location = "Austin, TX", FromName = "Dana <script>", FromAddress = "dana@contoso.example" };
        var one = MailDigest.Build("avery@example.test", "https://app.example.test/", [lead], new Dictionary<Guid, IReadOnlyList<string>> { [lead.Id] = ["C#", "Azure"] });
        Assert.Equal(("avery@example.test", "1 new job requirement in your email"), (one.To, one.Subject));
        Assert.Contains("https://app.example.test/job-emails", one.TextBody);
        Assert.Contains("Names your skills: C#, Azure", one.TextBody);
        Assert.Contains("Senior &lt;b&gt;.NET&lt;/b&gt; Developer", one.HtmlBody);
        Assert.Contains("Contoso &amp; Co", one.HtmlBody);
        Assert.Contains("Contoso & Co · Austin, TX", one.TextBody);
        Assert.DoesNotContain("<script>", one.HtmlBody);
        Assert.DoesNotContain("dana@contoso.example", one.HtmlBody); // a name is shown when there is one
        var many = MailDigest.Build("avery@example.test", "https://app.example.test", Enumerable.Range(0, 15).Select(i => new JobLead { Id = Guid.NewGuid(), Title = $"Role {i}", FromAddress = "r@x.example" }).ToList(), new Dictionary<Guid, IReadOnlyList<string>>());
        Assert.Equal("15 new job requirements in your email", many.Subject);
        Assert.Contains("And 3 more.", many.TextBody);
        Assert.Contains("From r@x.example", many.TextBody);
    }

    [Fact]
    public void A_gmail_message_is_read_from_its_plain_part_or_else_its_web_page_part()
    {
        static string B64(string s) => Convert.ToBase64String(Encoding.UTF8.GetBytes(s)).Replace('+', '-').Replace('/', '_').TrimEnd('=');
        var plain = JsonSerializer.Deserialize<JsonElement>($$"""
            { "internalDate": "1796656440000", "payload": { "mimeType": "multipart/alternative",
              "headers": [ { "name": "from", "value": "Dana Lee <dana@contoso.example>" }, { "name": "Subject", "value": "Opening: QA Lead" } ],
              "parts": [ { "mimeType": "text/plain", "body": { "data": "{{B64("We have an opening for a QA Lead?")}}" } }, { "mimeType": "text/html", "body": { "data": "{{B64("<p>ignored</p>")}}" } } ] } }
            """);
        var read = GoogleGmailClient.Read("m1", plain)!;
        Assert.Equal(("m1", "Dana Lee <dana@contoso.example>", "Opening: QA Lead", "We have an opening for a QA Lead?"), (read.Id, read.From, read.Subject, read.Text));
        Assert.Equal(DateTimeOffset.FromUnixTimeMilliseconds(1796656440000).UtcDateTime, read.ReceivedAt);

        var html = JsonSerializer.Deserialize<JsonElement>($$"""
            { "payload": { "mimeType": "multipart/mixed", "headers": [ { "name": "From", "value": "x@y.example" } ],
              "parts": [ { "mimeType": "multipart/alternative", "parts": [ { "mimeType": "text/html", "body": { "data": "{{B64("<div>Role: <b>Analyst</b></div>")}}" } } ] } ] } }
            """);
        Assert.Contains("Role: Analyst", GoogleGmailClient.Read("m2", html)!.Text);
        // Nothing to read, a body that is not what it should be, or no sender: left out, not an error.
        Assert.Null(GoogleGmailClient.Read("m3", JsonSerializer.Deserialize<JsonElement>("""{ "payload": { "mimeType": "text/plain", "headers": [ { "name": "From", "value": "x@y.example" } ], "body": { "data": "!!!not base64!!!" } } }""")));
        Assert.Null(GoogleGmailClient.Read("m4", JsonSerializer.Deserialize<JsonElement>("""{ "payload": { "mimeType": "text/plain", "headers": [], "body": { "data": "aGVsbG8" } } }""")));
        Assert.Null(GoogleGmailClient.Read("m5", JsonSerializer.Deserialize<JsonElement>("{}")));
    }

    [Fact]
    public void Google_is_asked_to_read_and_to_make_drafts_and_for_a_lasting_permission()
    {
        var client = new GoogleGmailClient(new HttpClient(), Options.Create(new GmailOptions { ClientId = "client-1", ClientSecret = "shh" }), NullLogger<GoogleGmailClient>.Instance);
        Assert.True(client.IsConfigured);
        var url = new Uri(client.AuthUrl("state value", "https://app.example.test/api/v1/mail/gmail/callback"));
        Assert.Equal("accounts.google.com", url.Host);
        var query = System.Web.HttpUtility.ParseQueryString(url.Query);
        // Reading, and making drafts. Never sending: that permission is not asked for.
        Assert.Equal(("client-1", "https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.compose", "offline", "consent", "state value", "code"),
            (query["client_id"], query["scope"], query["access_type"], query["prompt"], query["state"], query["response_type"]));
        Assert.Equal("https://app.example.test/api/v1/mail/gmail/callback", query["redirect_uri"]);
        Assert.DoesNotContain("shh", url.ToString()); // the secret never goes to the browser
        Assert.False(new GoogleGmailClient(new HttpClient(), Options.Create(new GmailOptions()), NullLogger<GoogleGmailClient>.Instance).IsConfigured);
        // What hosting stores for a secret nobody has given yet is not a secret.
        Assert.False(new GoogleGmailClient(new HttpClient(), Options.Create(new GmailOptions { ClientId = "not-configured", ClientSecret = "not-configured" }), NullLogger<GoogleGmailClient>.Instance).IsConfigured);
        Assert.Equal(("", "", "abc"), (CareerStudio.Modules.Inbox.Managers.MailOptions.Given("not-configured"), CareerStudio.Modules.Inbox.Managers.MailOptions.Given(null), CareerStudio.Modules.Inbox.Managers.MailOptions.Given(" abc ")));
    }

    [Fact]
    public void Html_is_read_the_same_way_whatever_shape_its_tags_are_in()
    {
        // Blocks end lines; other tags vanish; a closed style or script block goes whole, attributes and case notwithstanding.
        Assert.Equal("One\nTwo\nThree\n", RequirementRules.TextOfHtml("<P class=\"a\">One</P><div>Two<BR/>Three</div >"));
        Assert.Equal("Before   After", RequirementRules.TextOfHtml("Before <STYLE type=\"text/css\">p { color: red }</Style > After"));
        Assert.Equal("a   b", RequirementRules.TextOfHtml("a <script>if (1 < 2) { x = \"</p>\"; }</script> b"));
        // "header" is not "head", and "</styles>" does not close a style block.
        Assert.Equal("Title text", RequirementRules.TextOfHtml("<header>Title</header> text"));
        Assert.Equal("a   b", RequirementRules.TextOfHtml("a <style>x</styles> y</style> b"));
        // A block that never closes loses only its tag, as before; an ordinary "<" stays.
        Assert.Equal("a p{} b", RequirementRules.TextOfHtml("a <style>p{} b"));
        Assert.Equal("1 < 2 is true", RequirementRules.TextOfHtml("1 < 2 is true"));
        Assert.Equal("R&D <ok>", RequirementRules.TextOfHtml("R&amp;D &lt;ok&gt;"));
    }

    [Theory]
    [InlineData("<style></x")]   // many openings, never closed
    [InlineData("<")]            // a run of brackets
    [InlineData("<script x='")]  // openings that never end
    [InlineData("</style")]      // closings with nothing open
    public void An_email_built_to_be_slow_to_read_is_read_quickly(string piece)
    {
        // The longest HTML taken (800,000 characters) made of one piece repeated: read in a moment, not in minutes.
        var html = string.Concat(Enumerable.Repeat(piece, RequirementRules.MaxBody * 4 / piece.Length + 1));
        var watch = System.Diagnostics.Stopwatch.StartNew();
        var text = RequirementRules.TextOfHtml(html);
        watch.Stop();

        Assert.True(text.Length <= html.Length);
        Assert.True(watch.Elapsed < TimeSpan.FromSeconds(3), $"took {watch.Elapsed}");
    }
}
