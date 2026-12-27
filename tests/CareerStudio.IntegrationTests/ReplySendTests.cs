using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using CareerStudio.Modules.Inbox.DataObjects;
using CareerStudio.Modules.Inbox.ExternalServices;
using CareerStudio.Modules.Jobs.DataObjects;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace CareerStudio.IntegrationTests;

/// <summary>Records what would have been sent. It cannot reach Gmail.</summary>
public sealed class FakeMailSender : IMailSender
{
    public List<(string Token, DraftEmail Mail)> Sent { get; } = [];
    public MailSendFailure? Fail { get; set; }
    /// <summary>Something that goes wrong in an unexpected way (not a Gmail answer).</summary>
    public Exception? Throw { get; set; }
    public bool Enabled { get; set; } = true;
    /// <summary>How long a send takes, so two calls can overlap.</summary>
    public TimeSpan Delay { get; set; }

    public async Task<SentMail> SendAsync(string refreshToken, DraftEmail mail, CancellationToken ct)
    {
        if (Delay > TimeSpan.Zero) await Task.Delay(Delay, ct);
        if (Throw is { } boom) throw boom;
        if (Fail is { } failure) throw new MailSendException("fake failure", failure);
        lock (Sent) Sent.Add((refreshToken, mail));
        return new SentMail($"gmail-msg-{Sent.Count}");
    }
}

/// <summary>Sending the reply to a job email on the person's click: recipient, idempotency, limits, audit and refusals.</summary>
public partial class ReplySendTests(MailFactory factory) : IClassFixture<MailFactory>
{
    private const string Mail = "/api/v1/mail";

    private sealed record Ready(HttpClient Client, Guid UserId, string PositionId, Guid LeadId);

    private static GmailMessage Message(string id, string from = "Dana Lee <dana@fabrikam-staffing.example>", string? replyTo = "Recruiting <jobs@fabrikam-staffing.example>", int received = -30) =>
        new(id, from, "Urgent requirement - Senior .NET Developer | Austin, TX", MailSamples.Requirement + $"\nReference: {id}", DateTime.UtcNow.AddMinutes(received))
            { ThreadId = "thread-" + id, MessageIdHeader = $"<{id}@fabrikam-staffing.example>", ReplyTo = replyTo };

    /// <summary>An account with Gmail connected, a job email, its job and a stored reply; and, when asked, a tailored resume.</summary>
    private async Task<Ready> ReadyAsync(string id, bool connect = true, bool compose = true, bool tailored = true, string? from = null, string? replyTo = "Recruiting <jobs@fabrikam-staffing.example>", Ready? again = null)
    {
        // "again": the same person connects once more (after deleting their email data) and gets a new job email.
        var (client, userId) = again is null ? await NewAsync() : (again.Client, again.UserId);
        {
            factory.Gmail.AllowDrafts = compose;
            var state = System.Web.HttpUtility.ParseQueryString(new Uri((await (await client.GetAsync($"{Mail}/gmail/connect")).ReadJsonAsync())["url"]!.GetValue<string>()).Query)["state"]!;
            Assert.Equal(HttpStatusCode.Redirect, (await client.GetAsync($"{Mail}/gmail/callback?code=good-code&state={Uri.EscapeDataString(state)}")).StatusCode);
            factory.Gmail.AllowDrafts = true;
        }
        factory.Gmail.Inbox.Clear();
        factory.Gmail.Inbox.Add(from is null ? Message(id, replyTo: replyTo) : Message(id, from, replyTo));
        await client.PostAsync($"{Mail}/check", null);
        var leadId = (await (await client.GetAsync($"{Mail}/leads")).ReadJsonAsync())["items"]![0]!["id"]!.GetValue<string>();
        var prepared = await (await client.PostAsync($"{Mail}/leads/{leadId}/prepare", null)).ReadJsonAsync();
        var positionId = prepared["positionId"]!.GetValue<string>();
        // Not connected: the job email reached the person some other way; connect only to read it, then give Gmail up.
        if (!connect) await client.DeleteAsync($"{Mail}/gmail");
        if (tailored) await MakeTailoredAsync(client, positionId);
        // Preparing may already have tailored the resume with the changes that need no answer; "no tailored resume" is the state without one.
        else await factory.WithDbAsync(db => db.PositionTailorings.Where(t => t.PositionId == Guid.Parse(positionId)).ExecuteDeleteAsync());
        return new Ready(client, userId, positionId, Guid.Parse(leadId));
    }

    private async Task<(HttpClient, Guid)> NewAsync()
    {
        var (client, userId, _) = await factory.NewAccountAsync();
        await client.SetBaseResumeAsync();
        return (client, userId);
    }

    private async Task MakeTailoredAsync(HttpClient client, string positionId)
    {
        var (resume, _) = await client.CreateResumeAsync("Avery Example - Tailored");
        await factory.WithDbAsync(async db =>
        {
            var baseId = Guid.Parse(resume["id"]!.GetValue<string>());
            db.PositionTailorings.Add(new PositionTailoring
            {
                Id = Guid.CreateVersion7(), PositionId = Guid.Parse(positionId), BaseResumeId = baseId, BaseRevisionId = Guid.NewGuid(), Status = "applied", Method = "basic",
                ResultResumeId = baseId, CreatedAt = DateTime.UtcNow, DecidedAt = DateTime.UtcNow,
            });
            return await db.SaveChangesAsync();
        });
    }

    /// <summary>The body of one press of Send, with the token the preview gave: what the page sends.</summary>
    private async Task<object> B(Ready r, string key, string subject = "Re: Urgent requirement", string body = "Hello Dana, I am interested.\nThanks.") =>
        new { subject, body, clientKey = key, previewToken = await TokenAsync(r) };

    private Task<string> TokenAsync(Ready r) => TokenForAsync(r.Client, r.PositionId);

    private static async Task<string> TokenForAsync(HttpClient client, string positionId) =>
        (await (await client.GetAsync(Url(positionId, "send-preview"))).ReadJsonAsync())["previewToken"]?.GetValue<string>() ?? new string('0', 32) + "." + new string('0', 32); // none when nothing can be sent

    /// <summary>A body with a token of the right shape that was never issued: for the calls that must be refused before the token matters.</summary>
    private static object Raw(string key) => new { subject = "Re: x", body = "Hello.", clientKey = key, previewToken = new string('0', 32) + "." + new string('0', 32) };
    private static string Key() => "key-" + Guid.NewGuid().ToString("N");
    private static string Url(string positionId, string tail) => $"/api/v1/positions/{positionId}/reply/{tail}";

    [Fact]
    public async Task The_preview_shows_who_it_goes_to_the_subject_the_text_and_the_attachment_and_sending_is_one_click_after_it()
    {
        var r = await ReadyAsync("s1");
        var sentBeforePreview = factory.MailSender.Sent.Count;
        var preview = await (await r.Client.GetAsync(Url(r.PositionId, "send-preview"))).ReadJsonAsync();
        Assert.Equal("jobs@fabrikam-staffing.example", preview["to"]!.GetValue<string>()); // Reply-To wins over From
        Assert.Equal("Re: Urgent requirement - Senior .NET Developer | Austin, TX", preview["subject"]!.GetValue<string>());
        Assert.True(preview["canSend"]!.GetValue<bool>());
        Assert.EndsWith(".docx", preview["attachmentName"]!.GetValue<string>());
        // The default job email asks for replies at another address of the same company than the one who wrote: one "check it" warning, nothing else.
        Assert.Equal("address", preview["replyToCheck"]!.GetValue<string>());
        Assert.Single(preview["warnings"]!.AsArray());
        Assert.NotEmpty(preview["body"]!.GetValue<string>());
        Assert.Equal(sentBeforePreview, factory.MailSender.Sent.Count); // a preview sends nothing

        var before = factory.MailSender.Sent.Count;
        var response = await r.Client.PostAsJsonAsync(Url(r.PositionId, "send"), await B(r, Key(), body: "My edited reply."));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var sent = await response.ReadJsonAsync();
        Assert.Equal(("sent", "jobs@fabrikam-staffing.example"), (sent["status"]!.GetValue<string>(), sent["to"]!.GetValue<string>()));
        Assert.Equal(before + 1, factory.MailSender.Sent.Count);
        var (token, mail) = factory.MailSender.Sent[^1];
        Assert.Equal("refresh-token-1", token);
        // The edited text, in their conversation, answering their message, with the tailored resume attached under a name the server made.
        Assert.Equal(("jobs@fabrikam-staffing.example", "My edited reply.", "thread-s1", "<s1@fabrikam-staffing.example>"), (mail.To, mail.Body, mail.ThreadId, mail.InReplyTo));
        Assert.Equal("Avery Example - Tailored.docx", mail.Attachment!.FileName);
        Assert.Equal((byte)'P', mail.Attachment.Bytes[0]);

        // The job now says so: applied, sent time, recipient, attachment.
        var job = await (await r.Client.GetAsync($"/api/v1/positions/{r.PositionId}")).ReadJsonAsync();
        Assert.Equal("applied", job["stage"]!.GetValue<string>());
        Assert.Equal(("jobs@fabrikam-staffing.example", "Avery Example - Tailored.docx"), (job["replySent"]!["to"]!.GetValue<string>(), job["replySent"]!["attachmentName"]!.GetValue<string>()));
        Assert.NotNull(job["replySent"]!["sentAt"]);
        Assert.NotNull(job["track"]!["replySentAt"]);
        Assert.NotNull((await (await r.Client.GetAsync($"/api/v1/positions/{r.PositionId}/reply")).ReadJsonAsync())["replySent"]);
    }

    [Fact]
    public async Task The_recipient_is_the_reply_to_else_the_sender_and_never_comes_from_the_request()
    {
        var noReplyTo = await ReadyAsync("r1", from: "Dana Lee <dana@fabrikam-staffing.example>", replyTo: null);
        Assert.Equal("dana@fabrikam-staffing.example", (await (await noReplyTo.Client.GetAsync(Url(noReplyTo.PositionId, "send-preview"))).ReadJsonAsync())["to"]!.GetValue<string>());
        await noReplyTo.Client.PostAsJsonAsync(Url(noReplyTo.PositionId, "send"), await B(noReplyTo, Key()));
        Assert.Equal("dana@fabrikam-staffing.example", factory.MailSender.Sent[^1].Mail.To);

        // A recipient in the body, in any spelling, is refused and nothing is sent.
        var r = await ReadyAsync("r2");
        var count = factory.MailSender.Sent.Count;
        foreach (var field in new[] { "to", "To", "recipient", "cc", "bcc", "leadId", "positionId" })
        {
            var body = new JsonObject { ["subject"] = "Re: x", ["body"] = "Hi", ["clientKey"] = Key(), [field] = "attacker@evil.example" };
            await (await r.Client.PostAsJsonAsync(Url(r.PositionId, "send"), body)).AssertProblemAsync(HttpStatusCode.BadRequest, "unexpected_field");
        }
        Assert.Equal(count, factory.MailSender.Sent.Count);
    }

    [Fact]
    public async Task Line_breaks_in_the_subject_cannot_start_a_new_header()
    {
        var r = await ReadyAsync("h1");
        var response = await r.Client.PostAsJsonAsync(Url(r.PositionId, "send"), await B(r, Key(), subject: "Re: Job\r\nBcc: attacker@evil.example\r\nX-Evil: 1"));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var mail = factory.MailSender.Sent[^1].Mail;
        Assert.DoesNotContain('\r', mail.Subject);
        Assert.DoesNotContain('\n', mail.Subject);
        var raw = System.Text.Encoding.ASCII.GetString(CareerStudio.Modules.Inbox.BusinessObjects.DraftMime.Build(mail));
        Assert.DoesNotContain("\r\nBcc:", raw);
        Assert.DoesNotContain("\r\nX-Evil:", raw);
        Assert.NotNull((await (await r.Client.GetAsync($"/api/v1/positions/{r.PositionId}")).ReadJsonAsync())["replySent"]);
    }

    [Fact]
    public async Task Another_persons_position_and_a_position_with_no_job_email_are_not_found_and_nothing_is_sent()
    {
        var r = await ReadyAsync("o1");
        var (other, _, _) = await factory.NewAccountAsync();
        var count = factory.MailSender.Sent.Count;
        await (await other.PostAsJsonAsync(Url(r.PositionId, "send"), Raw(Key()))).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        await (await other.GetAsync(Url(r.PositionId, "send-preview"))).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");

        // A job made by hand has no job email to answer.
        var plain = await r.Client.CreatePositionAsync();
        await (await r.Client.PostAsJsonAsync(Url(plain["id"]!.GetValue<string>(), "send"), Raw(Key()))).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        Assert.Equal(count, factory.MailSender.Sent.Count);
    }

    [Fact]
    public async Task A_double_click_a_retry_and_two_tabs_send_once_and_the_second_call_gets_the_first_result()
    {
        var r = await ReadyAsync("i1");
        var key = Key();
        factory.MailSender.Delay = TimeSpan.FromMilliseconds(600);
        var before = factory.MailSender.Sent.Count;
        try
        {
            var both = await Task.WhenAll(r.Client.PostAsJsonAsync(Url(r.PositionId, "send"), await B(r, key)), r.Client.PostAsJsonAsync(Url(r.PositionId, "send"), await B(r, key)));
            Assert.All(both, x => Assert.Equal(HttpStatusCode.OK, x.StatusCode));
            var statuses = (await Task.WhenAll(both.Select(x => x.ReadJsonAsync()))).Select(b => b["status"]!.GetValue<string>()).Order().ToArray();
            Assert.Contains("sent", statuses); // the other one is "sent" too, or "sending" while the first is still running
        }
        finally { factory.MailSender.Delay = TimeSpan.Zero; }
        Assert.Equal(before + 1, factory.MailSender.Sent.Count);

        // Later, the same key is still the same send; a different key for the same reply is refused, not sent again.
        var again = await (await r.Client.PostAsJsonAsync(Url(r.PositionId, "send"), await B(r, key))).ReadJsonAsync();
        Assert.Equal("sent", again["status"]!.GetValue<string>());
        await (await r.Client.PostAsJsonAsync(Url(r.PositionId, "send"), await B(r, Key()))).AssertProblemAsync(HttpStatusCode.Conflict, "already_sent");
        Assert.Equal(before + 1, factory.MailSender.Sent.Count);
        Assert.Equal(1, await factory.WithDbAsync(db => db.Set<ReplySend>().CountAsync(s => s.UserId == r.UserId)));
    }

    [Fact]
    public async Task Concurrent_sends_with_different_keys_for_one_reply_still_send_once()
    {
        var r = await ReadyAsync("i2");
        factory.MailSender.Delay = TimeSpan.FromMilliseconds(500);
        var before = factory.MailSender.Sent.Count;
        try
        {
            var both = await Task.WhenAll(r.Client.PostAsJsonAsync(Url(r.PositionId, "send"), await B(r, Key())), r.Client.PostAsJsonAsync(Url(r.PositionId, "send"), await B(r, Key())));
            Assert.Single(both, x => x.StatusCode == HttpStatusCode.OK);
            Assert.Single(both, x => x.StatusCode == HttpStatusCode.Conflict);
        }
        finally { factory.MailSender.Delay = TimeSpan.Zero; }
        Assert.Equal(before + 1, factory.MailSender.Sent.Count);
    }

    [Fact]
    public async Task A_lost_answer_is_recorded_as_unconfirmed_and_is_never_retried_by_itself()
    {
        var r = await ReadyAsync("u1");
        var key = Key();
        factory.MailSender.Fail = MailSendFailure.Unknown;
        try { await (await r.Client.PostAsJsonAsync(Url(r.PositionId, "send"), await B(r, key))).AssertProblemAsync(HttpStatusCode.BadGateway, "send_unconfirmed"); }
        finally { factory.MailSender.Fail = null; }
        var before = factory.MailSender.Sent.Count;
        // The same key says the same thing; a new key for the same reply is held back too: the person checks Sent in Gmail first.
        await (await r.Client.PostAsJsonAsync(Url(r.PositionId, "send"), await B(r, key))).AssertProblemAsync(HttpStatusCode.BadGateway, "send_unconfirmed");
        await (await r.Client.PostAsJsonAsync(Url(r.PositionId, "send"), await B(r, Key()))).AssertProblemAsync(HttpStatusCode.Conflict, "send_unconfirmed");
        Assert.Equal(before, factory.MailSender.Sent.Count);
        var job = await (await r.Client.GetAsync($"/api/v1/positions/{r.PositionId}")).ReadJsonAsync();
        Assert.Null(job["replySent"]);
        Assert.NotEqual("applied", job["stage"]!.GetValue<string>());
    }

    [Fact]
    public async Task A_refused_send_keeps_the_job_where_it_was_and_a_new_key_may_try_again()
    {
        var r = await ReadyAsync("f1");
        factory.MailSender.Fail = MailSendFailure.Rejected;
        var key = Key();
        try { await (await r.Client.PostAsJsonAsync(Url(r.PositionId, "send"), await B(r, key))).AssertProblemAsync(HttpStatusCode.BadGateway, "send_failed"); }
        finally { factory.MailSender.Fail = null; }
        Assert.Null((await (await r.Client.GetAsync($"/api/v1/positions/{r.PositionId}")).ReadJsonAsync())["replySent"]);
        await (await r.Client.PostAsJsonAsync(Url(r.PositionId, "send"), await B(r, key))).AssertProblemAsync(HttpStatusCode.BadGateway, "send_failed"); // same key, same answer
        Assert.Equal(HttpStatusCode.OK, (await r.Client.PostAsJsonAsync(Url(r.PositionId, "send"), await B(r, Key()))).StatusCode);

        // Google no longer accepting the connection says to connect again.
        var g = await ReadyAsync("f2");
        factory.MailSender.Fail = MailSendFailure.Reconnect;
        try { await (await g.Client.PostAsJsonAsync(Url(g.PositionId, "send"), await B(g, Key()))).AssertProblemAsync(HttpStatusCode.Conflict, "gmail_reconnect"); }
        finally { factory.MailSender.Fail = null; }
    }

    [Fact]
    public async Task Six_sends_in_an_hour_are_too_many_and_the_answer_says_how_long_to_wait()
    {
        var r = await ReadyAsync("l1");
        await SeedSendsAsync(r.UserId, 5, DateTime.UtcNow.AddMinutes(-10));
        var count = factory.MailSender.Sent.Count;
        var response = await r.Client.PostAsJsonAsync(Url(r.PositionId, "send"), await B(r, Key()));
        await response.AssertProblemAsync(HttpStatusCode.TooManyRequests, "send_limit_reached");
        var wait = int.Parse(response.Headers.GetValues("Retry-After").Single());
        Assert.InRange(wait, 45 * 60, 51 * 60); // the oldest of the five leaves the hour in about 50 minutes
        Assert.Equal(count, factory.MailSender.Sent.Count);
    }

    [Fact]
    public async Task Twenty_sends_in_a_day_are_the_most_even_when_spread_over_hours()
    {
        var r = await ReadyAsync("l2");
        for (var i = 0; i < 20; i++) await SeedSendsAsync(r.UserId, 1, DateTime.UtcNow.AddHours(-2).AddMinutes(-i));
        var response = await r.Client.PostAsJsonAsync(Url(r.PositionId, "send"), await B(r, Key()));
        await response.AssertProblemAsync(HttpStatusCode.TooManyRequests, "send_limit_reached");
        Assert.True(int.Parse(response.Headers.GetValues("Retry-After").Single()) > 60 * 60);
        // Sends of an earlier day do not count.
        var late = await ReadyAsync("l3");
        await SeedSendsAsync(late.UserId, 30, DateTime.UtcNow.AddHours(-30));
        Assert.Equal(HttpStatusCode.OK, (await late.Client.PostAsJsonAsync(Url(late.PositionId, "send"), await B(late, Key()))).StatusCode);
    }

    [Fact]
    public async Task Parallel_sends_with_different_keys_over_the_limit_let_exactly_the_limit_through()
    {
        // Eight different jobs for one person, all sent at once: five go, three are told to wait. The count and the record are one step.
        var r = await ReadyAsync("p0");
        var jobs = new List<string> { r.PositionId };
        // One check brings the other seven (a person's manual checks are limited per day).
        factory.Gmail.Inbox.Clear();
        for (var i = 1; i < 8; i++) factory.Gmail.Inbox.Add(Message("p" + i, received: 5));
        await r.Client.PostAsync($"{Mail}/check", null);
        var leads = (await (await r.Client.GetAsync($"{Mail}/leads")).ReadJsonAsync())["items"]!.AsArray().Where(l => l!["status"]!.GetValue<string>() == "new").Select(l => l!["id"]!.GetValue<string>()).ToList();
        Assert.Equal(7, leads.Count);
        foreach (var lead in leads)
        {
            var position = (await (await r.Client.PostAsync($"{Mail}/leads/{lead}/prepare", null)).ReadJsonAsync())["positionId"]!.GetValue<string>();
            await MakeTailoredAsync(r.Client, position);
            jobs.Add(position);
        }
        factory.MailSender.Delay = TimeSpan.FromMilliseconds(200);
        var before = factory.MailSender.Sent.Count;
        try
        {
            var all = await Task.WhenAll(jobs.Select(async j => await r.Client.PostAsJsonAsync(Url(j, "send"), new { subject = "Re: x", body = "Hello.", clientKey = Key(), previewToken = await TokenForAsync(r.Client, j) })));
            Assert.Equal(5, all.Count(x => x.StatusCode == HttpStatusCode.OK));
            Assert.Equal(3, all.Count(x => x.StatusCode == HttpStatusCode.TooManyRequests));
        }
        finally { factory.MailSender.Delay = TimeSpan.Zero; }
        Assert.Equal(before + 5, factory.MailSender.Sent.Count);
    }

    [Fact]
    public async Task Every_attempt_and_every_change_of_outcome_is_written_to_the_insert_only_audit_without_the_text()
    {
        var r = await ReadyAsync("au1");
        var key = Key();
        await r.Client.PostAsJsonAsync(Url(r.PositionId, "send"), await B(r, key, body: "SECRET-BODY-TEXT-0043"));
        var rows = await factory.WithDbAsync(db => db.Set<ReplySendAudit>().AsNoTracking().Where(a => a.UserId == r.UserId).OrderBy(a => a.At).ThenBy(a => a.Id).ToListAsync());
        Assert.Equal(["sending", "sent"], rows.Select(a => a.Outcome).ToArray());
        Assert.All(rows, a => Assert.Equal((r.LeadId, "jobs@fabrikam-staffing.example", key), (a.LeadId, a.ToAddress, a.ClientKey)));
        Assert.NotNull(rows[1].GmailMessageId);
        Assert.DoesNotContain(typeof(ReplySendAudit).GetProperties(), p => p.Name.Contains("Body", StringComparison.OrdinalIgnoreCase));
        Assert.Equal(12, ReplySendAudit.RetentionMonths);

        // A replay of the same key adds nothing.
        await r.Client.PostAsJsonAsync(Url(r.PositionId, "send"), await B(r, key));
        Assert.Equal(2, await factory.WithDbAsync(db => db.Set<ReplySendAudit>().CountAsync(a => a.UserId == r.UserId)));
    }

    private Task SeedSendsAsync(Guid userId, int count, DateTime at) => factory.WithDbAsync(async db =>
    {
        for (var i = 0; i < count; i++)
            db.Set<ReplySend>().Add(new ReplySend
            {
                Id = Guid.CreateVersion7(), UserId = userId, LeadId = Guid.NewGuid(), PositionId = Guid.NewGuid(), ClientKey = Key(), ReplyVersion = DateTime.UtcNow.AddSeconds(i),
                ToAddress = "old@example.test", Subject = "Old", AttachmentName = "old.docx", Status = SendStatus.Sent, CreatedAt = at.AddSeconds(i), CompletedAt = at.AddSeconds(i),
            });
        return await db.SaveChangesAsync();
    });

    [Fact]
    public async Task The_audit_has_who_what_where_and_when_but_never_the_text()
    {
        var r = await ReadyAsync("a1");
        var key = Key();
        await r.Client.PostAsJsonAsync(Url(r.PositionId, "send"), await B(r, key, subject: "Re: Audit me", body: "SECRET-BODY-TEXT-0042"));
        var row = await factory.WithDbAsync(db => db.Set<ReplySend>().AsNoTracking().SingleAsync(s => s.UserId == r.UserId));
        Assert.Equal((r.LeadId, "jobs@fabrikam-staffing.example", "Re: Audit me", SendStatus.Sent, key), (row.LeadId, row.ToAddress, row.Subject, row.Status, row.ClientKey));
        Assert.Equal("gmail-msg-" + factory.MailSender.Sent.Count, row.GmailMessageId);
        Assert.NotNull(row.AttachmentId);
        Assert.NotNull(row.CompletedAt);
        // No column holds the text: look through every string the row has.
        Assert.DoesNotContain(typeof(ReplySend).GetProperties().Where(p => p.PropertyType == typeof(string)).Select(p => (string?)p.GetValue(row) ?? ""), v => v.Contains("SECRET-BODY-TEXT"));
        Assert.DoesNotContain(typeof(ReplySend).GetProperties(), p => p.Name.Contains("Body", StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public async Task Warnings_are_shown_for_a_no_reply_address_and_for_the_persons_own_address_and_sending_is_still_allowed()
    {
        var noReply = await ReadyAsync("w1", from: "Jobs <no-reply@fabrikam-staffing.example>", replyTo: null);
        var preview = await (await noReply.Client.GetAsync(Url(noReply.PositionId, "send-preview"))).ReadJsonAsync();
        Assert.Contains("no-reply", preview["warnings"]![0]!.GetValue<string>());
        Assert.True(preview["canSend"]!.GetValue<bool>());
        Assert.Equal(HttpStatusCode.OK, (await noReply.Client.PostAsJsonAsync(Url(noReply.PositionId, "send"), await B(noReply, Key()))).StatusCode);

        var own = await ReadyAsync("w2", from: "Avery <avery@gmail.example>", replyTo: null);
        var ownPreview = await (await own.Client.GetAsync(Url(own.PositionId, "send-preview"))).ReadJsonAsync();
        Assert.Contains("your own address", ownPreview["warnings"]![0]!.GetValue<string>());
        Assert.True(ownPreview["canSend"]!.GetValue<bool>());
    }

    [Fact]
    public async Task Without_a_tailored_resume_or_gmail_or_the_permission_it_says_what_to_do_and_sends_nothing()
    {
        var count = factory.MailSender.Sent.Count;
        var plain = await ReadyAsync("n1", tailored: false);
        var preview = await (await plain.Client.GetAsync(Url(plain.PositionId, "send-preview"))).ReadJsonAsync();
        Assert.False(preview["canSend"]!.GetValue<bool>());
        Assert.Equal("no_tailored_resume", preview["blocker"]!.GetValue<string>());
        Assert.Null(preview["attachmentName"]);
        await (await plain.Client.PostAsJsonAsync(Url(plain.PositionId, "send"), await B(plain, Key()))).AssertProblemAsync(HttpStatusCode.Conflict, "no_tailored_resume");

        // Not connected: a job email can reach the person by forwarding, with no Gmail at all.
        var offline = await ReadyAsync("n2", connect: false);
        await (await offline.Client.PostAsJsonAsync(Url(offline.PositionId, "send"), await B(offline, Key()))).AssertProblemAsync(HttpStatusCode.Conflict, "gmail_not_connected");

        var readOnly = await ReadyAsync("n3", compose: false);
        await (await readOnly.Client.PostAsJsonAsync(Url(readOnly.PositionId, "send"), await B(readOnly, Key()))).AssertProblemAsync(HttpStatusCode.Conflict, "gmail_compose_not_granted");
        Assert.Equal(count, factory.MailSender.Sent.Count);
    }

    [Fact]
    public async Task A_bad_request_is_refused_with_a_message_and_nothing_is_sent()
    {
        var r = await ReadyAsync("v1");
        var count = factory.MailSender.Sent.Count;
        var url = Url(r.PositionId, "send");
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await r.Client.PostAsJsonAsync(url, await B(r, "short"))).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await r.Client.PostAsJsonAsync(url, await B(r, Key(), subject: "  \r\n "))).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await r.Client.PostAsJsonAsync(url, await B(r, Key(), body: "   "))).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await r.Client.PostAsJsonAsync(url, await B(r, Key(), body: new string('x', 20_001)))).StatusCode);
        await (await r.Client.PostAsJsonAsync(url, new[] { 1, 2 })).AssertProblemAsync(HttpStatusCode.BadRequest, "invalid_body");
        Assert.Equal(count, factory.MailSender.Sent.Count);
    }

    [Fact]
    public void The_real_mail_sender_is_never_the_one_registered_in_the_test_host()
    {
        using var scope = factory.Services.CreateScope();
        var sender = scope.ServiceProvider.GetRequiredService<IMailSender>();
        Assert.IsNotType<GoogleMailSender>(sender);
        Assert.Same(factory.MailSender, sender);
        // Every host built from the shared factory has the fake, not only the mail ones.
        Assert.Same(factory.MailSender, factory.Services.GetRequiredService<IMailSender>());
    }
}
