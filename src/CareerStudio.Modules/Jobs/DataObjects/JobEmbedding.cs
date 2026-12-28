using Microsoft.Data.SqlTypes;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CareerStudio.Modules.Jobs.DataObjects;

/// <summary>
/// The numbers that stand for what a job means (ADR 0056). In a table of its own so that reading jobs never carries them.
/// Shared by everyone and holding nothing about anyone. Deleted with the job, and when the job closes.
/// </summary>
public sealed class JobEmbedding
{
    /// <summary>The job it is for, and the key.</summary>
    public Guid JobId { get; set; }
    public SqlVector<float> Vector { get; set; }
    /// <summary>The numbers for the title alone, which count most when jobs are compared (a title is what says what a job is). Null until made.</summary>
    public SqlVector<float>? TitleVector { get; set; }
    /// <summary>A hash of the title text that was sent for <see cref="TitleVector"/>.</summary>
    public string? TitleHash { get; set; }
    /// <summary>A hash of the text that was sent (title, department, cut description): the same text is never sent twice.</summary>
    public string ContentHash { get; set; } = "";
    /// <summary>The job's own content hash when this was last checked: when it differs, the text is compared again, and only a changed text is sent.</summary>
    public string JobHash { get; set; } = "";
    public string Model { get; set; } = "";
    public DateTime EmbeddedAt { get; set; }
}

/// <summary>
/// The numbers for a listing from a listings service (not an employer's own job), made when someone first asked for jobs like it
/// (ADR 0056). Only the listing's public title and description were sent. Shared and holding nothing about anyone; a listing is never sent twice unchanged.
/// </summary>
public sealed class ListingEmbedding
{
    /// <summary>The listing's id in search results, and the key.</summary>
    public string ListingId { get; set; } = "";
    public SqlVector<float> Vector { get; set; }
    public SqlVector<float>? TitleVector { get; set; }
    public string ContentHash { get; set; } = "";
    public string Model { get; set; } = "";
    public DateTime EmbeddedAt { get; set; }
}

/// <summary>The tokens sent to the embedding service in one month, counted before each request is made.</summary>
public sealed class JobEmbeddingUse
{
    /// <summary>The month, yyyy-MM.</summary>
    public string Period { get; set; } = "";
    public long Tokens { get; set; }
}

internal sealed class JobEmbeddingConfiguration : IEntityTypeConfiguration<JobEmbedding>
{
    /// <summary>The size of the column. A different size of vector needs a new migration.</summary>
    public const int Dimensions = 512;

    public void Configure(EntityTypeBuilder<JobEmbedding> e)
    {
        e.ToTable("JobEmbeddings");
        e.HasKey(x => x.JobId);
        e.Property(x => x.JobId).ValueGeneratedNever();
        e.Property(x => x.Vector).HasColumnType($"vector({Dimensions})").IsRequired();
        e.Property(x => x.TitleVector).HasColumnType($"vector({Dimensions})");
        e.Property(x => x.TitleHash).HasMaxLength(64);
        e.Property(x => x.ContentHash).HasMaxLength(64).IsRequired();
        e.Property(x => x.JobHash).HasMaxLength(64).IsRequired();
        e.Property(x => x.Model).HasMaxLength(60).IsRequired();
        e.HasOne<InventoryJob>().WithOne().HasForeignKey<JobEmbedding>(x => x.JobId).OnDelete(DeleteBehavior.Cascade);
    }
}

internal sealed class ListingEmbeddingConfiguration : IEntityTypeConfiguration<ListingEmbedding>
{
    public void Configure(EntityTypeBuilder<ListingEmbedding> e)
    {
        e.ToTable("ListingEmbeddings");
        e.HasKey(x => x.ListingId);
        e.Property(x => x.ListingId).HasMaxLength(120);
        e.Property(x => x.Vector).HasColumnType($"vector({JobEmbeddingConfiguration.Dimensions})").IsRequired();
        e.Property(x => x.TitleVector).HasColumnType($"vector({JobEmbeddingConfiguration.Dimensions})");
        e.Property(x => x.ContentHash).HasMaxLength(64).IsRequired();
        e.Property(x => x.Model).HasMaxLength(60).IsRequired();
        e.HasIndex(x => x.EmbeddedAt);
    }
}

internal sealed class JobEmbeddingUseConfiguration : IEntityTypeConfiguration<JobEmbeddingUse>
{
    public void Configure(EntityTypeBuilder<JobEmbeddingUse> e)
    {
        e.ToTable("JobEmbeddingUses");
        e.HasKey(x => x.Period);
        e.Property(x => x.Period).HasMaxLength(7);
    }
}
