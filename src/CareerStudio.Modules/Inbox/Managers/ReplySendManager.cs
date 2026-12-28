using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using CareerStudio.Modules.Exports.Managers;
using CareerStudio.Modules.Identity.Managers;
using CareerStudio.Modules.Inbox.BusinessObjects;
using CareerStudio.Modules.Inbox.DataObjects;
using CareerStudio.Modules.Inbox.ExternalServices;
using CareerStudio.Modules.Jobs.Managers;
using CareerStudio.Modules.Jobs.DataObjects;
using CareerStudio.Modules.Resumes.Managers;
using CareerStudio.Modules.Shared;
using CareerStudio.Modules.Shared.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace CareerStudio.Modules.Inbox.Managers;

/// <summary>
/// Sending the reply to a job email, on the person's own click (decision of 2026-12-17). One reply at a time: the person has seen the
/// preview and pressed Send. The recipient is never taken from the request: it is the job email's Reply-To, else its sender, from
/// the person's own record. The attachment is the person's own tailored resume, named by the server. Each press is one record
/// ("sending" before Gmail is called), so a double click, a retry or a second tab sends once. Nothing is logged but ids and codes.
/// </summary>
public sealed partial class ReplySendManager(
    CareerStudioDbContext db, ICurrentUser currentUser, MailIntake intake, ReplyManager replies, ResumeManager resumes, DownloadManager downloads,
    IMailSender sender, TokenVault vault, TimeProvider clock, ILogger<ReplySendManager> logger)
{
    public const int MaxPerHour = 5;
    public const int MaxPerDay = 20;
    public const int MaxSubject = 300;
    public const int MaxBody = 20_000;
    /// <summary>A "sending" record older than this is treated as unconfirmed: the call never came back.</summary>
    private static readonly TimeSpan StaleSending = TimeSpan.FromMinutes(2);
    private static readonly string[] Allowed = ["subject", "body", "clientKey", "previewToken"];

    private DateTime Now => clock.GetUtcNow().UtcDateTime;

    // ---- Preview ----

    public async Task<ReplySendPreviewDto> PreviewAsync(Guid positionId, CancellationToken ct)
    {
        var c = await LoadAsync(positionId, ct);
        var warnings = new List<string>();
        var settings = await intake.SettingsAsync(currentUser.UserId, ct);
        var (replyToWarnings, replyToCheck) = ReplyToCheck(c.Lead, c.To);
        if (c.To is null) warnings.Add("The recruiter's address could not be found in their email, so this cannot be sent from here.");
        else
        {
            if (NoReply().IsMatch(c.To)) warnings.Add("This looks like a no-reply address: the recruiter may never read what you send.");
            var own = await OwnAddressesAsync(settings, ct);
            if (own.Contains(c.To, StringComparer.OrdinalIgnoreCase)) warnings.Add("This is your own address, not the recruiter's.");
        }
        warnings.AddRange(replyToWarnings);
        var attachment = await TailoredAsync(positionId, ct);
        var subject = c.Lead.Source == "gmail" && c.Lead.Subject.Length > 0
            ? (c.Lead.Subject.StartsWith("re:", StringComparison.OrdinalIgnoreCase) ? c.Lead.Subject : "Re: " + c.Lead.Subject) : c.Reply.Subject;

        var unresolved = await UnresolvedAsync(c.Lead.Id, ct);
        var heldUntil = unresolved is null ? await HeldUntilAsync(ct) : null;
        var thisVersion = await db.Set<ReplySend>().AsNoTracking().Where(s => s.LeadId == c.Lead.Id && s.ReplyVersion == c.Reply.CreatedAt && s.Status != SendStatus.Failed && !s.Anonymised).FirstOrDefaultAsync(ct);
        var blocker = unresolved is not null ? Unconfirmed409()
            : heldUntil is { } until ? new Refusal("send_held", HeldException(until).Message)
            : thisVersion is { Status: SendStatus.Sent } ? new("already_sent", "This reply was already sent. Write a new reply if you want to send another.")
            : thisVersion is not null ? new("send_in_progress", "This reply is being sent. Wait a moment and look at the job again.")
            : Blocker(settings, attachment, c.To);
        var (sent, earlier) = await PositionSourceEmail.SentAsync(db, currentUser.UserId, positionId, c.Reply.CreatedAt, ct);
        return new ReplySendPreviewDto(c.To, OneLine(subject), c.Reply.Body, attachment?.FileName, warnings)
        {
            From = DraftMime.Address(c.Lead.FromAddress), ReplyToCheck = replyToCheck,
            CanSend = blocker is null, Blocker = blocker?.Code, BlockerMessage = blocker?.Message,
            PreviewToken = attachment is not null && c.To is not null ? Token(positionId, c, c.To, attachment) : null,
            Unresolved = unresolved is null ? null : new UnresolvedSendDto(unresolved.Id, "unconfirmed", Utc(unresolved.CreatedAt), unresolved.ToAddress),
            Hold = heldUntil is { } h ? new SendHoldDto("cleared_by_deletion", Utc(h)) : null,
            ReplySent = sent, EarlierSends = earlier, DraftMayRemain = c.Lead.DraftId is not null,
        };
    }

    // ---- Send ----

    public async Task<ReplySendDto> SendAsync(Guid positionId, JsonElement body, CancellationToken ct)
    {
        var request = Parse(body);
        var c = await LoadAsync(positionId, ct);
        var hash = HashOf(request.Subject, request.Body, request.Token);

        // The same press again (a double click, a retry, a second tab): the first result, whatever has become of it.
        var first = await db.Set<ReplySend>().AsNoTracking().FirstOrDefaultAsync(s => s.UserId == currentUser.UserId && s.LeadId == c.Lead.Id && s.ClientKey == request.ClientKey, ct);
        if (first is not null) return Replay(first, hash, c);

        var settings = await intake.SettingsAsync(currentUser.UserId, ct);
        var attachment = await TailoredAsync(positionId, ct);
        if (Blocker(settings, attachment, c.To) is { } blocker) throw new StateConflictException(blocker.Code, blocker.Message);
        var to = c.To!;
        ArgumentNullException.ThrowIfNull(attachment); // Blocker said there is one
        // What the person looked at must be what goes: never "the newest" resume instead of the one that was previewed.
        if (!SameToken(Token(positionId, c, to, attachment!), request.Token))
            throw new StateConflictException("preview_changed", "The reply, the address or the resume changed after you looked at it. Look at the preview again, then send.");

        string token;
        try { token = vault.Open(settings.GmailToken!); }
        catch (CryptographicException) { throw new StateConflictException("gmail_reconnect", "The Gmail connection can no longer be read. Connect Gmail again in Me, Email."); }

        var file = await downloads.DownloadAsync(attachment.ResumeId, DownloadFormats.Word, ct);
        // The file was made from the resume's current revision: check that it is still the revision that was previewed, so an edit racing this send cannot put other text in the attachment.
        var after = await TailoredAsync(positionId, ct);
        if (after is null || !SameToken(Token(positionId, c, to, after), request.Token))
            throw new StateConflictException("preview_changed", "The resume changed while the reply was being made. Look at the preview again, then send.");

        // The limits, the holds and the "sending" record are one step, held by a lock on this person until the transaction ends: parallel
        // sends (any keys) take their turn, so the limit is exact and the same press is found, not sent twice.
        ReplySend record;
        await using (var tx = await db.Database.BeginTransactionAsync(ct))
        {
            await LockAsync(ct);
            // The lock was waited for: what the person pressed Send on may be gone now ("Delete everything", a deleted job or account, Gmail given up,
            // another preview). Read it again; if it differs, nothing is written and nothing is sent.
            await RecheckAsync(positionId, request.Token, ct);
            var same = await db.Set<ReplySend>().AsNoTracking().FirstOrDefaultAsync(s => s.UserId == currentUser.UserId && s.LeadId == c.Lead.Id && s.ClientKey == request.ClientKey, ct);
            if (same is not null) return Replay(same, hash, c);
            // An unconfirmed send holds every version of the reply to this job email until the person says whether it went.
            if (await UnresolvedAsync(c.Lead.Id, ct) is not null) throw Unconfirmed409Exception();
            if (await HeldUntilAsync(ct) is { } heldUntil) throw HeldException(heldUntil);
            var live = await db.Set<ReplySend>().AsNoTracking().FirstOrDefaultAsync(s => s.LeadId == c.Lead.Id && s.ReplyVersion == c.Reply.CreatedAt && s.Status != SendStatus.Failed && !s.Anonymised, ct);
            if (live is not null) throw SameVersion(live);
            await CheckLimitsAsync(ct);
            var now = Now;
            record = new ReplySend
            {
                Id = Guid.CreateVersion7(), UserId = currentUser.UserId, LeadId = c.Lead.Id, PositionId = positionId, ClientKey = request.ClientKey,
                ReplyVersion = c.Reply.CreatedAt, ToAddress = to, Subject = request.Subject, AttachmentId = attachment.ResumeId, AttachmentName = file.FileName,
                Status = SendStatus.Sending, CreatedAt = now, ContentHash = hash,
            };
            db.Set<ReplySend>().Add(record);
            db.Set<ReplySendAudit>().Add(ReplySendAudit.Of(record, now));
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }

        // From here the message may leave. Nothing below uses the request's token, and anything unexpected means "may have been sent".
        SentMail? sent = null;
        MailSendFailure? failure = null;
        try
        {
            var mail = new DraftEmail(to, request.Subject, request.Body, c.Lead.GmailThreadId, c.Lead.MessageIdHeader, new DraftAttachment(file.FileName, file.ContentType, file.Bytes));
            // Not tied to the browser: if the person closes the tab after Gmail took the message, the record still gets closed.
            using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(45));
            sent = await sender.SendAsync(token, mail, limit.Token);
        }
        catch (MailSendException e) { failure = e.Failure; }
        catch (Exception e)
        {
            failure = MailSendFailure.Unknown;
            logger.LogError("A send ended unexpectedly and is recorded as unconfirmed: send {SendId}, {Type}.", record.Id, e.GetType().Name);
        }

        // The outcome and its audit row are saved first, on their own, under the same lock as "Delete everything about my email": the row is read
        // again, and if it was blanked meanwhile only its status is saved (no audit row with an address, no Gmail id).
        var done = Now;
        try
        {
            await using var tx = await db.Database.BeginTransactionAsync(CancellationToken.None);
            await SendLock.AcquireAsync(db, currentUser.UserId, CancellationToken.None);
            await db.Entry(record).ReloadAsync(CancellationToken.None);
            if (db.Entry(record).State != EntityState.Detached) // detached: the account was deleted meanwhile, nothing is kept
            {
                record.CompletedAt = done;
                if (sent is not null)
                {
                    record.Status = SendStatus.Sent;
                    if (!record.Anonymised) record.GmailMessageId = sent.MessageId.Length > 64 ? sent.MessageId[..64] : sent.MessageId;
                }
                else
                {
                    record.Status = failure == MailSendFailure.Unknown ? SendStatus.Unknown : SendStatus.Failed;
                    record.ErrorCode = failure switch { MailSendFailure.Reconnect => "gmail_reconnect", MailSendFailure.Unknown => "send_unconfirmed", _ => "send_failed" };
                }
                if (!record.Anonymised) db.Set<ReplySendAudit>().Add(ReplySendAudit.Of(record, done));
                await db.SaveChangesAsync(CancellationToken.None);
            }
            await tx.CommitAsync(CancellationToken.None);
        }
        catch (Exception e)
        {
            // The row stays "sending" and is read as unconfirmed once it is old enough: never "failed", never stuck.
            logger.LogError("The outcome of a send could not be saved: send {SendId}, {Type}.", record.Id, e.GetType().Name);
            throw new UpstreamFailedException("send_unconfirmed", "The reply may have been sent, but this page could not be told. Check Sent in Gmail before you try again.");
        }

        if (sent is not null)
        {
            // The job is updated separately: if it was deleted meanwhile, the record above still stands.
            await MarkSentAsync(positionId, done);
            logger.LogInformation("A reply was sent from the app: send {SendId}.", record.Id);
            return Result(record, c.Lead.DraftId is not null);
        }

        if (failure == MailSendFailure.Reconnect)
        {
            try
            {
                (settings.GmailProblem, settings.GmailCanDraft) = ("Google no longer accepts the connection. Connect Gmail again.", false);
                await db.SaveChangesAsync(CancellationToken.None);
            }
            catch (Exception e) { logger.LogWarning("The Gmail connection note could not be saved: {Type}.", e.GetType().Name); }
        }
        logger.LogWarning("A reply was not sent: send {SendId}, {Code}.", record.Id, record.ErrorCode);
        throw Failure(record);
    }

    /// <summary>Under the lock, before the record is written: the job, its email, the Gmail connection and the previewed token must still be what they were.</summary>
    private async Task RecheckAsync(Guid positionId, string token, CancellationToken ct)
    {
        Context now;
        try { now = await LoadAsync(positionId, ct); }
        catch (NotFoundException) { throw new StateConflictException("preview_changed", "The job or its email was deleted while you were sending. Nothing was sent."); }
        var connection = await db.Set<MailSettings>().AsNoTracking().Where(m => m.UserId == currentUser.UserId).Select(m => new { m.GmailToken, m.GmailCanDraft }).FirstOrDefaultAsync(ct);
        if (connection?.GmailToken is null) throw new StateConflictException("gmail_not_connected", "Gmail is not connected. Connect it in Me, Email, then come back.");
        if (!connection.GmailCanDraft) throw new StateConflictException("gmail_compose_not_granted", "Gmail was connected without the permission to send your reply. Connect Gmail again in Me, Email and allow it.");
        var attachment = await TailoredAsync(positionId, ct);
        if (attachment is null || now.To is null || !SameToken(Token(positionId, now, now.To, attachment), token))
            throw new StateConflictException("preview_changed", "The reply, the address or the resume changed after you looked at it. Look at the preview again, then send.");
    }

    // ---- The person's word about an unconfirmed send ----

    /// <summary>"It was sent" or "It was not sent", for an unconfirmed send of this job's email. Audited; "sent" is the person's statement.</summary>
    public async Task<ReplySendPreviewDto> ResolveAsync(Guid positionId, JsonElement body, CancellationToken ct)
    {
        if (currentUser.IsGuest) throw new AccountException(403, "account_required", "Create an account to send a reply from here.");
        if (body.ValueKind != JsonValueKind.Object) throw new BadRequestException("invalid_body", "The reply was not sent. Open the preview again, then press Send.");
        Guid? sendId = null;
        string? outcome = null;
        foreach (var p in body.EnumerateObject())
        {
            switch (p.Name.ToLowerInvariant())
            {
                case "sendid": sendId = p.Value.ValueKind == JsonValueKind.String && Guid.TryParse(p.Value.GetString(), out var g) ? g : null; break;
                case "outcome": outcome = p.Value.ValueKind == JsonValueKind.String ? p.Value.GetString() : null; break;
                default: throw new BadRequestException("unexpected_field", "Only the send and what happened to it can be given.");
            }
        }
        if (sendId is null) throw ValidationFailedException.For("sendId", "The reply was not sent. Open the preview again, then press Send.");
        if (outcome is not ("sent" or "not_sent")) throw ValidationFailedException.For("outcome", "Choose \"sent\" or \"not_sent\".");
        if (!await db.Positions.AsNoTracking().AnyAsync(p => p.Id == positionId && p.UserId == currentUser.UserId, ct)) throw new NotFoundException("That job");
        // The send belongs to the person and the job email, not to one job: if the job was deleted and the email added again, it can still be settled from the new job.
        var leadId = await db.Set<JobLead>().AsNoTracking().Where(l => l.UserId == currentUser.UserId && l.PositionId == positionId).OrderByDescending(l => l.ReceivedAt)
            .Select(l => (Guid?)l.Id).FirstOrDefaultAsync(ct) ?? throw new NotFoundException("That job email");

        var markPosition = false;
        DateTime done;
        await using (var tx = await db.Database.BeginTransactionAsync(ct))
        {
            await LockAsync(ct);
            var row = await db.Set<ReplySend>().FirstOrDefaultAsync(s => s.Id == sendId && s.UserId == currentUser.UserId && s.LeadId == leadId && !s.Anonymised, ct)
                ?? throw new NotFoundException("That send");
            var wantSent = outcome == "sent";
            if (row.ConfirmedByPerson && (wantSent ? row.Status == SendStatus.Sent : row.Status == SendStatus.Failed && row.ErrorCode == NotSentByPerson))
                return await PreviewAsync(positionId, ct); // the same word again changes nothing
            if (row.Status == SendStatus.Sending && !Unconfirmed(row)) throw new StateConflictException("send_in_progress", "This reply is still being sent. Wait a moment, then say whether it went.");
            if (!Unconfirmed(row)) throw new StateConflictException("nothing_to_resolve", "This send is already settled.");
            done = Now;
            row.PositionId = positionId; // the job it is settled from now
            row.ConfirmedByPerson = true;
            row.ResolvedAt = done;
            if (wantSent) { row.Status = SendStatus.Sent; row.CompletedAt ??= done; markPosition = true; }
            else (row.Status, row.ErrorCode, row.CompletedAt) = (SendStatus.Failed, NotSentByPerson, row.CompletedAt ?? done);
            db.Set<ReplySendAudit>().Add(ReplySendAudit.Of(row, done, wantSent ? "sent" : "not_sent", PersonStatement));
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            logger.LogInformation("The person settled an unconfirmed send: send {SendId}, {Outcome}.", row.Id, outcome);
        }
        if (markPosition) await MarkSentAsync(positionId, done);
        return await PreviewAsync(positionId, ct);
    }

    private const string NotSentByPerson = "not_sent_by_person";
    private const string PersonStatement = "person_statement";

    /// <summary>The job moves to applied when it was saved and carries the sent time. Best effort: the job may be gone, and the send record stands without it.</summary>
    private async Task MarkSentAsync(Guid positionId, DateTime done)
    {
        try
        {
            var position = await db.Positions.FirstOrDefaultAsync(p => p.Id == positionId && p.UserId == currentUser.UserId, CancellationToken.None);
            if (position is null) return;
            position.ReplySentAt = done;
            // Applied, unless the job is already further along than that.
            if (position.Stage == PositionStages.Saved)
            {
                position.Stage = PositionStages.Applied;
                (position.AppliedAt, position.InterviewAt, position.OfferAt, position.ClosedAt) = (position.AppliedAt ?? done, null, null, null);
                position.StageChangedAt = done;
            }
            await db.SaveChangesAsync(CancellationToken.None);
        }
        catch (Exception e)
        {
            logger.LogWarning("The job could not be updated after a send: {Type}.", e.GetType().Name);
        }
    }

    // ---- The pieces ----

    private sealed record Parsed(string Subject, string Body, string ClientKey, string Token, Guid AttachmentId);
    private sealed record Context(JobLead Lead, ReplyDto Reply, string? To);
    private sealed record Attachment(Guid ResumeId, string FileName, Guid RevisionId, string Name);
    private sealed record Refusal(string Code, string Message);

    /// <summary>The body may hold a subject, a body and a client key, and nothing else: above all no recipient.</summary>
    private static Parsed Parse(JsonElement body)
    {
        if (body.ValueKind != JsonValueKind.Object) throw new BadRequestException("invalid_body", "Send the subject and the text of the reply.");
        string? subject = null, text = null, key = null, previewToken = null;
        foreach (var p in body.EnumerateObject())
        {
            if (!Allowed.Contains(p.Name, StringComparer.OrdinalIgnoreCase))
                throw new BadRequestException("unexpected_field", "The reply goes to the person who wrote the job email. It cannot be sent anywhere else from here.");
            var value = p.Value.ValueKind == JsonValueKind.String ? p.Value.GetString() : null;
            switch (p.Name.ToLowerInvariant()) { case "subject": subject = value; break; case "body": text = value; break; case "previewtoken": previewToken = value; break; default: key = value; break; }
        }
        var line = OneLine(subject);
        if (line.Length == 0) throw ValidationFailedException.For("subject", "Give the reply a subject.");
        if (line.Length > MaxSubject) throw ValidationFailedException.For("subject", $"Keep the subject to {MaxSubject} characters.");
        var clean = (text ?? "").Replace("\0", "").ReplaceLineEndings("\n").Trim();
        if (clean.Length == 0) throw ValidationFailedException.For("body", "The reply has no text.");
        if (clean.Length > MaxBody) throw ValidationFailedException.For("body", $"Keep the reply to {MaxBody:N0} characters.");
        if (key is null || !ClientKeyShape().IsMatch(key)) throw ValidationFailedException.For("clientKey", "The reply was not sent. Open the preview again, then press Send.");
        if (previewToken is null || !TokenShape().IsMatch(previewToken)) throw ValidationFailedException.For("previewToken", "The reply was not sent. Open the preview again, then press Send.");
        return new Parsed(line, clean, key, previewToken, Guid.ParseExact(previewToken[..32], "N"));
    }

    /// <summary>Binds a send to what the person previewed: the reply version, the address and the attachment. Checked against the current state when sending.</summary>
    private string Token(Guid positionId, Context c, string to, Attachment a) =>
        a.ResumeId.ToString("N") + "." + Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(
            $"v2|{currentUser.UserId:N}|{positionId:N}|{c.Reply.CreatedAt.Ticks}|{to.ToLowerInvariant()}|{a.ResumeId:N}|{a.RevisionId:N}|{a.Name.Length}:{a.Name}")))[..32].ToLowerInvariant();

    private static bool SameToken(string expected, string given) =>
        CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(expected), Encoding.ASCII.GetBytes(given.ToLowerInvariant()));

    /// <summary>What one press of Send said, without keeping it: a hash of the subject, the text and the attachment (the token names its id, revision and name).</summary>
    private static string HashOf(string subject, string body, string token) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes($"{subject.Length}:{subject}|{body.Length}:{body}|{token.ToLowerInvariant()}")));

    /// <summary>Header text on one line: no CR, LF or other control character can start a new header.</summary>
    private static string OneLine(string? value) => Controls().Replace(value ?? "", " ").Trim();

    private async Task<Context> LoadAsync(Guid positionId, CancellationToken ct)
    {
        if (currentUser.IsGuest) throw new AccountException(403, "account_required", "Create an account to send a reply from here.");
        // Owner only: someone else's position is "not found", as everywhere.
        if (!await db.Positions.AsNoTracking().AnyAsync(p => p.Id == positionId && p.UserId == currentUser.UserId, ct)) throw new NotFoundException("That job");
        var lead = await db.Set<JobLead>().AsNoTracking().Where(l => l.UserId == currentUser.UserId && l.PositionId == positionId)
            .OrderByDescending(l => l.ReceivedAt).FirstOrDefaultAsync(ct) ?? throw new NotFoundException("That job email");
        var reply = (await replies.GetAsync(positionId, ct)).Reply ?? throw new StateConflictException("no_reply", "Write the reply first, then send it.");
        // Where they asked replies to go, else who sent it.
        var to = new[] { lead.ReplyTo, lead.FromAddress }.Select(DraftMime.Address).FirstOrDefault(a => a is not null);
        return new Context(lead, reply, to);
    }

    private async Task<Attachment?> TailoredAsync(Guid positionId, CancellationToken ct)
    {
        var ids = await db.PositionTailorings.AsNoTracking().Where(t => t.PositionId == positionId && t.ResultResumeId != null)
            .OrderByDescending(t => t.DecidedAt ?? t.CreatedAt).Select(t => t.ResultResumeId!.Value).ToListAsync(ct);
        foreach (var id in ids)
        {
            try
            {
                var resume = (await resumes.GetAsync(id, ct)).Value;
                return new Attachment(id, DownloadManager.FileName(resume.Name) + ".docx", resume.RevisionId, resume.Name);
            }
            catch (NotFoundException) { }
        }
        return null;
    }

    private Refusal? Blocker(MailSettings settings, Attachment? attachment, string? to) =>
        !sender.Enabled ? new("sending_off", "Sending is not switched on in this copy of Career Studio.")
        : settings.GmailToken is null ? new("gmail_not_connected", "Gmail is not connected. Connect it in Me, Email, then come back.")
        : !settings.GmailCanDraft ? new("gmail_compose_not_granted", "Gmail was connected without the permission to send your reply. Connect Gmail again in Me, Email and allow it.")
        : attachment is null ? new("no_tailored_resume", "Make the tailored resume first: the reply goes with it.")
        : to is null ? new("no_recipient", "The recruiter's address could not be found in their email, so this cannot be sent from here.")
        : null;

    private async Task<string?[]> OwnAddressesAsync(MailSettings settings, CancellationToken ct) =>
        [settings.GmailAddress, await db.Users.AsNoTracking().Where(u => u.Id == currentUser.UserId).Select(u => u.Email).FirstOrDefaultAsync(ct)];

    /// <summary>Waits for the one lock held for this person (until the transaction ends), so their sends are counted and recorded one at a time.</summary>
    private Task LockAsync(CancellationToken ct) => SendLock.AcquireAsync(db, currentUser.UserId, ct);

    private async Task CheckLimitsAsync(CancellationToken ct)
    {
        var now = Now;
        var times = await db.Set<ReplySend>().AsNoTracking().Where(s => s.UserId == currentUser.UserId && s.CreatedAt > now.AddDays(-1)).Select(s => s.CreatedAt).ToListAsync(ct);
        var hour = times.Where(t => t > now.AddHours(-1)).ToList();
        var wait = TimeSpan.Zero;
        if (hour.Count >= MaxPerHour) wait = hour.Min().AddHours(1) - now;
        if (times.Count >= MaxPerDay) wait = TimeSpan.FromTicks(Math.Max(wait.Ticks, (times.Min().AddDays(1) - now).Ticks));
        if (wait == TimeSpan.Zero) return;
        var seconds = (int)Math.Ceiling(Math.Max(wait.TotalSeconds, 1));
        var minutes = (int)Math.Ceiling(seconds / 60.0);
        throw new SendLimitException(seconds, $"You have sent a lot of replies. Try again in {(minutes >= 120 ? $"{(minutes + 59) / 60} hours" : minutes == 1 ? "a minute" : $"{minutes} minutes")}.");
    }

    private bool Unconfirmed(ReplySend r) => r.Status == SendStatus.Unknown || (r.Status == SendStatus.Sending && Now - r.CreatedAt > StaleSending);

    /// <summary>
    /// A send of this job email whose outcome is not known: Gmail did not answer, or the app stopped first (a "sending" record older than two
    /// minutes). Also one kept without its details after the person deleted their email data, for as long as the limit windows need.
    /// </summary>
    private async Task<ReplySend?> UnresolvedAsync(Guid leadId, CancellationToken ct)
    {
        var rows = await db.Set<ReplySend>().AsNoTracking()
            .Where(s => s.UserId == currentUser.UserId && (s.Status == SendStatus.Unknown || s.Status == SendStatus.Sending)
                && !s.Anonymised && s.LeadId == leadId)
            .OrderBy(s => s.CreatedAt).ToListAsync(ct);
        return rows.FirstOrDefault(Unconfirmed);
    }

    /// <summary>
    /// When a blanked unconfirmed send stops holding new sends: 24 hours after it was tried. Null when there is none. The person cannot settle it (the
    /// job email it was about is gone), so it is shown as a time, not as a question.
    /// </summary>
    private async Task<DateTime?> HeldUntilAsync(CancellationToken ct)
    {
        var from = Now.AddHours(-ReplySendAudit.AnonymisedKeepHours);
        var latest = await db.Set<ReplySend>().AsNoTracking().Where(s => s.UserId == currentUser.UserId && s.Anonymised && s.Status == SendStatus.Unknown && s.CreatedAt > from)
            .MaxAsync(s => (DateTime?)s.CreatedAt, ct);
        return latest?.AddHours(ReplySendAudit.AnonymisedKeepHours);
    }

    private static StateConflictException HeldException(DateTime until) =>
        new("send_held", $"You deleted your email data while a reply to a job email was not confirmed, so it cannot be checked here. You can send again after {until:yyyy-MM-dd HH:mm} UTC.");

    private static Refusal Unconfirmed409() => new("send_unconfirmed", "An earlier reply to this job email may or may not have been sent. Check Sent in Gmail, then say whether it was sent.");
    private static StateConflictException Unconfirmed409Exception() { var r = Unconfirmed409(); return new StateConflictException(r.Code, r.Message); }

    private StateConflictException SameVersion(ReplySend other) => other.Status == SendStatus.Sent
        ? new StateConflictException("already_sent", "This reply was already sent. Write a new reply if you want to send another.")
        : Unconfirmed(other)
            ? Unconfirmed409Exception()
            : new StateConflictException("send_in_progress", "This reply is being sent. Wait a moment and look at the job again.");

    /// <summary>The same press again: the first result, unless the content differs (then the key is being reused for something else).</summary>
    private ReplySendDto Replay(ReplySend first, string hash, Context c)
    {
        if (first.ContentHash.Length > 0 && !string.Equals(first.ContentHash, hash, StringComparison.Ordinal))
            throw new StateConflictException("key_reused", "This press of Send was already used for a different reply. Look at the preview again, then send.");
        return Result(first, c.Lead.DraftId is not null);
    }

    /// <summary>What a stored record says now: the result when it was sent or is still going, the same refusal when it was not.</summary>
    private ReplySendDto Result(ReplySend r, bool draftMayRemain)
    {
        var sending = r.Status == SendStatus.Sending && !Unconfirmed(r);
        if (r.Status == SendStatus.Sent || sending)
            return new ReplySendDto(r.Status, r.ToAddress, r.Subject, r.AttachmentName, r.Status == SendStatus.Sent ? DateTime.SpecifyKind(r.CompletedAt ?? r.CreatedAt, DateTimeKind.Utc) : null, r.ClientKey) { DraftMayRemain = draftMayRemain };
        throw Failure(r);
    }

    private static DateTime Utc(DateTime value) => DateTime.SpecifyKind(value, DateTimeKind.Utc);

    /// <summary>
    /// Whether the address the reply goes to differs from the one who wrote to the person. Another domain is the stronger case (an impersonator
    /// asks for replies elsewhere); several Reply-To addresses or an unreadable one are not used, and the person is told.
    /// </summary>
    private static (List<string> Warnings, string? Check) ReplyToCheck(JobLead lead, string? to)
    {
        var warnings = new List<string>();
        string? check = null;
        var from = DraftMime.Address(lead.FromAddress);
        if (!string.IsNullOrWhiteSpace(lead.ReplyTo) && from is not null)
        {
            var listed = DraftMime.Addresses(lead.ReplyTo);
            if (listed.Count != 1)
                warnings.Add($"The email asks for replies at {(listed.Count > 1 ? "several addresses" : "an address that could not be read")}, so this reply goes to {from}, who wrote to you.");
            else if (!string.Equals(listed[0], from, StringComparison.OrdinalIgnoreCase))
            {
                var fromDomain = from[(from.IndexOf('@') + 1)..].ToLowerInvariant();
                var toDomain = listed[0][(listed[0].IndexOf('@') + 1)..].ToLowerInvariant();
                var same = fromDomain == toDomain || fromDomain.EndsWith("." + toDomain, StringComparison.Ordinal) || toDomain.EndsWith("." + fromDomain, StringComparison.Ordinal);
                check = same ? "address" : "domain";
                warnings.Add(same
                    ? $"Replies go to {listed[0]}, not to {from}, who wrote to you. Check it before you send."
                    : $"Replies go to {listed[0]}, at a different domain from {from}, who wrote to you. Check it carefully before you send.");
            }
        }
        if (to is not null && to[(to.IndexOf('@') + 1)..].Split('.').Any(l => l.StartsWith("xn--", StringComparison.OrdinalIgnoreCase)))
            warnings.Add("This address uses an international (xn--) domain, which can look like another name. Check it letter by letter before you send.");
        return (warnings, check);
    }

    private static AppException Failure(ReplySend r) => r.Status == SendStatus.Failed && r.ErrorCode == "gmail_reconnect"
        ? new StateConflictException("gmail_reconnect", "Google no longer accepts the Gmail connection. Connect Gmail again in Me, Email. Your text is kept.")
        : r.Status == SendStatus.Failed
            ? new UpstreamFailedException("send_failed", "Gmail did not send the reply. Your text is kept: try again, or leave it as a draft.")
            : new UpstreamFailedException("send_unconfirmed", "Gmail did not say whether the reply went. Check Sent in Gmail before you try again: it may have been sent.");

    [GeneratedRegex(@"[\p{C}]+")] private static partial Regex Controls();
    [GeneratedRegex(@"^[A-Za-z0-9_\-]{8,64}$")] private static partial Regex ClientKeyShape();
    [GeneratedRegex(@"^[0-9a-fA-F]{32}\.[0-9a-fA-F]{32}$")] private static partial Regex TokenShape();
    [GeneratedRegex(@"(^|[._\-+])(no[._\-]?reply|do[._\-]?not[._\-]?reply|donotreply)([._\-+@]|$)", RegexOptions.IgnoreCase)] private static partial Regex NoReply();
}

/// <summary>The one lock per person that sends, their outcomes, their settling of an unconfirmed send and "Delete everything about my email" all take, until their transaction ends.</summary>
internal static class SendLock
{
    public static async Task AcquireAsync(CareerStudioDbContext db, Guid userId, CancellationToken ct)
    {
        var result = new Microsoft.Data.SqlClient.SqlParameter("@result", System.Data.SqlDbType.Int) { Direction = System.Data.ParameterDirection.Output };
        await db.Database.ExecuteSqlRawAsync("EXEC @result = sp_getapplock @Resource = @resource, @LockMode = 'Exclusive', @LockOwner = 'Transaction', @LockTimeout = 20000",
            [result, new Microsoft.Data.SqlClient.SqlParameter("@resource", $"replysend:{userId:N}")], ct);
        if (result.Value is int code && code < 0)
            throw new StateConflictException("send_in_progress", "Another reply is being sent. Wait a moment and try again.");
    }
}
