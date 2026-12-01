using CareerStudio.Modules.Identity.DataObjects;
using CareerStudio.Modules.Resumes.DataObjects;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CareerStudio.Modules.Exports.DataObjects;

public static class ExportStatus
{
    public const string Queued = "queued";
    public const string Running = "running";
    public const string Ready = "ready";
    public const string Failed = "failed";
    public const string Cancelled = "cancelled";
}

public static class ExportFormats
{
    public const string Docx = "docx";
    public const string Pdf = "pdf";
    public const string Png = "png";
    public static readonly IReadOnlyList<string> Requestable = [Docx, Pdf];
}

public static class OverflowPolicies
{
    public const string Block = "block";
    public const string Accept = "accept";
}

public static class ExportErrorCodes
{
    public const string DocxGenerationFailed = "docx_generation_failed";
    public const string PdfConversionFailed = "pdf_conversion_failed";
    public const string RendererUnavailable = "renderer_unavailable";
    public const string PdfInspectionFailed = "pdf_inspection_failed";
    public const string Unexpected = "unexpected_error";
}

public sealed class ExportJob
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public Guid ResumeId { get; set; }
    public Guid RevisionId { get; set; }
    public ResumeRevision? Revision { get; set; }
    public string Status { get; set; } = ExportStatus.Queued;
    public string Formats { get; set; } = "";
    public string OverflowPolicy { get; set; } = OverflowPolicies.Block;
    public bool OverflowAccepted { get; set; }
    public int Attempts { get; set; }
    public string? ErrorCode { get; set; }
    public int? PageCount { get; set; }
    public int? PageTarget { get; set; }
    public string? WarningsJson { get; set; }
    public DateTime? LockedUntil { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? StartedAt { get; set; }
    public DateTime? CompletedAt { get; set; }
    public List<Artifact> Artifacts { get; set; } = [];

    public bool IsOverflow => PageTarget is { } target && PageCount is { } count && count > target;
}

public sealed class Artifact
{
    public Guid Id { get; set; }
    public Guid ExportJobId { get; set; }
    public ExportJob? ExportJob { get; set; }
    public string Format { get; set; } = "";
    public int? PageNo { get; set; }
    public string StorageKey { get; set; } = "";
    public string FileName { get; set; } = "";
    public string Hash { get; set; } = "";
    public long Bytes { get; set; }
    public int? PageCount { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime ExpiresAt { get; set; }
}

internal sealed class ExportJobConfiguration : IEntityTypeConfiguration<ExportJob>
{
    public void Configure(EntityTypeBuilder<ExportJob> e)
    {
        e.Property(x => x.Id).ValueGeneratedNever();
        e.Property(x => x.Status).HasMaxLength(20).IsRequired();
        e.Property(x => x.Formats).HasMaxLength(50).IsRequired();
        e.Property(x => x.OverflowPolicy).HasMaxLength(10).IsRequired();
        e.Property(x => x.ErrorCode).HasMaxLength(50);
        e.Ignore(x => x.IsOverflow);
        e.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.NoAction);
        e.HasOne<Resume>().WithMany().HasForeignKey(x => x.ResumeId).OnDelete(DeleteBehavior.NoAction);
        e.HasOne(x => x.Revision).WithMany().HasForeignKey(x => x.RevisionId).OnDelete(DeleteBehavior.NoAction);
        e.HasIndex(x => new { x.Status, x.CreatedAt });
        e.HasIndex(x => x.ResumeId);
    }
}

internal sealed class ArtifactConfiguration : IEntityTypeConfiguration<Artifact>
{
    public void Configure(EntityTypeBuilder<Artifact> e)
    {
        e.Property(x => x.Id).ValueGeneratedNever();
        e.Property(x => x.Format).HasMaxLength(10).IsRequired();
        e.Property(x => x.StorageKey).HasMaxLength(300).IsRequired();
        e.Property(x => x.FileName).HasMaxLength(200).IsRequired();
        e.Property(x => x.Hash).HasMaxLength(64).IsFixedLength().IsUnicode(false).IsRequired();
        e.HasOne(x => x.ExportJob).WithMany(j => j.Artifacts).HasForeignKey(x => x.ExportJobId).OnDelete(DeleteBehavior.Cascade);
        e.HasIndex(x => x.ExportJobId);
    }
}
