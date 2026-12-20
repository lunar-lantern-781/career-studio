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
    /// <summary>What the employer does, in a few words (Healthcare, Retail…), when known.</summary>
    public string? Industry { get; set; }
    /// <summary>How the board came to be in the registry: <c>seed</c>, <c>owner</c>, or <c>discovery</c>.</summary>
    public string Origin { get; set; } = EmployerOrigins.Owner;
    /// <summary>True when the board itself names the employer as the registry does (not every system says).</summary>
    public bool NameConfirmed { get; set; }
    /// <summary>When the board was last found to exist and list jobs.</summary>
    public DateTime? ValidatedAt { get; set; }
    /// <summary>Readings in a row that failed; back to nought after one that works.</summary>
    public int ConsecutiveFailures { get; set; }
    /// <summary>When the schedule reads the board next. Null: as soon as it can.</summary>
    public DateTime? NextRunAt { get; set; }
}

/// <summary>
/// An employer that might have a board on a system Career Studio reads, and what checking it found. Kept so a
/// name is not checked again and again, and so discovery's progress can be shown.
/// </summary>
public sealed class EmployerCandidate
{
    public Guid Id { get; set; }
    public string Name { get; set; } = "";
    public string? Industry { get; set; }
    /// <summary>Where the name came from: the curated directory, or the owner.</summary>
    public string Origin { get; set; } = "";
    /// <summary>The board names tried, in order, separated by spaces.</summary>
    public string Slugs { get; set; } = "";
    /// <summary>One of <see cref="CandidateStatuses"/>.</summary>
    public string Status { get; set; } = CandidateStatuses.Pending;
    public DateTime CreatedAt { get; set; }
    public DateTime? CheckedAt { get; set; }
    public int Attempts { get; set; }
    public string? FoundAts { get; set; }
    public string? FoundBoard { get; set; }
    public int FoundJobs { get; set; }
    public bool NameConfirmed { get; set; }
    public string? Note { get; set; }
    public Guid? EmployerId { get; set; }
}

public static class CandidateStatuses
{
    public const string Pending = "pending";
    public const string Validated = "validated";
    public const string NotFound = "not_found";
    public const string Error = "error";
}

public static class EmployerOrigins
{
    public const string Seed = "seed";
    public const string Owner = "owner";
    public const string Discovery = "discovery";
}

/// <summary>Where a job stands. Unverified: its board has not been read successfully for a while, so it is not known to be open or closed.</summary>
public static class JobStatuses
{
    public const string Active = "active";
    public const string Unverified = "unverified";
    public const string Closed = "closed";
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
    /// <summary>False once a complete run that worked no longer found it on the board. Unverified jobs are still active.</summary>
    public bool Active { get; set; }
    /// <summary>One of <see cref="JobStatuses"/>.</summary>
    public string Status { get; set; } = JobStatuses.Active;
    /// <summary>
    /// The same job wherever it is listed: the employer, the title and the town, written plainly and hashed.
    /// Two rows with the same key are counted once and shown once.
    /// </summary>
    public string CanonicalKey { get; set; } = "";
    public string? Industry { get; set; }
    /// <summary>Pay as numbers, when the board gives them as numbers; <see cref="Salary"/> keeps the board's own words.</summary>
    public decimal? SalaryMin { get; set; }
    public decimal? SalaryMax { get; set; }
    public string? SalaryCurrency { get; set; }
    /// <summary><c>year</c>, <c>month</c>, <c>week</c>, <c>day</c> or <c>hour</c>.</summary>
    public string? SalaryPeriod { get; set; }
    /// <summary><c>remote</c>, <c>hybrid</c> or <c>onsite</c>, when the board says.</summary>
    public string? WorkplaceType { get; set; }
    /// <summary>When applications close, when the board says (USAJobs does).</summary>
    public DateTime? ExpiresAt { get; set; }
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
    /// <summary>Requests made to the board, retries included.</summary>
    public int Requests { get; set; }
    public int Retries { get; set; }
    /// <summary>False when the board was not read to its end (too many jobs, or a page that failed): then nothing is closed.</summary>
    public bool Complete { get; set; } = true;
}

public static class JobBoards
{
    public const string Greenhouse = "greenhouse";
    public const string Lever = "lever";
    public const string Ashby = "ashby";
    public const string SmartRecruiters = "smartrecruiters";
    public const string UsaJobs = "usajobs";
    public const string HackerNews = "hackernews";
    public static readonly IReadOnlyList<string> All = [Greenhouse, Lever, Ashby, SmartRecruiters, UsaJobs, HackerNews];
    /// <summary>The systems an employer's own board can be found on by its name (USAJobs and Hacker News are each one board for many employers).</summary>
    public static readonly IReadOnlyList<string> Discoverable = [Greenhouse, Lever, Ashby, SmartRecruiters];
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
        e.Property(x => x.Industry).HasMaxLength(80);
        e.Property(x => x.Origin).HasMaxLength(20).IsRequired().HasDefaultValue(EmployerOrigins.Owner);
        e.HasIndex(x => new { x.Ats, x.BoardId }).IsUnique();
        e.HasIndex(x => new { x.Enabled, x.NextRunAt });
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
        e.Property(x => x.Status).HasMaxLength(12).IsRequired().HasDefaultValue(JobStatuses.Active);
        e.Property(x => x.CanonicalKey).HasMaxLength(32).IsRequired().HasDefaultValue("");
        e.Property(x => x.Industry).HasMaxLength(80);
        e.Property(x => x.SalaryMin).HasPrecision(12, 2);
        e.Property(x => x.SalaryMax).HasPrecision(12, 2);
        e.Property(x => x.SalaryCurrency).HasMaxLength(3);
        e.Property(x => x.SalaryPeriod).HasMaxLength(10);
        e.Property(x => x.WorkplaceType).HasMaxLength(10);
        e.HasIndex(x => new { x.EmployerId, x.ProviderJobId }).IsUnique();
        e.HasIndex(x => new { x.Active, x.PostedAt });
        e.HasIndex(x => new { x.Active, x.CanonicalKey });
        e.HasOne<Employer>().WithMany().HasForeignKey(x => x.EmployerId).OnDelete(DeleteBehavior.Cascade);
    }
}

internal sealed class EmployerCandidateConfiguration : IEntityTypeConfiguration<EmployerCandidate>
{
    public void Configure(EntityTypeBuilder<EmployerCandidate> e)
    {
        e.ToTable("EmployerCandidates");
        e.HasKey(x => x.Id);
        e.Property(x => x.Name).HasMaxLength(120).IsRequired();
        e.Property(x => x.Industry).HasMaxLength(80);
        e.Property(x => x.Origin).HasMaxLength(40).IsRequired();
        e.Property(x => x.Slugs).HasMaxLength(400).IsRequired();
        e.Property(x => x.Status).HasMaxLength(20).IsRequired();
        e.Property(x => x.FoundAts).HasMaxLength(20);
        e.Property(x => x.FoundBoard).HasMaxLength(64);
        e.Property(x => x.Note).HasMaxLength(400);
        e.HasIndex(x => x.Name).IsUnique();
        e.HasIndex(x => new { x.Status, x.CheckedAt });
    }
}

internal sealed class IngestionRunConfiguration : IEntityTypeConfiguration<IngestionRun>
{
    public void Configure(EntityTypeBuilder<IngestionRun> e)
    {
        e.ToTable("IngestionRuns");
        e.HasKey(x => x.Id);
        e.Property(x => x.Error).HasMaxLength(400);
        e.Property(x => x.Complete).HasDefaultValue(true);
        e.HasIndex(x => new { x.EmployerId, x.StartedAt });
        e.HasIndex(x => x.StartedAt);
        e.HasOne<Employer>().WithMany().HasForeignKey(x => x.EmployerId).OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed record EmployerDto(Guid Id, string Name, string Ats, string BoardId, string BoardAddress, bool Enabled, DateTime? LastRunAt, DateTime? LastSuccessAt, string? LastError, int ActiveJobs)
{
    public string? Industry { get; init; }
    public string Origin { get; init; } = EmployerOrigins.Owner;
    public bool NameConfirmed { get; init; }
    public DateTime? ValidatedAt { get; init; }
    public int ConsecutiveFailures { get; init; }
    public DateTime? NextRunAt { get; init; }
}

/// <summary>How far discovery has got: one run's progress, and what every check so far found.</summary>
public sealed record DiscoveryDto(bool Running, int Done, int Total, int Candidates, int Pending, int Validated, int NotFound, int Errors, int NameMismatches);

/// <param name="Shown">Whether Find jobs shows these jobs: the switch in the settings (<c>JobInventory:Enabled</c>).</param>
/// <param name="Running">True while boards are being read; <paramref name="Done"/> of <paramref name="Total"/> so far.</param>
/// <param name="AddedToday">Jobs first seen in the past 24 hours.</param>
public sealed record JobInventoryDto(bool Shown, bool Running, int Done, int Total, int ActiveJobs, int AddedToday, int Employers, int EnabledEmployers,
    IReadOnlyList<EmployerDto> Items, IReadOnlyList<string> Systems)
{
    public DiscoveryDto? Discovery { get; init; }
    /// <summary>Whether boards are read on a schedule, and how often.</summary>
    public bool Schedule { get; init; }
    public int SyncHours { get; init; }
}

/// <summary>One hiring system in the Control Center: its boards, their jobs, and how the past day's readings went.</summary>
public sealed record SourceHealthDto(string System, int Employers, int Enabled, int Failing, int ActiveJobs, int UniqueActiveJobs, DateTime? LastSuccessAt,
    int Readings24h, int Failed24h, int Requests24h, int Retries24h, int Incomplete24h);

public sealed record CountDto(string Name, int Count);

public sealed record RecentErrorDto(string Employer, string System, string Error, DateTime At);

/// <summary>
/// What job acquisition costs this month, from what was counted: the boards are free to read; a paid listings
/// service costs what its plan and requests cost, as the owner entered them. Unknown is said, not guessed.
/// </summary>
public sealed record AcquisitionCostDto(string Month, decimal BudgetUsd, int BoardRequests, int PaidRequests, int PaidAllowance,
    decimal? PaidFeeUsd, decimal? PaidPerRequestUsd, decimal? SpentUsd, decimal? PerUniqueRelevantJobUsd, bool PriceKnown);

/// <summary>The Acquisition Control Center (ADR 0050): every number counted from what is kept, at <paramref name="At"/>.</summary>
public sealed record AcquisitionMetricsDto(
    DateTime At, int ActiveJobs, int UnverifiedJobs, int ClosedJobs, int UniqueActiveJobs, double DuplicateRate, string Country, int RelevantActiveJobs, int UniqueRelevantJobs,
    int New24h, int New7d, int Closed24h, int Closed7d, int PostedLast7d, int PostedLast30d, int PostedOver90d, int WithSalary, int WithWorkplace,
    int Employers, int EmployersEnabled, int EmployersFailing, int EmployersNeverRead, int EmployersNameUnconfirmed, DateTime? LastSuccessAt, int DueNow,
    bool Schedule, int SyncHours, IReadOnlyList<SourceHealthDto> Sources, IReadOnlyList<CountDto> Industries, DiscoveryDto Discovery, IReadOnlyList<int> DiscoveryStages,
    AcquisitionCostDto Cost, IReadOnlyList<RecentErrorDto> RecentErrors)
{
    /// <summary>Recruiter and hiring contacts employers published on postings (ADR 0051), and the open jobs that name one.</summary>
    public int RecruiterContacts { get; init; }
    public int JobsWithContacts { get; init; }
    /// <summary>Messages written by the AI agent this month for all accounts, and how many accounts wrote any: the recruiter budget's main cost.</summary>
    public int OutreachAiMessages { get; init; }
    public int OutreachUsers { get; init; }
}

public sealed record AddEmployerRequest(string? Name, string? Ats, string? BoardId);
/// <param name="ConfirmedOnly">With no employer named: only the boards whose system confirmed the employer's name.</param>
public sealed record EnableEmployerRequest(bool? Enabled, bool? ConfirmedOnly = null);
public sealed record RunInventoryRequest(Guid? EmployerId);
