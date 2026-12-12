using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CareerStudio.Modules.Jobs.DataObjects;

/// <summary>
/// An employer whose own job board Career Studio reads (ADR 0048): the registry. Nothing is read from a board
/// until it is switched on, which is the owner's say that the board is the employer's real one and may be read.
/// </summary>
public sealed class Employer
{
    public Guid Id { get; set; }
    public string Name { get; set; } = "";
    /// <summary>Which hiring system the board is on: one of <see cref="JobBoards.All"/>.</summary>
    public string Ats { get; set; } = "";
    /// <summary>The board's name on that system, as it appears in the board's address.</summary>
    public string BoardId { get; set; } = "";
    public bool Enabled { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? LastRunAt { get; set; }
    public DateTime? LastSuccessAt { get; set; }
    /// <summary>What went wrong the last time, in a sentence; nothing after a run that worked.</summary>
    public string? LastError { get; set; }
    /// <summary>Open jobs after the last run that worked.</summary>
    public int ActiveJobs { get; set; }
}

/// <summary>
/// A job as an employer's own board lists it. Shared by everyone and holding nothing about anyone: who looked
/// at it, saved it or applied is kept with that person's own jobs, never here.
/// </summary>
public sealed class InventoryJob
{
    public Guid Id { get; set; }
    public Guid EmployerId { get; set; }
    /// <summary>The job's id on the board. With the employer, what makes it this job and no other.</summary>
    public string ProviderJobId { get; set; } = "";
    public string? Requisition { get; set; }
    public string Title { get; set; } = "";
    public string Company { get; set; } = "";
    public string? Location { get; set; }
    /// <summary>A two-letter country when the board says one; otherwise unknown.</summary>
    public string? Country { get; set; }
    public bool Remote { get; set; }
    public string? Department { get; set; }
    public string? EmploymentType { get; set; }
    public string? Salary { get; set; }
    /// <summary>Plain text: the board's markup is removed when it is read.</summary>
    public string Description { get; set; } = "";
    /// <summary>The employer's own application page.</summary>
    public string ApplyUrl { get; set; } = "";
    public string? SourceUrl { get; set; }
    /// <summary>When the employer says it was posted, which is not when it was first seen here.</summary>
    public DateTime? PostedAt { get; set; }
    public DateTime FirstSeenAt { get; set; }
    /// <summary>The last time the board listed it.</summary>
    public DateTime LastSeenAt { get; set; }
    /// <summary>False once a run that worked no longer found it on the board.</summary>
    public bool Active { get; set; }
    public DateTime? ClosedAt { get; set; }
    /// <summary>A hash of what is shown, so an unchanged job is not written again.</summary>
    public string ContentHash { get; set; } = "";
}

/// <summary>One reading of one board: what it brought, and what went wrong if anything.</summary>
public sealed class IngestionRun
{
    public Guid Id { get; set; }
    public Guid EmployerId { get; set; }
    public DateTime StartedAt { get; set; }
    public int Milliseconds { get; set; }
    public int Fetched { get; set; }
    public int Added { get; set; }
    public int Updated { get; set; }
    public int Closed { get; set; }
    public string? Error { get; set; }
}

public static class JobBoards
{
    public const string Greenhouse = "greenhouse";
    public const string Lever = "lever";
    public const string Ashby = "ashby";
    public static readonly IReadOnlyList<string> All = [Greenhouse, Lever, Ashby];
}

internal sealed class EmployerConfiguration : IEntityTypeConfiguration<Employer>
{
    public void Configure(EntityTypeBuilder<Employer> e)
    {
        e.ToTable("Employers");
        e.HasKey(x => x.Id);
        e.Property(x => x.Name).HasMaxLength(120).IsRequired();
        e.Property(x => x.Ats).HasMaxLength(20).IsRequired();
        e.Property(x => x.BoardId).HasMaxLength(64).IsRequired();
        e.Property(x => x.LastError).HasMaxLength(400);
        e.HasIndex(x => new { x.Ats, x.BoardId }).IsUnique();
    }
}

internal sealed class InventoryJobConfiguration : IEntityTypeConfiguration<InventoryJob>
{
    public void Configure(EntityTypeBuilder<InventoryJob> e)
    {
        e.ToTable("InventoryJobs");
        e.HasKey(x => x.Id);
        e.Property(x => x.ProviderJobId).HasMaxLength(80).IsRequired();
        e.Property(x => x.Requisition).HasMaxLength(80);
        e.Property(x => x.Title).HasMaxLength(200).IsRequired();
        e.Property(x => x.Company).HasMaxLength(120).IsRequired();
        e.Property(x => x.Location).HasMaxLength(200);
        e.Property(x => x.Country).HasMaxLength(2);
        e.Property(x => x.Department).HasMaxLength(120);
        e.Property(x => x.EmploymentType).HasMaxLength(60);
        e.Property(x => x.Salary).HasMaxLength(120);
        e.Property(x => x.Description).IsRequired();
        e.Property(x => x.ApplyUrl).HasMaxLength(2000).IsRequired();
        e.Property(x => x.SourceUrl).HasMaxLength(2000);
        e.Property(x => x.ContentHash).HasMaxLength(64).IsRequired();
        e.HasIndex(x => new { x.EmployerId, x.ProviderJobId }).IsUnique();
        e.HasIndex(x => new { x.Active, x.PostedAt });
        e.HasOne<Employer>().WithMany().HasForeignKey(x => x.EmployerId).OnDelete(DeleteBehavior.Cascade);
    }
}

internal sealed class IngestionRunConfiguration : IEntityTypeConfiguration<IngestionRun>
{
    public void Configure(EntityTypeBuilder<IngestionRun> e)
    {
        e.ToTable("IngestionRuns");
        e.HasKey(x => x.Id);
        e.Property(x => x.Error).HasMaxLength(400);
        e.HasIndex(x => new { x.EmployerId, x.StartedAt });
        e.HasOne<Employer>().WithMany().HasForeignKey(x => x.EmployerId).OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed record EmployerDto(Guid Id, string Name, string Ats, string BoardId, string BoardAddress, bool Enabled, DateTime? LastRunAt, DateTime? LastSuccessAt, string? LastError, int ActiveJobs);

/// <param name="Shown">Whether Find jobs shows these jobs: the switch in the settings (<c>JobInventory:Enabled</c>).</param>
/// <param name="Running">True while boards are being read; <paramref name="Done"/> of <paramref name="Total"/> so far.</param>
/// <param name="AddedToday">Jobs first seen in the past 24 hours.</param>
public sealed record JobInventoryDto(bool Shown, bool Running, int Done, int Total, int ActiveJobs, int AddedToday, int Employers, int EnabledEmployers,
    IReadOnlyList<EmployerDto> Items, IReadOnlyList<string> Systems);

public sealed record AddEmployerRequest(string? Name, string? Ats, string? BoardId);
public sealed record EnableEmployerRequest(bool? Enabled);
public sealed record RunInventoryRequest(Guid? EmployerId);
