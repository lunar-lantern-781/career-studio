using CareerStudio.Modules.Identity.DataObjects;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CareerStudio.Modules.Inbox.DataObjects;

/// <summary>
/// One attempt to send a job-email reply from the person's Gmail, and its audit: who, which job email, to whom, the subject, the
/// attachment, Gmail's message id, the outcome, when, and the client key. The body is never kept here. Written as "sending" before
/// Gmail is called, then closed as sent, failed or unknown.
/// </summary>
public sealed class ReplySend
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    /// <summary>The job email (<see cref="JobLead"/>) being answered. No foreign key: the audit outlives the email.</summary>
    public Guid LeadId { get; set; }
    public Guid PositionId { get; set; }
    /// <summary>Chosen by the page for one press of Send; the same key again is the same send.</summary>
    public string ClientKey { get; set; } = "";
    /// <summary>When the stored reply was written: a new reply is a new version, which may be sent once more.</summary>
    public DateTime ReplyVersion { get; set; }
    public string ToAddress { get; set; } = "";
    public string Subject { get; set; } = "";
    /// <summary>The tailored resume that was attached.</summary>
    public Guid? AttachmentId { get; set; }
    public string AttachmentName { get; set; } = "";
    public string? GmailMessageId { get; set; }
    /// <summary><c>sending</c>, <c>sent</c>, <c>failed</c> or <c>unknown</c> (Gmail may have sent it).</summary>
    public string Status { get; set; } = SendStatus.Sending;
    public string? ErrorCode { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? CompletedAt { get; set; }
    /// <summary>SHA-256 (hex) of the subject, the text and the attachment id of this press: the same key with other content is refused. The text itself is never kept.</summary>
    public string ContentHash { get; set; } = "";
    /// <summary>True when the outcome is the person's own statement ("it was sent" / "it was not sent") about an unconfirmed send.</summary>
    public bool ConfirmedByPerson { get; set; }
    public DateTime? ResolvedAt { get; set; }
    /// <summary>
    /// Set when "Delete everything kept about my email" blanked the personal fields. Only user, time and outcome remain, for as long as
    /// the 5/hour and 20/day windows need (<see cref="ReplySendAudit.AnonymisedKeepHours"/> hours), so deleting cannot reset the limits or clear an unconfirmed send.
    /// </summary>
    public bool Anonymised { get; set; }
}

/// <summary>
/// The audit of sending: one row per attempt and per change of its outcome (sending, then sent, failed or unknown). Insert-only:
/// no code updates a row, and normal operation never deletes one. The only deletions are the exceptions the person asks for (deleting the
/// account, "Delete everything kept about my email") and the daily cleanup of rows older than <see cref="RetentionMonths"/> months
/// (<c>ReplySendRetention</c>). The body is never kept.
/// </summary>
public sealed class ReplySendAudit
{
    public const int RetentionMonths = 12;
    /// <summary>How long an anonymised send record is kept: the longest limit window (20 a day).</summary>
    public const int AnonymisedKeepHours = 24;
    public Guid Id { get; set; }
    /// <summary>The <see cref="ReplySend"/> this row is about.</summary>
    public Guid SendId { get; set; }
    public Guid UserId { get; set; }
    public Guid LeadId { get; set; }
    public Guid PositionId { get; set; }
    public string ClientKey { get; set; } = "";
    public string ToAddress { get; set; } = "";
    public string Subject { get; set; } = "";
    public Guid? AttachmentId { get; set; }
    public string? GmailMessageId { get; set; }
    /// <summary><c>sending</c>, <c>sent</c>, <c>failed</c> or <c>unknown</c>.</summary>
    public string Outcome { get; set; } = "";
    public string? ErrorCode { get; set; }
    public DateTime At { get; set; }

    public static ReplySendAudit Of(ReplySend s, DateTime at, string? outcome = null, string? errorCode = null) => new()
    {
        Id = Guid.CreateVersion7(), SendId = s.Id, UserId = s.UserId, LeadId = s.LeadId, PositionId = s.PositionId, ClientKey = s.ClientKey, ToAddress = s.ToAddress,
        Subject = s.Subject, AttachmentId = s.AttachmentId, GmailMessageId = s.GmailMessageId, Outcome = outcome ?? s.Status, ErrorCode = errorCode ?? s.ErrorCode, At = at,
    };
}

internal sealed class ReplySendAuditConfiguration : IEntityTypeConfiguration<ReplySendAudit>
{
    public void Configure(EntityTypeBuilder<ReplySendAudit> e)
    {
        e.ToTable("ReplySendAudit");
        e.Property(x => x.Id).ValueGeneratedNever();
        e.Property(x => x.ClientKey).HasMaxLength(64).IsRequired();
        e.Property(x => x.ToAddress).HasMaxLength(320).IsRequired();
        e.Property(x => x.Subject).HasMaxLength(300).IsRequired();
        e.Property(x => x.GmailMessageId).HasMaxLength(64);
        e.Property(x => x.Outcome).HasMaxLength(10).IsRequired();
        e.Property(x => x.ErrorCode).HasMaxLength(40);
        // No foreign keys: the audit outlives the email and the job. It is removed with the account by code (AccountManager), and by the cleanup.
        e.HasIndex(x => new { x.UserId, x.At });
        e.HasIndex(x => x.At);
        e.HasIndex(x => x.SendId);
    }
}

public static class SendStatus
{
    public const string Sending = "sending";
    public const string Sent = "sent";
    public const string Failed = "failed";
    public const string Unknown = "unknown";
}

internal sealed class ReplySendConfiguration : IEntityTypeConfiguration<ReplySend>
{
    public void Configure(EntityTypeBuilder<ReplySend> e)
    {
        e.ToTable("ReplySends");
        e.Property(x => x.Id).ValueGeneratedNever();
        e.Property(x => x.ClientKey).HasMaxLength(64).IsRequired();
        e.Property(x => x.ToAddress).HasMaxLength(320).IsRequired();
        e.Property(x => x.Subject).HasMaxLength(300).IsRequired();
        e.Property(x => x.AttachmentName).HasMaxLength(200).IsRequired();
        e.Property(x => x.GmailMessageId).HasMaxLength(64);
        e.Property(x => x.Status).HasMaxLength(10).IsRequired();
        e.Property(x => x.ErrorCode).HasMaxLength(40);
        e.Property(x => x.ContentHash).HasMaxLength(64).IsRequired().HasDefaultValue("");
        // The same press of Send is one send.
        e.HasIndex(x => new { x.UserId, x.LeadId, x.ClientKey }).IsUnique();
        // One live or successful send per reply version, whatever key a second tab uses. A failed one does not block a new try.
        e.HasIndex(x => new { x.LeadId, x.ReplyVersion }).IsUnique().HasFilter("[Status] <> 'failed' AND [Anonymised] = 0");
        // The limits count a person's recent sends.
        e.HasIndex(x => new { x.UserId, x.CreatedAt });
        // The cleanup looks for old rows across people.
        e.HasIndex(x => x.CreatedAt);
        e.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
    }
}

// ---- What the API says ----

/// <param name="To">Where it goes: the job email's Reply-To (when it is one plain address), else From. Read-only for the person.</param>
/// <param name="Warnings">Things to look at (a no-reply address, the person's own address, a Reply-To that differs from From). Sending is still allowed.</param>
public sealed record ReplySendPreviewDto(string? To, string Subject, string Body, string? AttachmentName, IReadOnlyList<string> Warnings)
{
    /// <summary>Who wrote the job email (the address only).</summary>
    public string? From { get; init; }
    /// <summary><c>address</c> when Reply-To is another address than From, <c>domain</c> when it is another domain (the stronger case), else null.</summary>
    public string? ReplyToCheck { get; init; }
    /// <summary>False when something stops Send; <see cref="Blocker"/> says what (a code) and <see cref="BlockerMessage"/> in words.</summary>
    public bool CanSend { get; init; }
    public string? Blocker { get; init; }
    public string? BlockerMessage { get; init; }
    /// <summary>Opaque. Binds a send to this reply version, this address and this attachment; send it back unchanged.</summary>
    public string? PreviewToken { get; init; }
    /// <summary>A send of this job email that was not confirmed: nothing can be sent until the person says whether it went.</summary>
    public UnresolvedSendDto? Unresolved { get; init; }
    /// <summary>Set when the person deleted their email data while a send was unconfirmed: sending is held until <c>Until</c>, and there is nothing to settle.</summary>
    public SendHoldDto? Hold { get; init; }
    /// <summary>Set when THIS version of the reply was sent from the app.</summary>
    public ReplySentDto? ReplySent { get; init; }
    /// <summary>Sends of earlier versions of the reply, newest first.</summary>
    public IReadOnlyList<ReplySentDto> EarlierSends { get; init; } = [];
    /// <summary>A Gmail draft left before may still be there: the app never deletes it.</summary>
    public bool DraftMayRemain { get; init; }
}

public sealed record UnresolvedSendDto(Guid SendId, string State, DateTime At, string To);

public sealed record SendHoldDto(string State, DateTime Until);

/// <param name="Status"><c>sent</c>, or <c>sending</c> when the first call is still running (ask again with the same key).</param>
public sealed record ReplySendDto(string Status, string To, string Subject, string AttachmentName, DateTime? SentAt, string ClientKey)
{
    public bool DraftMayRemain { get; init; }
}

/// <summary>What a job shows once its reply was sent from the app. <see cref="ConfirmedByPerson"/>: the person said so after an unconfirmed send.</summary>
public sealed record ReplySentDto(DateTime SentAt, string To, string AttachmentName)
{
    public bool ConfirmedByPerson { get; init; }
}

public sealed record ResolveSendRequest(Guid? SendId, string? Outcome);
