using CareerStudio.Modules.Identity.DataObjects;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CareerStudio.Modules.Inbox.DataObjects;

/// <summary>
/// How one account receives job requirements by email (ADR 0039): the private address it can forward mail to,
/// a Gmail connection if it made one, and when it wants its morning email. One row per account, made the first
/// time the account opens the page.
/// </summary>
public sealed class MailSettings
{
    public Guid UserId { get; set; }
    /// <summary>The private part of the forwarding address (before the @). Random; knowing it is what lets mail in.</summary>
    public string ForwardKey { get; set; } = "";
    /// <summary>The code and link Gmail sends to confirm a forwarding address, kept so the person can finish that step.</summary>
    public string? ForwardConfirmCode { get; set; }
    public string? ForwardConfirmLink { get; set; }
    public DateTime? ForwardConfirmAt { get; set; }

    /// <summary>The Gmail address that was connected, shown so the person knows which mailbox is read.</summary>
    public string? GmailAddress { get; set; }
    /// <summary>Google's refresh token, encrypted with the application's data-protection keys. Never sent to the browser.</summary>
    public string? GmailToken { get; set; }
    public DateTime? GmailConnectedAt { get; set; }
    public DateTime? GmailCheckedAt { get; set; }
    /// <summary>Why the last check failed, in words for the person ("reconnect"), or null.</summary>
    public string? GmailProblem { get; set; }

    public bool DigestOn { get; set; }
    /// <summary>The hour of the day (0 to 23), in <see cref="TimeZone"/>, from which the morning email is sent.</summary>
    public int DigestHour { get; set; } = 8;
    /// <summary>An IANA time zone name, such as America/Chicago.</summary>
    public string TimeZone { get; set; } = "UTC";
    /// <summary>The person's own date on which the morning run last happened, so it happens once a day.</summary>
    public DateOnly? DigestRanOn { get; set; }

    /// <summary>Counts for one UTC day: emails read by the AI, emails received, and checks the person asked for.</summary>
    public DateOnly? CountDay { get; set; }
    public int ReadsToday { get; set; }
    public int ReceivedToday { get; set; }
    public int ChecksToday { get; set; }
    public DateTime CreatedAt { get; set; }
}

/// <summary>
/// A job requirement found in an email. Only emails recognised as requirements are kept; anything else that
/// arrives is read once and dropped.
/// </summary>
public sealed class JobLead
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    /// <summary><c>forward</c> or <c>gmail</c>.</summary>
    public string Source { get; set; } = "";
    /// <summary>A hash that identifies the email, so the same one is not kept twice.</summary>
    public string MessageKey { get; set; } = "";
    public string FromName { get; set; } = "";
    public string FromAddress { get; set; } = "";
    public string Subject { get; set; } = "";
    public DateTime ReceivedAt { get; set; }
    public string Title { get; set; } = "";
    public string? Company { get; set; }
    public string? Location { get; set; }
    /// <summary>Lines from the email about the terms: duration, rate, type.</summary>
    public string? Terms { get; set; }
    /// <summary>The email's own text, cleaned: what becomes the job description.</summary>
    public string Description { get; set; } = "";
    /// <summary><c>ai</c> or <c>rules</c>: what recognised it.</summary>
    public string Method { get; set; } = "";
    /// <summary><c>new</c>, <c>added</c> (now one of the person's jobs) or <c>dismissed</c>.</summary>
    public string Status { get; set; } = LeadStatus.New;
    public Guid? PositionId { get; set; }
    /// <summary>When it was put in a morning email; null until then.</summary>
    public DateTime? DigestedAt { get; set; }
    public DateTime CreatedAt { get; set; }
}

public static class LeadStatus
{
    public const string New = "new";
    public const string Added = "added";
    public const string Dismissed = "dismissed";
}

internal sealed class MailSettingsConfiguration : IEntityTypeConfiguration<MailSettings>
{
    public void Configure(EntityTypeBuilder<MailSettings> e)
    {
        e.HasKey(x => x.UserId);
        e.Property(x => x.UserId).ValueGeneratedNever();
        e.Property(x => x.ForwardKey).HasMaxLength(32).IsRequired();
        e.HasIndex(x => x.ForwardKey).IsUnique();
        e.Property(x => x.ForwardConfirmCode).HasMaxLength(20);
        e.Property(x => x.ForwardConfirmLink).HasMaxLength(600);
        e.Property(x => x.GmailAddress).HasMaxLength(320);
        e.Property(x => x.GmailProblem).HasMaxLength(300);
        e.Property(x => x.TimeZone).HasMaxLength(64).IsRequired();
        e.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
    }
}

internal sealed class JobLeadConfiguration : IEntityTypeConfiguration<JobLead>
{
    public void Configure(EntityTypeBuilder<JobLead> e)
    {
        e.Property(x => x.Id).ValueGeneratedNever();
        e.Property(x => x.Source).HasMaxLength(10).IsRequired();
        e.Property(x => x.MessageKey).HasMaxLength(64).IsRequired();
        e.Property(x => x.FromName).HasMaxLength(200).IsRequired();
        e.Property(x => x.FromAddress).HasMaxLength(320).IsRequired();
        e.Property(x => x.Subject).HasMaxLength(300).IsRequired();
        e.Property(x => x.Title).HasMaxLength(200).IsRequired();
        e.Property(x => x.Company).HasMaxLength(200);
        e.Property(x => x.Location).HasMaxLength(120);
        e.Property(x => x.Terms).HasMaxLength(400);
        e.Property(x => x.Description).IsRequired();
        e.Property(x => x.Method).HasMaxLength(10).IsRequired();
        e.Property(x => x.Status).HasMaxLength(12).IsRequired();
        e.HasIndex(x => new { x.UserId, x.MessageKey }).IsUnique();
        e.HasIndex(x => new { x.UserId, x.Status, x.ReceivedAt });
        e.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
    }
}

// ---- What the API says ----

/// <param name="ForwardAddress">The private address to forward job emails to; null when this copy cannot receive mail.</param>
/// <param name="CanEmail">True when this copy can send email, so a morning email is possible.</param>
/// <param name="NewCount">Requirements found and not yet added or dismissed.</param>
public sealed record MailStatusDto(string? ForwardAddress, ForwardConfirmDto? ForwardConfirm, GmailStatusDto Gmail, DigestDto Digest, bool CanEmail, int NewCount, bool ReadByAi);

/// <summary>Gmail asks the receiving address to confirm forwarding; this is what it sent.</summary>
public sealed record ForwardConfirmDto(string? Code, string? Link, DateTime At);

/// <param name="Available">True when this copy has been set up with Google, so a mailbox can be connected.</param>
public sealed record GmailStatusDto(bool Available, bool Connected, string? Address, DateTime? CheckedAt, string? Problem);

public sealed record DigestDto(bool On, int Hour, string TimeZone);

public sealed record SetDigestRequest(bool? On, int? Hour, string? TimeZone);

public sealed record JobLeadDto(Guid Id, string Source, string FromName, string FromAddress, string Subject, DateTime ReceivedAt, string Title, string? Company, string? Location,
    string? Terms, string Status, Guid? PositionId, string Method, IReadOnlyList<string> MatchedSkills)
{
    /// <summary>The email's text; only on a single requirement, not in the list.</summary>
    public string? Description { get; init; }
}

/// <param name="Checked">How many emails were looked at.</param>
/// <param name="Found">How many of them were new job requirements.</param>
public sealed record MailCheckDto(int Checked, int Found);

/// <summary>An email as the receiving service hands it over. Everything in it is other people's text.</summary>
public sealed record InboundEmailRequest(string? To, string? From, string? Subject, string? Text, string? Html, string? MessageId, string? Date);
