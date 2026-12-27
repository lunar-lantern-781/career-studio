using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using CareerStudio.Modules.Identity.DataObjects;
using CareerStudio.Modules.Identity.Managers;
using CareerStudio.Modules.Inbox.DataObjects;
using CareerStudio.Modules.Inbox.ExternalServices;
using CareerStudio.Modules.Inbox.Managers;
using CareerStudio.Modules.Jobs.DataObjects;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;

namespace CareerStudio.IntegrationTests;

/// <summary>The fixes after the Sprint 04b reviews: what is kept and deleted, the hold on an unconfirmed send, the preview token, the history.</summary>
public partial class ReplySendTests
{
    private const string Password = "Correct-horse-9";

    private async Task<JsonObject> PreviewAsync(Ready r) => await (await r.Client.GetAsync(Url(r.PositionId, "send-preview"))).ReadJsonAsync();

    private async Task<HttpResponseMessage> PostSendAsync(Ready r, string? key = null, string body = "Hello Dana, I am interested.", string subject = "Re: Urgent requirement") =>
        await r.Client.PostAsJsonAsync(Url(r.PositionId, "send"), await B(r, key ?? Key(), subject, body));

    /// <summary>Waits until the "sending" record is committed: the send is then in Gmail's hands.</summary>
    private async Task WaitForSendingAsync(Guid userId)
    {
        for (var i = 0; i < 200; i++)
        {
            if ((await SendsAsync(userId)).Count > 0) return;
            await Task.Delay(50);
        }
        Assert.Fail("The send never reached the sending record.");
    }

    private Task<List<ReplySend>> SendsAsync(Guid userId) => factory.WithDbAsync(db => db.Set<ReplySend>().AsNoTracking().Where(s => s.UserId == userId).OrderBy(s => s.CreatedAt).ToListAsync());
    private Task<List<ReplySendAudit>> AuditAsync(Guid userId) => factory.WithDbAsync(db => db.Set<ReplySendAudit>().AsNoTracking().Where(s => s.UserId == userId).OrderBy(s => s.At).ThenBy(s => s.Id).ToListAsync());

    /// <summary>A reply that reached no answer from Gmail: unconfirmed.</summary>
    private async Task UnconfirmedAsync(Ready r)
    {
        factory.MailSender.Fail = MailSendFailure.Unknown;
        try { await (await PostSendAsync(r)).AssertProblemAsync(HttpStatusCode.BadGateway, "send_unconfirmed"); }
        finally { factory.MailSender.Fail = null; }
    }

    private async Task WriteNewReplyAsync(Ready r)
    {
        await Task.Delay(20); // a new version has a new time
        Assert.Equal(HttpStatusCode.OK, (await r.Client.PostAsJsonAsync($"/api/v1/positions/{r.PositionId}/reply", new { })).StatusCode);
    }

    // ---- 1. Deleting the data (SEC H1, M1) ----

    [Fact]
    public async Task Deleting_the_account_deletes_the_send_records_and_the_audit_in_the_same_step()
    {
        var r = await ReadyAsync("d1");
        Assert.Equal(HttpStatusCode.OK, (await PostSendAsync(r)).StatusCode);
        Assert.Equal(2, (await AuditAsync(r.UserId)).Count);
        await factory.WithDbAsync(async db =>
        {
            var user = await db.Users.SingleAsync(u => u.Id == r.UserId);
            user.PasswordHash = new PasswordHasher<User>().HashPassword(user, Password);
            return await db.SaveChangesAsync();
        });
        await using (var scope = factory.Services.CreateAsyncScope())
            await scope.ServiceProvider.GetRequiredService<AccountManager>().DeleteAccountAsync(r.UserId, Password, CancellationToken.None);
        Assert.False(await factory.WithDbAsync(db => db.Users.AnyAsync(u => u.Id == r.UserId)));
        Assert.Empty(await SendsAsync(r.UserId));
        Assert.Empty(await AuditAsync(r.UserId));
    }

    [Fact]
    public async Task Delete_everything_about_my_email_removes_the_audit_and_blanks_the_sends_it_must_remember_for_the_limits()
    {
        var r = await ReadyAsync("d2");
        Assert.Equal(HttpStatusCode.OK, (await PostSendAsync(r, subject: "Re: SECRET-SUBJECT-0051")).StatusCode);
        // An old one (outside the 24 hour window) is deleted outright.
        await SeedSendsAsync(r.UserId, 1, DateTime.UtcNow.AddDays(-3));
        Assert.Equal(HttpStatusCode.NoContent, (await r.Client.DeleteAsync("/api/v1/mail")).StatusCode);

        Assert.Empty(await AuditAsync(r.UserId));
        var left = Assert.Single(await SendsAsync(r.UserId));
        Assert.True(left.Anonymised);
        Assert.Equal(("", "", "", ""), (left.ToAddress, left.Subject, left.AttachmentName, left.ContentHash));
        Assert.Null(left.GmailMessageId);
        Assert.Null(left.AttachmentId);
        Assert.Equal((Guid.Empty, Guid.Empty), (left.LeadId, left.PositionId));
        Assert.DoesNotContain("0051", string.Join('|', left.ClientKey, left.ErrorCode));
        Assert.Equal(SendStatus.Sent, left.Status); // what the limits and the history need: person, time, outcome
        // It does not show on any job as sent to someone.
        Assert.Null((await (await r.Client.GetAsync($"/api/v1/positions/{r.PositionId}")).ReadJsonAsync())["replySent"]);
    }

    [Fact]
    public async Task Deleting_the_email_data_cannot_reset_the_hourly_limit()
    {
        var r = await ReadyAsync("d3");
        await SeedSendsAsync(r.UserId, 5, DateTime.UtcNow.AddMinutes(-10));
        Assert.Equal(HttpStatusCode.NoContent, (await r.Client.DeleteAsync("/api/v1/mail")).StatusCode);
        Assert.Equal(5, (await SendsAsync(r.UserId)).Count);
        var again = await ReadyAsync("d3b", again: r);
        var count = factory.MailSender.Sent.Count;
        await (await PostSendAsync(again)).AssertProblemAsync(HttpStatusCode.TooManyRequests, "send_limit_reached");
        Assert.Equal(count, factory.MailSender.Sent.Count);
    }

    [Fact]
    public async Task Deleting_the_email_data_cannot_clear_an_unconfirmed_send_and_so_allow_a_double_send()
    {
        var r = await ReadyAsync("d4");
        await UnconfirmedAsync(r);
        Assert.Equal(HttpStatusCode.NoContent, (await r.Client.DeleteAsync("/api/v1/mail")).StatusCode);
        var left = Assert.Single(await SendsAsync(r.UserId));
        Assert.True(left.Anonymised);
        Assert.Equal(SendStatus.Unknown, left.Status);
        Assert.Equal("", left.ToAddress);

        // Connect again, a new job email: the hold is still there, for the account, until the window has passed.
        var again = await ReadyAsync("d4b", again: r);
        var preview = await PreviewAsync(again);
        // Its own state: a time it ends, nothing to settle (the job email it was about is gone).
        Assert.Equal("send_held", preview["blocker"]!.GetValue<string>());
        Assert.Null(preview["unresolved"]);
        Assert.Equal("cleared_by_deletion", preview["hold"]!["state"]!.GetValue<string>());
        Assert.Equal(left.CreatedAt.AddHours(24), preview["hold"]!["until"]!.GetValue<DateTime>().ToUniversalTime(), TimeSpan.FromSeconds(1));
        var count = factory.MailSender.Sent.Count;
        await (await PostSendAsync(again)).AssertProblemAsync(HttpStatusCode.Conflict, "send_held");
        Assert.Equal(count, factory.MailSender.Sent.Count);
    }

    // ---- 2. Twelve months (SEC M2) ----

    private sealed class FixedClock(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }

    [Fact]
    public async Task The_cleanup_removes_records_after_twelve_months_and_blanked_ones_after_the_window_and_keeps_the_rest()
    {
        var clock = new DateTimeOffset(2027, 6, 1, 12, 0, 0, TimeSpan.Zero);
        var now = clock.UtcDateTime;
        var (_, userId, _) = await factory.NewAccountAsync();
        var gone = Guid.CreateVersion7();
        ReplySend Row(DateTime at, bool anonymised = false) => new()
        {
            Id = Guid.CreateVersion7(), UserId = userId, LeadId = Guid.NewGuid(), PositionId = Guid.NewGuid(), ClientKey = Key(), ReplyVersion = at.AddTicks(Random.Shared.Next(1, 100000)),
            ToAddress = anonymised ? "" : "old@example.test", Subject = "x", AttachmentName = "x.docx", Status = SendStatus.Sent, CreatedAt = at, CompletedAt = at, Anonymised = anonymised,
        };
        var old = Row(now.AddMonths(-12).AddDays(-1));
        var recent = Row(now.AddMonths(-11));
        var blankedPast = Row(now.AddHours(-25), anonymised: true);
        var blankedInWindow = Row(now.AddHours(-2), anonymised: true);
        await factory.WithDbAsync(async db =>
        {
            db.Set<ReplySend>().AddRange(old, recent, blankedPast, blankedInWindow);
            ReplySendAudit A(ReplySend s, DateTime at, Guid? user = null) => new() { Id = Guid.CreateVersion7(), SendId = s.Id, UserId = user ?? userId, ClientKey = s.ClientKey, ToAddress = "x@example.test", Subject = "x", Outcome = "sent", At = at };
            db.Set<ReplySendAudit>().AddRange(A(old, now.AddMonths(-13)), A(recent, now.AddMonths(-11)), A(recent, now.AddDays(-1), user: gone));
            return await db.SaveChangesAsync();
        });
        await factory.WithDbAsync(async db =>
        {
            var removed = await new ReplySendRetention(db, new FixedClock(clock), NullLogger<ReplySendRetention>.Instance).CleanAsync(CancellationToken.None);
            Assert.True(removed.Sends >= 2 && removed.Audit >= 2); // other tests' rows may go too: only these are named below
            return 0;
        });
        var kept = (await SendsAsync(userId)).Select(s => s.Id).ToHashSet();
        Assert.DoesNotContain(old.Id, kept);
        Assert.DoesNotContain(blankedPast.Id, kept);
        Assert.Contains(recent.Id, kept);
        Assert.Contains(blankedInWindow.Id, kept);
        var audit = await AuditAsync(userId);
        Assert.Equal([recent.Id], audit.Select(a => a.SendId).ToArray()); // the old one is gone
        Assert.Empty(await AuditAsync(gone)); // a user that no longer exists
    }

    // ---- 3. The same key, other content (CR M1) ----

    [Fact]
    public async Task The_same_key_with_other_content_is_refused_and_the_same_content_gets_what_was_really_sent()
    {
        var r = await ReadyAsync("k1");
        var key = Key();
        var first = await (await PostSendAsync(r, key, "The first text.", "Re: First subject")).ReadJsonAsync();
        var count = factory.MailSender.Sent.Count;
        // Edited text, edited subject: the key was already used for something else.
        await (await PostSendAsync(r, key, "An edited text.", "Re: First subject")).AssertProblemAsync(HttpStatusCode.Conflict, "key_reused");
        await (await PostSendAsync(r, key, "The first text.", "Re: Another subject")).AssertProblemAsync(HttpStatusCode.Conflict, "key_reused");
        var same = await (await PostSendAsync(r, key, "The first text.", "Re: First subject")).ReadJsonAsync();
        Assert.Equal(("Re: First subject", "sent", first["to"]!.GetValue<string>()), (same["subject"]!.GetValue<string>(), same["status"]!.GetValue<string>(), same["to"]!.GetValue<string>()));
        Assert.Equal(count, factory.MailSender.Sent.Count);
        // Only a hash is kept: 64 hex characters, never the text.
        var row = Assert.Single(await SendsAsync(r.UserId));
        Assert.Matches("^[0-9A-F]{64}$", row.ContentHash);
        Assert.DoesNotContain("first text", row.ContentHash + row.Subject + row.ClientKey, StringComparison.OrdinalIgnoreCase);
    }

    // ---- 4. Unconfirmed: preview, hold, resolve (CR M2, SEC M4) ----

    [Fact]
    public async Task An_unconfirmed_send_shows_in_the_preview_after_a_reload_and_blocks_every_version_of_the_reply()
    {
        var r = await ReadyAsync("u2");
        await UnconfirmedAsync(r);
        foreach (var round in new[] { 1, 2 }) // a reload is the same answer
        {
            var preview = await PreviewAsync(r);
            Assert.False(preview["canSend"]!.GetValue<bool>());
            Assert.Equal("send_unconfirmed", preview["blocker"]!.GetValue<string>());
            Assert.Contains("Sent in Gmail", preview["blockerMessage"]!.GetValue<string>());
            var unresolved = preview["unresolved"]!;
            Assert.Equal(("unconfirmed", "jobs@fabrikam-staffing.example"), (unresolved["state"]!.GetValue<string>(), unresolved["to"]!.GetValue<string>()));
            Assert.NotNull(unresolved["at"]);
            Assert.NotNull(unresolved["sendId"]);
        }
        // A rewritten reply is another version, and still held: it cannot be used to send twice.
        await WriteNewReplyAsync(r);
        var rewritten = await PreviewAsync(r);
        Assert.Equal("send_unconfirmed", rewritten["blocker"]!.GetValue<string>());
        var count = factory.MailSender.Sent.Count;
        await (await PostSendAsync(r)).AssertProblemAsync(HttpStatusCode.Conflict, "send_unconfirmed");
        Assert.Equal(count, factory.MailSender.Sent.Count);
    }

    [Fact]
    public async Task Not_sent_lets_the_person_send_again_and_it_still_counts_toward_the_limits()
    {
        var r = await ReadyAsync("u3");
        await UnconfirmedAsync(r);
        var sendId = (await PreviewAsync(r))["unresolved"]!["sendId"]!.GetValue<string>();
        var after = await (await r.Client.PostAsJsonAsync(Url(r.PositionId, "send-resolve"), new { sendId, outcome = "not_sent" })).ReadJsonAsync();
        Assert.True(after["canSend"]!.GetValue<bool>());
        Assert.Null(after["unresolved"]);
        Assert.Equal(HttpStatusCode.OK, (await PostSendAsync(r)).StatusCode);
        var rows = await SendsAsync(r.UserId);
        Assert.Equal(2, rows.Count); // both count toward 5 an hour
        Assert.True(rows[0].ConfirmedByPerson);
        Assert.Equal(("failed", "not_sent_by_person"), (rows[0].Status, rows[0].ErrorCode));
        // The same word again is fine; the other word is not.
        Assert.Equal(HttpStatusCode.OK, (await r.Client.PostAsJsonAsync(Url(r.PositionId, "send-resolve"), new { sendId, outcome = "not_sent" })).StatusCode);
        await (await r.Client.PostAsJsonAsync(Url(r.PositionId, "send-resolve"), new { sendId, outcome = "sent" })).AssertProblemAsync(HttpStatusCode.Conflict, "nothing_to_resolve");
        // Audited: the person's statement is a row of its own.
        var audit = await AuditAsync(r.UserId);
        Assert.Contains(audit, a => a.Outcome == "not_sent" && a.ErrorCode == "person_statement" && a.SendId == rows[0].Id);
    }

    [Fact]
    public async Task Sent_is_recorded_as_the_persons_statement_and_the_version_cannot_be_sent_again()
    {
        var r = await ReadyAsync("u4");
        await UnconfirmedAsync(r);
        var sendId = (await PreviewAsync(r))["unresolved"]!["sendId"]!.GetValue<string>();
        var count = factory.MailSender.Sent.Count;
        var after = await (await r.Client.PostAsJsonAsync(Url(r.PositionId, "send-resolve"), new { sendId, outcome = "sent" })).ReadJsonAsync();
        Assert.Equal(count, factory.MailSender.Sent.Count); // resolving sends nothing
        Assert.True(after["replySent"]!["confirmedByPerson"]!.GetValue<bool>());
        Assert.Equal("already_sent", after["blocker"]!.GetValue<string>());
        Assert.Equal("applied", (await (await r.Client.GetAsync($"/api/v1/positions/{r.PositionId}")).ReadJsonAsync())["stage"]!.GetValue<string>());
        await (await PostSendAsync(r)).AssertProblemAsync(HttpStatusCode.Conflict, "already_sent");
        // A new reply is a new version and can go.
        await WriteNewReplyAsync(r);
        Assert.True((await PreviewAsync(r))["canSend"]!.GetValue<bool>());
        Assert.Equal(HttpStatusCode.OK, (await PostSendAsync(r)).StatusCode);
        Assert.Contains(await AuditAsync(r.UserId), a => a.Outcome == "sent" && a.ErrorCode == "person_statement");
    }

    [Fact]
    public async Task Only_the_owner_can_resolve_and_only_for_the_right_job_and_a_fresh_send_cannot_be_resolved()
    {
        var r = await ReadyAsync("u5");
        await UnconfirmedAsync(r);
        var sendId = (await PreviewAsync(r))["unresolved"]!["sendId"]!.GetValue<string>();
        var (other, _, _) = await factory.NewAccountAsync();
        await (await other.PostAsJsonAsync(Url(r.PositionId, "send-resolve"), new { sendId, outcome = "sent" })).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        var plain = await r.Client.CreatePositionAsync();
        await (await r.Client.PostAsJsonAsync(Url(plain["id"]!.GetValue<string>(), "send-resolve"), new { sendId, outcome = "sent" })).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await r.Client.PostAsJsonAsync(Url(r.PositionId, "send-resolve"), new { sendId, outcome = "maybe" })).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await r.Client.PostAsJsonAsync(Url(r.PositionId, "send-resolve"), new { outcome = "sent" })).StatusCode);
        await (await r.Client.PostAsJsonAsync(Url(r.PositionId, "send-resolve"), new { sendId, outcome = "sent", to = "x@evil.example" })).AssertProblemAsync(HttpStatusCode.BadRequest, "unexpected_field");
        Assert.Equal("unknown", (await SendsAsync(r.UserId)).Single().Status); // nothing above changed it

        // A send still running is not unconfirmed yet.
        var fresh = await ReadyAsync("u5b");
        factory.MailSender.Delay = TimeSpan.FromMilliseconds(900);
        try
        {
            var running = PostSendAsync(fresh);
            await WaitForSendingAsync(fresh.UserId);
            var freshId = (await SendsAsync(fresh.UserId)).Single().Id;
            await (await fresh.Client.PostAsJsonAsync(Url(fresh.PositionId, "send-resolve"), new { sendId = freshId, outcome = "not_sent" })).AssertProblemAsync(HttpStatusCode.Conflict, "send_in_progress");
            Assert.Equal(HttpStatusCode.OK, (await running).StatusCode);
        }
        finally { factory.MailSender.Delay = TimeSpan.Zero; }
    }

    [Fact]
    public async Task Two_conflicting_answers_at_once_settle_one_way_and_a_send_racing_a_resolve_never_double_sends()
    {
        var r = await ReadyAsync("u6");
        await UnconfirmedAsync(r);
        var sendId = (await PreviewAsync(r))["unresolved"]!["sendId"]!.GetValue<string>();
        var both = await Task.WhenAll(
            r.Client.PostAsJsonAsync(Url(r.PositionId, "send-resolve"), new { sendId, outcome = "sent" }),
            r.Client.PostAsJsonAsync(Url(r.PositionId, "send-resolve"), new { sendId, outcome = "not_sent" }));
        Assert.Single(both, x => x.StatusCode == HttpStatusCode.OK);
        Assert.Single(both, x => x.StatusCode == HttpStatusCode.Conflict);
        var settled = (await SendsAsync(r.UserId)).Single();
        Assert.True(settled.ConfirmedByPerson);
        Assert.Equal(1, (await AuditAsync(r.UserId)).Count(a => a.ErrorCode == "person_statement")); // one word, one audit row

        // Another job email held the same way: "not sent" and a send at the same moment. At most one message goes, never two.
        var q = await ReadyAsync("u7");
        await UnconfirmedAsync(q);
        var qId = (await PreviewAsync(q))["unresolved"]!["sendId"]!.GetValue<string>();
        var count = factory.MailSender.Sent.Count;
        var body = await B(q, Key());
        var raced = await Task.WhenAll(q.Client.PostAsJsonAsync(Url(q.PositionId, "send-resolve"), new { sendId = qId, outcome = "not_sent" }), q.Client.PostAsJsonAsync(Url(q.PositionId, "send"), body));
        Assert.Equal(HttpStatusCode.OK, raced[0].StatusCode);
        Assert.True(factory.MailSender.Sent.Count - count <= 1);
        Assert.Contains(raced[1].StatusCode, new[] { HttpStatusCode.OK, HttpStatusCode.Conflict }); // before the word it was held; after it, it went
        Assert.Equal(factory.MailSender.Sent.Count - count == 1, raced[1].StatusCode == HttpStatusCode.OK);
    }

    // ---- 5. The outcome is saved first (CR M3, SEC M4) ----

    [Fact]
    public async Task A_job_deleted_while_Gmail_is_answering_does_not_turn_the_answer_into_an_error_and_the_record_is_kept()
    {
        var r = await ReadyAsync("m1");
        factory.MailSender.Delay = TimeSpan.FromMilliseconds(900);
        try
        {
            var running = PostSendAsync(r);
            await WaitForSendingAsync(r.UserId);
            Assert.Equal(HttpStatusCode.NoContent, (await r.Client.DeleteAsync($"/api/v1/positions/{r.PositionId}")).StatusCode);
            var response = await running;
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            Assert.Equal("sent", (await response.ReadJsonAsync())["status"]!.GetValue<string>());
        }
        finally { factory.MailSender.Delay = TimeSpan.Zero; }
        Assert.Equal(SendStatus.Sent, (await SendsAsync(r.UserId)).Single().Status);
        Assert.Equal(["sending", "sent"], (await AuditAsync(r.UserId)).Select(a => a.Outcome).ToArray());
    }

    [Fact]
    public async Task A_sending_record_that_is_old_counts_as_unconfirmed_in_the_preview_and_for_the_same_version()
    {
        var r = await ReadyAsync("m2");
        var version = (await (await r.Client.GetAsync($"/api/v1/positions/{r.PositionId}/reply")).ReadJsonAsync())["reply"]!["createdAt"]!.GetValue<DateTime>();
        await factory.WithDbAsync(async db =>
        {
            db.Set<ReplySend>().Add(new ReplySend
            {
                Id = Guid.CreateVersion7(), UserId = r.UserId, LeadId = r.LeadId, PositionId = Guid.Parse(r.PositionId), ClientKey = Key(), ReplyVersion = version,
                ToAddress = "jobs@fabrikam-staffing.example", Subject = "Old", AttachmentName = "old.docx", Status = SendStatus.Sending, CreatedAt = DateTime.UtcNow.AddHours(-3),
            });
            return await db.SaveChangesAsync();
        });
        var preview = await PreviewAsync(r);
        Assert.Equal("send_unconfirmed", preview["blocker"]!.GetValue<string>());
        Assert.Equal("unconfirmed", preview["unresolved"]!["state"]!.GetValue<string>());
        var count = factory.MailSender.Sent.Count;
        await (await PostSendAsync(r)).AssertProblemAsync(HttpStatusCode.Conflict, "send_unconfirmed"); // not "being sent, wait", for ever
        Assert.Equal(count, factory.MailSender.Sent.Count);
        // The person can settle it.
        var sendId = preview["unresolved"]!["sendId"]!.GetValue<string>();
        Assert.Equal(HttpStatusCode.OK, (await r.Client.PostAsJsonAsync(Url(r.PositionId, "send-resolve"), new { sendId, outcome = "not_sent" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await PostSendAsync(r)).StatusCode);
    }

    [Fact]
    public async Task Anything_unexpected_after_the_sending_record_is_committed_ends_as_unconfirmed_never_failed_or_stuck()
    {
        var r = await ReadyAsync("m3");
        factory.MailSender.Throw = new InvalidOperationException("something nobody planned for");
        try { await (await PostSendAsync(r)).AssertProblemAsync(HttpStatusCode.BadGateway, "send_unconfirmed"); }
        finally { factory.MailSender.Throw = null; }
        var row = (await SendsAsync(r.UserId)).Single();
        Assert.Equal((SendStatus.Unknown, "send_unconfirmed"), (row.Status, row.ErrorCode));
        Assert.Equal("send_unconfirmed", (await PreviewAsync(r))["blocker"]!.GetValue<string>());
    }

    // ---- 6. replySent belongs to a reply version (CR M4) ----

    [Fact]
    public async Task A_newly_written_reply_can_be_previewed_and_sent_and_the_earlier_send_is_history()
    {
        var r = await ReadyAsync("v2");
        Assert.Equal(HttpStatusCode.OK, (await PostSendAsync(r)).StatusCode);
        var sentOnce = await PreviewAsync(r);
        Assert.NotNull(sentOnce["replySent"]);
        Assert.Equal("already_sent", sentOnce["blocker"]!.GetValue<string>());
        Assert.Empty(sentOnce["earlierSends"]!.AsArray());

        await WriteNewReplyAsync(r);
        var fresh = await PreviewAsync(r);
        Assert.Null(fresh["replySent"]);
        Assert.True(fresh["canSend"]!.GetValue<bool>());
        Assert.Single(fresh["earlierSends"]!.AsArray());
        var job = await (await r.Client.GetAsync($"/api/v1/positions/{r.PositionId}")).ReadJsonAsync();
        Assert.Null(job["replySent"]);
        Assert.Single(job["earlierSends"]!.AsArray());
        Assert.Null((await (await r.Client.GetAsync($"/api/v1/positions/{r.PositionId}/reply")).ReadJsonAsync())["replySent"]);

        Assert.Equal(HttpStatusCode.OK, (await PostSendAsync(r)).StatusCode);
        var twice = await (await r.Client.GetAsync($"/api/v1/positions/{r.PositionId}")).ReadJsonAsync();
        Assert.NotNull(twice["replySent"]);
        Assert.Single(twice["earlierSends"]!.AsArray());
    }

    // ---- 7. The preview token (CR M5, SEC M5) ----

    [Fact]
    public async Task A_resume_tailored_again_after_the_preview_is_not_sent_in_its_place()
    {
        var r = await ReadyAsync("t1");
        var preview = await PreviewAsync(r);
        var token = preview["previewToken"]!.GetValue<string>();
        var named = preview["attachmentName"]!.GetValue<string>();
        await Task.Delay(20);
        var (resume, _) = await r.Client.CreateResumeAsync("Different Resume");
        await factory.WithDbAsync(async db =>
        {
            var id = Guid.Parse(resume["id"]!.GetValue<string>());
            db.PositionTailorings.Add(new PositionTailoring { Id = Guid.CreateVersion7(), PositionId = Guid.Parse(r.PositionId), BaseResumeId = id, BaseRevisionId = Guid.NewGuid(), Status = "applied", Method = "basic", ResultResumeId = id, CreatedAt = DateTime.UtcNow, DecidedAt = DateTime.UtcNow });
            return await db.SaveChangesAsync();
        });
        var count = factory.MailSender.Sent.Count;
        await (await r.Client.PostAsJsonAsync(Url(r.PositionId, "send"), new { subject = "Re: x", body = "Hello.", clientKey = Key(), previewToken = token })).AssertProblemAsync(HttpStatusCode.Conflict, "preview_changed");
        Assert.Equal(count, factory.MailSender.Sent.Count);
        var again = await PreviewAsync(r);
        Assert.NotEqual(token, again["previewToken"]!.GetValue<string>());
        Assert.NotEqual(named, again["attachmentName"]!.GetValue<string>());
        Assert.Equal(HttpStatusCode.OK, (await PostSendAsync(r)).StatusCode);
        Assert.Equal("Different Resume.docx", factory.MailSender.Sent[^1].Mail.Attachment!.FileName);
    }

    [Fact]
    public async Task A_new_reply_or_another_address_also_changes_the_token_and_a_missing_or_broken_token_is_refused()
    {
        var r = await ReadyAsync("t2");
        var token = (await PreviewAsync(r))["previewToken"]!.GetValue<string>();
        var count = factory.MailSender.Sent.Count;
        // Another address (the job email says to reply elsewhere).
        await factory.WithDbAsync(async db =>
        {
            (await db.Set<JobLead>().SingleAsync(l => l.Id == r.LeadId)).ReplyTo = "other@fabrikam-staffing.example";
            return await db.SaveChangesAsync();
        });
        var send = new { subject = "Re: x", body = "Hello.", clientKey = Key(), previewToken = token };
        await (await r.Client.PostAsJsonAsync(Url(r.PositionId, "send"), send)).AssertProblemAsync(HttpStatusCode.Conflict, "preview_changed");
        // A reply written after the preview.
        var q = await ReadyAsync("t3");
        var qToken = (await PreviewAsync(q))["previewToken"]!.GetValue<string>();
        await WriteNewReplyAsync(q);
        await (await q.Client.PostAsJsonAsync(Url(q.PositionId, "send"), new { subject = "Re: x", body = "Hello.", clientKey = Key(), previewToken = qToken })).AssertProblemAsync(HttpStatusCode.Conflict, "preview_changed");
        // No token, or one that is not from a preview.
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await q.Client.PostAsJsonAsync(Url(q.PositionId, "send"), new { subject = "Re: x", body = "Hello.", clientKey = Key() })).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await q.Client.PostAsJsonAsync(Url(q.PositionId, "send"), new { subject = "Re: x", body = "Hello.", clientKey = Key(), previewToken = "nonsense" })).StatusCode);
        await (await q.Client.PostAsJsonAsync(Url(q.PositionId, "send"), Raw(Key()))).AssertProblemAsync(HttpStatusCode.Conflict, "preview_changed"); // well-formed, never issued
        Assert.Equal(count, factory.MailSender.Sent.Count);
    }

    [Fact]
    public async Task Sends_racing_a_new_tailoring_only_ever_send_the_resume_that_was_previewed()
    {
        var r = await ReadyAsync("t4");
        var preview = await PreviewAsync(r);
        var previewed = preview["attachmentName"]!.GetValue<string>();
        var token = preview["previewToken"]!.GetValue<string>();
        var (resume, _) = await r.Client.CreateResumeAsync("Raced Resume");
        var count = factory.MailSender.Sent.Count;
        factory.MailSender.Delay = TimeSpan.FromMilliseconds(100);
        try
        {
            var tailor = factory.WithDbAsync(async db =>
            {
                await Task.Delay(40);
                var id = Guid.Parse(resume["id"]!.GetValue<string>());
                db.PositionTailorings.Add(new PositionTailoring { Id = Guid.CreateVersion7(), PositionId = Guid.Parse(r.PositionId), BaseResumeId = id, BaseRevisionId = Guid.NewGuid(), Status = "applied", Method = "basic", ResultResumeId = id, CreatedAt = DateTime.UtcNow.AddSeconds(5), DecidedAt = DateTime.UtcNow.AddSeconds(5) });
                return await db.SaveChangesAsync();
            });
            var sends = Enumerable.Range(0, 6).Select(_ => r.Client.PostAsJsonAsync(Url(r.PositionId, "send"), new { subject = "Re: x", body = "Hello.", clientKey = Key(), previewToken = token })).ToList();
            await Task.WhenAll(sends.Append<Task>(tailor));
            var results = sends.Select(t => t.Result.StatusCode).ToList();
            Assert.All(results, c => Assert.Contains(c, new[] { HttpStatusCode.OK, HttpStatusCode.Conflict }));
        }
        finally { factory.MailSender.Delay = TimeSpan.Zero; }
        var delivered = factory.MailSender.Sent.Skip(count).ToList();
        Assert.True(delivered.Count <= 1);
        Assert.All(delivered, m => Assert.Equal(previewed, m.Mail.Attachment!.FileName));
    }

    // ---- 8. The Gmail draft (CR M7) ----

    [Fact]
    public async Task After_a_send_the_draft_is_no_longer_waiting_but_the_client_is_told_it_may_still_be_in_Gmail_and_the_app_deletes_nothing()
    {
        var r = await ReadyAsync("g1");
        Assert.True((await (await r.Client.GetAsync($"/api/v1/positions/{r.PositionId}")).ReadJsonAsync())["sourceEmail"]!["hasDraft"]!.GetValue<bool>());
        var drafts = factory.Gmail.Drafts.Count;
        var result = await (await PostSendAsync(r)).ReadJsonAsync();
        Assert.True(result["draftMayRemain"]!.GetValue<bool>());
        var source = (await (await r.Client.GetAsync($"/api/v1/positions/{r.PositionId}")).ReadJsonAsync())["sourceEmail"]!;
        Assert.Equal((false, true), (source["hasDraft"]!.GetValue<bool>(), source["draftMayRemain"]!.GetValue<bool>()));
        var lead = await (await r.Client.GetAsync($"{Mail}/leads/{r.LeadId}")).ReadJsonAsync();
        Assert.Equal((false, true), (lead["hasDraft"]!.GetValue<bool>(), lead["draftMayRemain"]!.GetValue<bool>()));
        Assert.True((await PreviewAsync(r))["draftMayRemain"]!.GetValue<bool>());
        Assert.Equal(drafts, factory.Gmail.Drafts.Count);
    }

    // ---- 9. Reply-To against From (SEC M3, L5) ----

    [Theory]
    [InlineData("Recruiting <jobs@fabrikam-staffing.example>", "address", "jobs@fabrikam-staffing.example")]
    [InlineData("Dana <evil@attacker.example>", "domain", "evil@attacker.example")]
    [InlineData("Dana <dana@xn--fabrikam-staffing-x7b.example>", "domain", "dana@xn--fabrikam-staffing-x7b.example")]
    [InlineData("\"<dana@fabrikam-staffing.example>\" <evil@attacker.example>", "domain", "evil@attacker.example")]
    public async Task A_reply_to_that_differs_from_the_sender_is_a_warning_naming_both_and_another_domain_is_the_stronger_case(string replyTo, string check, string expectedTo)
    {
        var r = await ReadyAsync("x" + Guid.NewGuid().ToString("N")[..8], replyTo: replyTo);
        var preview = await PreviewAsync(r);
        Assert.Equal(expectedTo, preview["to"]!.GetValue<string>());
        Assert.Equal("dana@fabrikam-staffing.example", preview["from"]!.GetValue<string>());
        Assert.Equal(check, preview["replyToCheck"]!.GetValue<string>());
        var warnings = preview["warnings"]!.AsArray().Select(w => w!.GetValue<string>()).ToList();
        Assert.Contains(warnings, w => w.Contains(expectedTo) && w.Contains("dana@fabrikam-staffing.example"));
        if (check == "domain") Assert.Contains(warnings, w => w.Contains("different domain"));
        Assert.True(preview["canSend"]!.GetValue<bool>()); // a warning, not a block
    }

    [Fact]
    public async Task The_same_address_in_reply_to_is_no_warning_and_several_reply_to_addresses_fall_back_to_the_sender_with_a_warning()
    {
        var same = await ReadyAsync("y1", replyTo: "Dana Lee <DANA@fabrikam-staffing.example>");
        var preview = await PreviewAsync(same);
        Assert.Null(preview["replyToCheck"]);
        Assert.Empty(preview["warnings"]!.AsArray());

        var several = await ReadyAsync("y2", replyTo: "a@fabrikam-staffing.example, b@attacker.example");
        var many = await PreviewAsync(several);
        Assert.Equal("dana@fabrikam-staffing.example", many["to"]!.GetValue<string>());
        Assert.Contains("several addresses", many["warnings"]![0]!.GetValue<string>());
    }

    // ---- 12. Sending switched off here (SEC L8) ----

    [Fact]
    public async Task When_sending_is_switched_off_the_preview_says_so_and_nothing_goes()
    {
        var r = await ReadyAsync("z1");
        factory.MailSender.Enabled = false;
        try
        {
            var preview = await PreviewAsync(r);
            Assert.Equal("sending_off", preview["blocker"]!.GetValue<string>());
            Assert.False(preview["canSend"]!.GetValue<bool>());
            var count = factory.MailSender.Sent.Count;
            await (await PostSendAsync(r)).AssertProblemAsync(HttpStatusCode.Conflict, "sending_off");
            Assert.Equal(count, factory.MailSender.Sent.Count);
        }
        finally { factory.MailSender.Enabled = true; }
    }

    // ---- Round 2 ----

    [Theory]
    [InlineData("sent")]
    [InlineData("not_sent")]
    public async Task A_hold_can_be_settled_after_the_job_was_deleted_and_the_same_email_added_again(string outcome)
    {
        var r = await ReadyAsync("n1-" + outcome);
        await UnconfirmedAsync(r);
        var sendId = (await PreviewAsync(r))["unresolved"]!["sendId"]!.GetValue<string>();
        Assert.Equal(HttpStatusCode.NoContent, (await r.Client.DeleteAsync($"/api/v1/positions/{r.PositionId}")).StatusCode);
        var prepared = await (await r.Client.PostAsync($"{Mail}/leads/{r.LeadId}/prepare", null)).ReadJsonAsync();
        var fresh = new Ready(r.Client, r.UserId, prepared["positionId"]!.GetValue<string>(), r.LeadId);
        Assert.NotEqual(r.PositionId, fresh.PositionId);
        Assert.Equal(sendId, (await PreviewAsync(fresh))["unresolved"]!["sendId"]!.GetValue<string>());

        // Somebody else, or another job of this person, still gets nothing.
        var (other, _, _) = await factory.NewAccountAsync();
        await (await other.PostAsJsonAsync(Url(fresh.PositionId, "send-resolve"), new { sendId, outcome })).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        var plain = await r.Client.CreatePositionAsync();
        await (await r.Client.PostAsJsonAsync(Url(plain["id"]!.GetValue<string>(), "send-resolve"), new { sendId, outcome })).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");

        var settled = await (await r.Client.PostAsJsonAsync(Url(fresh.PositionId, "send-resolve"), new { sendId, outcome })).ReadJsonAsync();
        Assert.Null(settled["unresolved"]);
        Assert.Null(settled["replySent"]); // the new job has a new reply: the settled send is history for it
        if (outcome == "sent") Assert.True(Assert.Single(settled["earlierSends"]!.AsArray())!["confirmedByPerson"]!.GetValue<bool>());
        else Assert.Empty(settled["earlierSends"]!.AsArray());
    }

    private async Task<(JsonObject Resume, string ETag)> ResumeOfAsync(Ready r, string name)
    {
        var id = (await PreviewAsync(r))["attachmentName"]!.GetValue<string>(); // only to prove there is one
        Assert.NotEmpty(id);
        var list = await (await r.Client.GetAsync("/api/v1/resumes")).ReadJsonAsync();
        var item = list["items"]!.AsArray().Single(x => x!["name"]!.GetValue<string>() == name)!;
        var response = await r.Client.GetAsync($"/api/v1/resumes/{item["id"]!.GetValue<string>()}");
        return (await response.ReadJsonAsync(), response.ETagOf());
    }

    [Fact]
    public async Task Editing_or_renaming_the_same_resume_after_the_preview_is_refused_and_sends_nothing()
    {
        var r = await ReadyAsync("e1");
        var token = (await PreviewAsync(r))["previewToken"]!.GetValue<string>();
        var (resume, etag) = await ResumeOfAsync(r, "Avery Example - Tailored");
        resume["content"]!["contact"]!["fullName"] = "Edited After Preview";
        var saved = await r.Client.SendJsonAsync(HttpMethod.Put, $"/api/v1/resumes/{resume["id"]!.GetValue<string>()}", new { content = resume["content"], design = resume["design"] }, etag);
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        var count = factory.MailSender.Sent.Count;
        var body = new { subject = "Re: x", body = "Hello.", clientKey = Key(), previewToken = token };
        await (await r.Client.PostAsJsonAsync(Url(r.PositionId, "send"), body)).AssertProblemAsync(HttpStatusCode.Conflict, "preview_changed");
        Assert.Equal(count, factory.MailSender.Sent.Count);

        // A new look, then a rename: refused again.
        var again = await PreviewAsync(r);
        Assert.NotEqual(token, again["previewToken"]!.GetValue<string>());
        var second = await r.Client.SendJsonAsync(HttpMethod.Patch, $"/api/v1/resumes/{resume["id"]!.GetValue<string>()}", new { name = "Renamed After Preview" }, saved.ETagOf());
        Assert.Equal(HttpStatusCode.OK, second.StatusCode);
        await (await r.Client.PostAsJsonAsync(Url(r.PositionId, "send"), new { subject = "Re: x", body = "Hello.", clientKey = Key(), previewToken = again["previewToken"]!.GetValue<string>() })).AssertProblemAsync(HttpStatusCode.Conflict, "preview_changed");
        Assert.Equal(count, factory.MailSender.Sent.Count);
        Assert.Equal(HttpStatusCode.OK, (await PostSendAsync(r)).StatusCode); // looked at again: it goes, with the new name
        Assert.Equal("Renamed After Preview.docx", factory.MailSender.Sent[^1].Mail.Attachment!.FileName);
    }

    [Fact]
    public async Task A_rename_racing_the_send_never_puts_another_name_on_the_attachment_than_the_one_previewed()
    {
        var r = await ReadyAsync("e2");
        var preview = await PreviewAsync(r);
        var previewed = preview["attachmentName"]!.GetValue<string>();
        var token = preview["previewToken"]!.GetValue<string>();
        var (resume, etag) = await ResumeOfAsync(r, "Avery Example - Tailored");
        var count = factory.MailSender.Sent.Count;
        var sends = Enumerable.Range(0, 6).Select(async i =>
        {
            await Task.Delay(i * 15);
            return await r.Client.PostAsJsonAsync(Url(r.PositionId, "send"), new { subject = "Re: x", body = "Hello.", clientKey = Key(), previewToken = token });
        }).ToList();
        var rename = Task.Run(async () =>
        {
            await Task.Delay(30);
            return await r.Client.SendJsonAsync(HttpMethod.Patch, $"/api/v1/resumes/{resume["id"]!.GetValue<string>()}", new { name = "Raced Name" }, etag);
        });
        await Task.WhenAll(sends.Append<Task>(rename));
        Assert.All(sends.Select(t => t.Result.StatusCode), c => Assert.Contains(c, new[] { HttpStatusCode.OK, HttpStatusCode.Conflict }));
        var delivered = factory.MailSender.Sent.Skip(count).ToList();
        Assert.True(delivered.Count <= 1);
        Assert.All(delivered, m => Assert.Equal(previewed, m.Mail.Attachment!.FileName));
    }

    [Fact]
    public async Task Deleting_the_email_data_while_Gmail_is_answering_leaves_no_new_address_or_subject_behind()
    {
        var r = await ReadyAsync("n2a");
        factory.MailSender.Delay = TimeSpan.FromMilliseconds(1200);
        try
        {
            var running = PostSendAsync(r, subject: "Re: SECRET-SUBJECT-0099");
            await WaitForSendingAsync(r.UserId);
            Assert.Equal(HttpStatusCode.NoContent, (await r.Client.DeleteAsync("/api/v1/mail")).StatusCode);
            await running; // the message went (Gmail had it); the person's data is still gone
        }
        finally { factory.MailSender.Delay = TimeSpan.Zero; }
        Assert.Empty(await AuditAsync(r.UserId));
        var row = Assert.Single(await SendsAsync(r.UserId));
        Assert.True(row.Anonymised);
        Assert.Equal(("", "", null, null), (row.ToAddress, row.Subject, row.GmailMessageId, row.AttachmentId));
        Assert.NotEqual(SendStatus.Sending, row.Status); // the outcome is kept: it is what the limits and the hold need
    }

    [Fact]
    public async Task The_cleanup_boundaries_are_exact_and_it_runs_every_hour()
    {
        Assert.Equal(TimeSpan.FromHours(1), ReplySendCleanupService.Interval);
        var clock = new DateTimeOffset(2027, 6, 1, 12, 0, 0, TimeSpan.Zero);
        var now = clock.UtcDateTime;
        var (_, userId, _) = await factory.NewAccountAsync();
        ReplySend Row(DateTime at, bool anonymised) => new()
        {
            Id = Guid.CreateVersion7(), UserId = userId, LeadId = anonymised ? Guid.Empty : Guid.NewGuid(), PositionId = Guid.NewGuid(), ClientKey = Key(), ReplyVersion = at,
            ToAddress = anonymised ? "" : "x@example.test", Subject = "x", AttachmentName = "x.docx", Status = SendStatus.Unknown, CreatedAt = at, Anonymised = anonymised,
        };
        var justInside = Row(now.AddHours(-24).AddSeconds(1), true);
        var exactly = Row(now.AddHours(-24), true);
        var justOutside = Row(now.AddHours(-24).AddSeconds(-1), true);
        var yearInside = Row(now.AddMonths(-12).AddSeconds(1), false);
        var yearOutside = Row(now.AddMonths(-12).AddSeconds(-1), false);
        await factory.WithDbAsync(async db => { db.Set<ReplySend>().AddRange(justInside, exactly, justOutside, yearInside, yearOutside); return await db.SaveChangesAsync(); });
        await factory.WithDbAsync(async db => { await new ReplySendRetention(db, new FixedClock(clock), NullLogger<ReplySendRetention>.Instance).CleanAsync(CancellationToken.None); return 0; });
        var kept = (await SendsAsync(userId)).Select(x => x.Id).ToHashSet();
        Assert.Contains(justInside.Id, kept);
        Assert.Contains(exactly.Id, kept); // the hold ends at exactly 24 hours; the record goes at the next hourly run after it
        Assert.DoesNotContain(justOutside.Id, kept);
        Assert.Contains(yearInside.Id, kept);
        Assert.DoesNotContain(yearOutside.Id, kept);
    }

    [Fact]
    public async Task A_prepared_email_whose_job_was_deleted_is_not_done_and_a_new_preparation_starts()
    {
        var r = await ReadyAsync("pr1");
        Assert.Equal("done", (await (await r.Client.GetAsync($"{Mail}/leads/{r.LeadId}/prepare-status")).ReadJsonAsync())["state"]!.GetValue<string>());
        Assert.Equal(HttpStatusCode.NoContent, (await r.Client.DeleteAsync($"/api/v1/positions/{r.PositionId}")).StatusCode);
        Assert.Equal("idle", (await (await r.Client.GetAsync($"{Mail}/leads/{r.LeadId}/prepare-status")).ReadJsonAsync())["state"]!.GetValue<string>());
        var started = await r.Client.PostAsync($"{Mail}/leads/{r.LeadId}/prepare-start", null);
        Assert.Equal(HttpStatusCode.Accepted, started.StatusCode);
        Assert.Equal("running", (await started.ReadJsonAsync())["state"]!.GetValue<string>());
        for (var i = 0; i < 200; i++) // let it finish before the test ends
        {
            if ((await (await r.Client.GetAsync($"{Mail}/leads/{r.LeadId}/prepare-status")).ReadJsonAsync())["state"]!.GetValue<string>() != "running") break;
            await Task.Delay(50);
        }
    }

    // ---- Round 3 ----

    /// <summary>Holds the person's send lock in another connection, as a deletion in the middle of its work would.</summary>
    private async Task<(Microsoft.EntityFrameworkCore.Storage.IDbContextTransaction Tx, IServiceScope Scope, CareerStudio.Modules.Shared.Persistence.CareerStudioDbContext Db)> HoldLockAsync(Guid userId)
    {
        var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<CareerStudio.Modules.Shared.Persistence.CareerStudioDbContext>();
        var tx = await db.Database.BeginTransactionAsync();
        await db.Database.ExecuteSqlRawAsync("EXEC sp_getapplock @Resource = {0}, @LockMode = 'Exclusive', @LockOwner = 'Transaction', @LockTimeout = 5000", $"replysend:{userId:N}");
        return (tx, scope, db);
    }

    [Theory]
    [InlineData("email")]
    [InlineData("job")]
    [InlineData("gmail")]
    [InlineData("account")]
    public async Task A_deletion_that_finishes_after_Send_was_pressed_but_before_the_record_is_written_stops_the_send(string what)
    {
        var r = await ReadyAsync("race-" + what);
        var body = await B(r, Key());
        var count = factory.MailSender.Sent.Count;
        var (tx, scope, db) = await HoldLockAsync(r.UserId);
        Task<HttpResponseMessage> send;
        try
        {
            send = r.Client.PostAsJsonAsync(Url(r.PositionId, "send"), body);
            await Task.Delay(2000); // the send is waiting for the lock
            switch (what)
            {
                case "email": await db.Set<JobLead>().Where(l => l.UserId == r.UserId).ExecuteDeleteAsync(); break;
                case "job": await db.Positions.Where(p => p.UserId == r.UserId).ExecuteDeleteAsync(); break;
                case "gmail": await db.Set<MailSettings>().Where(m => m.UserId == r.UserId).ExecuteUpdateAsync(m => m.SetProperty(x => x.GmailToken, (string?)null)); break;
                default: await db.Users.Where(u => u.Id == r.UserId).ExecuteDeleteAsync(); break;
            }
            await tx.CommitAsync();
        }
        finally { await tx.DisposeAsync(); scope.Dispose(); }
        var response = await send;
        Assert.Contains(response.StatusCode, new[] { HttpStatusCode.Conflict, HttpStatusCode.NotFound });
        Assert.Equal(count, factory.MailSender.Sent.Count); // nothing was handed to the sender
        Assert.Empty(await SendsAsync(r.UserId));          // and nothing was written
        Assert.Empty(await AuditAsync(r.UserId));
    }

    private Task<Guid> MakeGuestAsync(DateTime createdAt, bool guest = true) => factory.WithDbAsync(async db =>
    {
        var id = Guid.CreateVersion7();
        db.Users.Add(new User { Id = id, Email = $"guest-{id:N}@guest.invalid", AuthProviderId = (guest ? "guest:" : "email:") + id.ToString("N"), CreatedAt = createdAt, LastSignInAt = createdAt, SecurityStamp = "s" });
        await db.SaveChangesAsync();
        return id;
    });

    [Fact]
    public async Task The_hourly_cleanup_removes_a_free_try_over_the_limit_with_its_data_and_leaves_the_rest()
    {
        var old = await MakeGuestAsync(DateTime.UtcNow.AddHours(-25));
        var fresh = await MakeGuestAsync(DateTime.UtcNow.AddHours(-23));
        var fromGuest = await MakeGuestAsync(DateTime.UtcNow.AddHours(-30), guest: false); // an account made from a free try
        // The free try's work: a resume, with its file.
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add(ApiFactory.UserHeader, old.ToString());
        client.DefaultRequestHeaders.Add("X-CareerStudio-Client", "web");
        await client.SetBaseResumeAsync();
        Assert.True(await factory.WithDbAsync(db => db.Resumes.AnyAsync(x => x.UserId == old)));

        await ReplySendCleanupService.RunOnceAsync(factory.Services.GetRequiredService<IServiceScopeFactory>(), CancellationToken.None);

        Assert.False(await factory.WithDbAsync(db => db.Users.AnyAsync(u => u.Id == old)));
        Assert.False(await factory.WithDbAsync(db => db.Resumes.AnyAsync(x => x.UserId == old)));
        Assert.True(await factory.WithDbAsync(db => db.Users.AnyAsync(u => u.Id == fresh)));
        Assert.True(await factory.WithDbAsync(db => db.Users.AnyAsync(u => u.Id == fromGuest)));
    }
}
