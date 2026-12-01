using CareerStudio.Modules.Identity.DataObjects;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CareerStudio.Modules.Resumes.DataObjects;

public static class ResumeStatus
{
    public const string Draft = "draft";
    public const string Archived = "archived";
}

public sealed class Resume
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public string Name { get; set; } = "";
    public string? TargetRole { get; set; }
    public string Status { get; set; } = ResumeStatus.Draft;
    public Guid? CurrentRevisionId { get; set; }
    public ResumeRevision? CurrentRevision { get; set; }
    public string? IdempotencyKey { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
    public byte[] RowVersion { get; set; } = [];
}

/// <summary>Immutable snapshot of a resume. Rows are inserted, never updated.</summary>
public sealed class ResumeRevision
{
    public Guid Id { get; set; }
    public Guid ResumeId { get; set; }
    public int RevisionNo { get; set; }
    public int SchemaVersion { get; set; }
    public string ContentJson { get; set; } = "";
    public string DesignJson { get; set; } = "";
    public DateTime CreatedAt { get; set; }
    /// <summary>Provenance, e.g. "user:{id}". Future automated sources use their own prefix.</summary>
    public string CreatedBy { get; set; } = "";
}

internal sealed class ResumeConfiguration : IEntityTypeConfiguration<Resume>
{
    public void Configure(EntityTypeBuilder<Resume> e)
    {
        e.Property(x => x.Id).ValueGeneratedNever();
        e.Property(x => x.Name).HasMaxLength(200).IsRequired();
        e.Property(x => x.TargetRole).HasMaxLength(200);
        e.Property(x => x.Status).HasMaxLength(20).IsRequired();
        e.Property(x => x.IdempotencyKey).HasMaxLength(100);
        e.Property(x => x.RowVersion).IsRowVersion();
        e.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        e.HasOne(x => x.CurrentRevision).WithMany().HasForeignKey(x => x.CurrentRevisionId).OnDelete(DeleteBehavior.NoAction);
        e.HasIndex(x => new { x.UserId, x.UpdatedAt });
        e.HasIndex(x => new { x.UserId, x.IdempotencyKey }).IsUnique().HasFilter("[IdempotencyKey] IS NOT NULL");
    }
}

internal sealed class ResumeRevisionConfiguration : IEntityTypeConfiguration<ResumeRevision>
{
    public void Configure(EntityTypeBuilder<ResumeRevision> e)
    {
        e.Property(x => x.Id).ValueGeneratedNever();
        e.Property(x => x.ContentJson).IsRequired();
        e.Property(x => x.DesignJson).IsRequired();
        e.Property(x => x.CreatedBy).HasMaxLength(100).IsRequired();
        e.HasOne<Resume>().WithMany().HasForeignKey(x => x.ResumeId).OnDelete(DeleteBehavior.Cascade);
        e.HasIndex(x => new { x.ResumeId, x.RevisionNo }).IsUnique();
    }
}
