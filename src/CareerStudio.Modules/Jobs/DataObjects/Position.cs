using CareerStudio.Modules.Identity.DataObjects;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CareerStudio.Modules.Jobs.DataObjects;

/// <summary>A job the person is considering: the description they were given, with its title and (if known) the client.</summary>
public sealed class Position
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public string Title { get; set; } = "";
    public string? ClientName { get; set; }
    public string Description { get; set; } = "";
    /// <summary>Words the person wants the tailored resume to cover (a JSON array of strings), if they gave any.</summary>
    public string? KeywordsJson { get; set; }
    /// <summary>The person's own notes on what to emphasise for this position.</summary>
    public string? Notes { get; set; }
    /// <summary>Checked web research about the client (a <c>ClientBrief</c> as JSON), if it has been run.</summary>
    public string? ClientBriefJson { get; set; }
    public string? ClientBriefModel { get; set; }
    public DateTime? ClientBriefAt { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
    public byte[] RowVersion { get; set; } = [];
}

/// <summary>One analysis of a position against the profile as it was at that moment. Rows are inserted, never updated.</summary>
public sealed class PositionAnalysis
{
    public Guid Id { get; set; }
    public Guid PositionId { get; set; }
    /// <summary><c>ai</c> or <c>basic</c>.</summary>
    public string Method { get; set; } = "";
    /// <summary>Provenance for AI results: the model name. Null for basic analysis.</summary>
    public string? Model { get; set; }
    public int MatchScore { get; set; }
    public string ResultJson { get; set; } = "";
    public DateTime CreatedAt { get; set; }
}

internal sealed class PositionConfiguration : IEntityTypeConfiguration<Position>
{
    public void Configure(EntityTypeBuilder<Position> e)
    {
        e.Property(x => x.Id).ValueGeneratedNever();
        e.Property(x => x.Title).HasMaxLength(200).IsRequired();
        e.Property(x => x.ClientName).HasMaxLength(200);
        e.Property(x => x.Description).IsRequired();
        e.Property(x => x.Notes).HasMaxLength(1000);
        e.Property(x => x.ClientBriefModel).HasMaxLength(100);
        e.Property(x => x.RowVersion).IsRowVersion();
        e.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        e.HasIndex(x => new { x.UserId, x.CreatedAt });
    }
}

internal sealed class PositionAnalysisConfiguration : IEntityTypeConfiguration<PositionAnalysis>
{
    public void Configure(EntityTypeBuilder<PositionAnalysis> e)
    {
        e.Property(x => x.Id).ValueGeneratedNever();
        e.Property(x => x.Method).HasMaxLength(20).IsRequired();
        e.Property(x => x.Model).HasMaxLength(100);
        e.Property(x => x.ResultJson).IsRequired();
        e.HasOne<Position>().WithMany().HasForeignKey(x => x.PositionId).OnDelete(DeleteBehavior.Cascade);
        e.HasIndex(x => new { x.PositionId, x.CreatedAt });
    }
}
