using CareerStudio.Modules.Identity.DataObjects;
using CareerStudio.Modules.Jobs.DataObjects;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CareerStudio.Modules.Network.DataObjects;

/// <summary>What a contact is to a job seeker (ADR 0051).</summary>
public static class ContactKinds
{
    /// <summary>Named on the job itself (its posting, or the email about it): the person to write to about this job.</summary>
    public const string JobContact = "job_contact";
    /// <summary>Recruits for the employer, but is not known to be on this job.</summary>
    public const string CompanyRecruiter = "company_recruiter";
    public const string HiringManager = "hiring_manager";
    /// <summary>A staffing agency's recruiter, recruiting for its clients.</summary>
    public const string Agency = "agency";
    public static readonly IReadOnlyList<string> All = [JobContact, CompanyRecruiter, HiringManager, Agency];
}

/// <summary>Where a contact was found.</summary>
public static class ContactSources
{
    /// <summary>A job posting on an employer's board.</summary>
    public const string Posting = "posting";
    /// <summary>An email the person received about a job.</summary>
    public const string Email = "email";
    /// <summary>Entered by the person.</summary>
    public const string Manual = "manual";
}

/// <summary>
/// A recruiter or hiring contact as an employer published them: on a job posting it lists for anyone to read.
/// Shared by everyone and holding only what was published (a name, a team mailbox, a phone number); nothing a
/// person did with it is kept here. Kept only for jobs in the United States (ADR 0051).
/// </summary>
public sealed class RecruiterContact
{
    public Guid Id { get; set; }
    /// <summary>The same person or mailbox at the same employer: name, email and employer written plainly, hashed.</summary>
    public string Key { get; set; } = "";
    /// <summary>The person's name as published; null for a team mailbox published without one.</summary>
    public string? Name { get; set; }
    public string? Title { get; set; }
    public string Company { get; set; } = "";
    public Guid? EmployerId { get; set; }
    public string Kind { get; set; } = ContactKinds.JobContact;
    public string? Email { get; set; }
    public string? Phone { get; set; }
    public string? ProfileUrl { get; set; }
    public string? Location { get; set; }
    public string? Industry { get; set; }
    /// <summary>What they recruit for, from the department of the jobs they are named on.</summary>
    public string? Specialization { get; set; }
    public string Source { get; set; } = ContactSources.Posting;
    /// <summary>Where it was published: the posting's own page.</summary>
    public string SourceUrl { get; set; } = "";
    public DateTime FirstSeenAt { get; set; }
    /// <summary>The last time it was still published there.</summary>
    public DateTime LastVerifiedAt { get; set; }
}

/// <summary>A contact named on a job: the job's confirmed contact.</summary>
public sealed class JobContact
{
    public Guid InventoryJobId { get; set; }
    public Guid ContactId { get; set; }
    public DateTime FirstSeenAt { get; set; }
    public DateTime LastSeenAt { get; set; }
}

/// <summary>Where the person's conversation with a contact stands. Their own record: nothing is sent anywhere.</summary>
public static class ContactStages
{
    public const string Saved = "saved";
    public static readonly IReadOnlyList<string> All = [Saved, "contacted", "replied", "meeting", "closed"];
}

/// <summary>
/// A contact in the person's own list (their CRM): a copy of a published contact, a recruiter who emailed them,
/// or someone they added. Private to the person; deleted with their account.
/// </summary>
public sealed class SavedContact
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    /// <summary>The published contact this was saved from, if it was; its details are copied, so the person may change them.</summary>
    public Guid? ContactId { get; set; }
    public string Name { get; set; } = "";
    public string? Title { get; set; }
    public string? Company { get; set; }
    public string Kind { get; set; } = ContactKinds.CompanyRecruiter;
    public string? Email { get; set; }
    public string? Phone { get; set; }
    public string? ProfileUrl { get; set; }
    public string? Location { get; set; }
    public string? Specialization { get; set; }
    public string Source { get; set; } = ContactSources.Manual;
    public string? SourceUrl { get; set; }
    public string? Notes { get; set; }
    public string Stage { get; set; } = ContactStages.Saved;
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
    public DateTime? LastContactedAt { get; set; }
}

/// <summary>A saved contact tied to one of the person's jobs. The job is not a foreign key: a deleted job simply drops out.</summary>
public sealed class SavedContactJob
{
    public Guid SavedContactId { get; set; }
    public Guid PositionId { get; set; }
}

public static class OutreachKinds
{
    /// <summary>A LinkedIn connection note: 300 characters at most, no subject.</summary>
    public const string Connection = "connection";
    /// <summary>A first message to a recruiter about a job.</summary>
    public const string Message = "message";
    /// <summary>Asking someone at the employer to refer the person.</summary>
    public const string Referral = "referral";
    /// <summary>An email after applying, or after no answer.</summary>
    public const string FollowUp = "follow_up";
    public static readonly IReadOnlyList<string> All = [Connection, Message, Referral, FollowUp];
}

/// <summary>A message written for the person to send to a contact, and what came of it. Career Studio never sends it.</summary>
public sealed class OutreachMessage
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public Guid SavedContactId { get; set; }
    /// <summary>The job it is about, if any. Not a foreign key.</summary>
    public Guid? PositionId { get; set; }
    public string Kind { get; set; } = OutreachKinds.Message;
    public string? Subject { get; set; }
    public string Body { get; set; } = "";
    /// <summary><c>ai</c> or <c>basic</c>.</summary>
    public string Method { get; set; } = "";
    public string? Model { get; set; }
    public string? WarningsJson { get; set; }
    public DateTime CreatedAt { get; set; }
    /// <summary>When the person said they sent it.</summary>
    public DateTime? SentAt { get; set; }
    public DateTime? ResponseAt { get; set; }
    public string? ResponseNote { get; set; }
    /// <summary>The Gmail draft made of it, if one was.</summary>
    public string? DraftId { get; set; }
}

public sealed class ContactReminder
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public Guid SavedContactId { get; set; }
    public DateTime DueAt { get; set; }
    public string Note { get; set; } = "";
    public DateTime CreatedAt { get; set; }
    public DateTime? DoneAt { get; set; }
}

public static class NetworkLimits
{
    public const int Name = 120;
    public const int Title = 120;
    public const int Company = 120;
    public const int Email = 254;
    public const int Phone = 40;
    public const int Url = 500;
    public const int Location = 120;
    public const int Notes = 2_000;
    public const int ReminderNote = 300;
    public const int ResponseNote = 1_000;
    public const int MaxContacts = 500;
    public const int ConnectionNote = 300;
}

internal sealed class RecruiterContactConfiguration : IEntityTypeConfiguration<RecruiterContact>
{
    public void Configure(EntityTypeBuilder<RecruiterContact> e)
    {
        e.ToTable("RecruiterContacts");
        e.Property(x => x.Key).HasMaxLength(32).IsRequired();
        e.Property(x => x.Name).HasMaxLength(NetworkLimits.Name);
        e.Property(x => x.Title).HasMaxLength(NetworkLimits.Title);
        e.Property(x => x.Company).HasMaxLength(NetworkLimits.Company).IsRequired();
        e.Property(x => x.Kind).HasMaxLength(20).IsRequired();
        e.Property(x => x.Email).HasMaxLength(NetworkLimits.Email);
        e.Property(x => x.Phone).HasMaxLength(NetworkLimits.Phone);
        e.Property(x => x.ProfileUrl).HasMaxLength(NetworkLimits.Url);
        e.Property(x => x.Location).HasMaxLength(NetworkLimits.Location);
        e.Property(x => x.Industry).HasMaxLength(80);
        e.Property(x => x.Specialization).HasMaxLength(NetworkLimits.Title);
        e.Property(x => x.Source).HasMaxLength(20).IsRequired();
        e.Property(x => x.SourceUrl).HasMaxLength(2000).IsRequired();
        e.HasIndex(x => x.Key).IsUnique();
        e.HasIndex(x => x.Company);
        e.HasIndex(x => x.EmployerId);
    }
}

internal sealed class JobContactConfiguration : IEntityTypeConfiguration<JobContact>
{
    public void Configure(EntityTypeBuilder<JobContact> e)
    {
        e.ToTable("JobContacts");
        e.HasKey(x => new { x.InventoryJobId, x.ContactId });
        e.HasIndex(x => x.ContactId);
        e.HasOne<InventoryJob>().WithMany().HasForeignKey(x => x.InventoryJobId).OnDelete(DeleteBehavior.Cascade);
        e.HasOne<RecruiterContact>().WithMany().HasForeignKey(x => x.ContactId).OnDelete(DeleteBehavior.Cascade);
    }
}

internal sealed class SavedContactConfiguration : IEntityTypeConfiguration<SavedContact>
{
    public void Configure(EntityTypeBuilder<SavedContact> e)
    {
        e.ToTable("SavedContacts");
        e.Property(x => x.Name).HasMaxLength(NetworkLimits.Name).IsRequired();
        e.Property(x => x.Title).HasMaxLength(NetworkLimits.Title);
        e.Property(x => x.Company).HasMaxLength(NetworkLimits.Company);
        e.Property(x => x.Kind).HasMaxLength(20).IsRequired();
        e.Property(x => x.Email).HasMaxLength(NetworkLimits.Email);
        e.Property(x => x.Phone).HasMaxLength(NetworkLimits.Phone);
        e.Property(x => x.ProfileUrl).HasMaxLength(NetworkLimits.Url);
        e.Property(x => x.Location).HasMaxLength(NetworkLimits.Location);
        e.Property(x => x.Specialization).HasMaxLength(NetworkLimits.Title);
        e.Property(x => x.Source).HasMaxLength(20).IsRequired();
        e.Property(x => x.SourceUrl).HasMaxLength(2000);
        e.Property(x => x.Notes).HasMaxLength(NetworkLimits.Notes);
        e.Property(x => x.Stage).HasMaxLength(20).IsRequired();
        e.HasIndex(x => new { x.UserId, x.UpdatedAt });
        e.HasIndex(x => new { x.UserId, x.ContactId });
        e.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        e.HasOne<RecruiterContact>().WithMany().HasForeignKey(x => x.ContactId).OnDelete(DeleteBehavior.SetNull);
    }
}

internal sealed class SavedContactJobConfiguration : IEntityTypeConfiguration<SavedContactJob>
{
    public void Configure(EntityTypeBuilder<SavedContactJob> e)
    {
        e.ToTable("SavedContactJobs");
        e.HasKey(x => new { x.SavedContactId, x.PositionId });
        e.HasIndex(x => x.PositionId);
        e.HasOne<SavedContact>().WithMany().HasForeignKey(x => x.SavedContactId).OnDelete(DeleteBehavior.Cascade);
    }
}

internal sealed class OutreachMessageConfiguration : IEntityTypeConfiguration<OutreachMessage>
{
    public void Configure(EntityTypeBuilder<OutreachMessage> e)
    {
        e.ToTable("OutreachMessages");
        e.Property(x => x.Kind).HasMaxLength(20).IsRequired();
        e.Property(x => x.Subject).HasMaxLength(200);
        e.Property(x => x.Body).HasMaxLength(4_000).IsRequired();
        e.Property(x => x.Method).HasMaxLength(10).IsRequired();
        e.Property(x => x.Model).HasMaxLength(100);
        e.Property(x => x.ResponseNote).HasMaxLength(NetworkLimits.ResponseNote);
        e.Property(x => x.DraftId).HasMaxLength(200);
        e.HasIndex(x => new { x.UserId, x.CreatedAt });
        e.HasIndex(x => x.SavedContactId);
        e.HasOne<SavedContact>().WithMany().HasForeignKey(x => x.SavedContactId).OnDelete(DeleteBehavior.Cascade);
    }
}

internal sealed class ContactReminderConfiguration : IEntityTypeConfiguration<ContactReminder>
{
    public void Configure(EntityTypeBuilder<ContactReminder> e)
    {
        e.ToTable("ContactReminders");
        e.Property(x => x.Note).HasMaxLength(NetworkLimits.ReminderNote).IsRequired();
        e.HasIndex(x => new { x.UserId, x.DoneAt, x.DueAt });
        e.HasOne<SavedContact>().WithMany().HasForeignKey(x => x.SavedContactId).OnDelete(DeleteBehavior.Cascade);
    }
}
