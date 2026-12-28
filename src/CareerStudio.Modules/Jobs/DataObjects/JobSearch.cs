using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CareerStudio.Modules.Jobs.DataObjects;

/// <summary>
/// The listings one search returned, kept for a few hours so that the same search by anyone is answered without
/// asking the paid service again. Listings are public; nothing about who searched is kept here.
/// </summary>
public sealed class JobSearchResult
{
    public string QueryKey { get; set; } = "";
    public string ResultsJson { get; set; } = "";
    public DateTime FetchedAt { get; set; }
}

/// <summary>Which kept search results hold a listing, so a listing is found by its id without reading every kept result. Goes with the result.</summary>
public sealed class JobSearchListing
{
    public string QueryKey { get; set; } = "";
    public string ListingId { get; set; } = "";
}

/// <summary>How many new searches were made: by one account on one day, and by everyone in one month.</summary>
public sealed class JobSearchUse
{
    /// <summary>An account's id, or "all".</summary>
    public string Scope { get; set; } = "";
    /// <summary>A day (yyyy-MM-dd) for an account, a month (yyyy-MM) for all.</summary>
    public string Period { get; set; } = "";
    public int Count { get; set; }
}

/// <summary>
/// A listing as it was when a person opened it, kept for them so its page still opens after the service no longer lists it.
/// One per person and listing. Kept for the person alone (never shared), cut to a size, and deleted with the account.
/// </summary>
public sealed class JobListingSnapshot
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    /// <summary>The listing's id in search results.</summary>
    public string ListingId { get; set; } = "";
    /// <summary>The listing as a <c>JobListing</c> in JSON.</summary>
    public string ListingJson { get; set; } = "";
    public DateTime CapturedAt { get; set; }
    public DateTime LastOpenedAt { get; set; }
    /// <summary>Set when the person said "not for me" to a listing they had not kept.</summary>
    public DateTime? DismissedAt { get; set; }
    /// <summary>The job it became once the person acted on it. Not a foreign key: if that job is deleted this stops resolving.</summary>
    public Guid? PositionId { get; set; }
}

internal sealed class JobListingSnapshotConfiguration : IEntityTypeConfiguration<JobListingSnapshot>
{
    public void Configure(EntityTypeBuilder<JobListingSnapshot> e)
    {
        e.Property(x => x.Id).ValueGeneratedNever();
        e.Property(x => x.ListingId).HasMaxLength(120).IsRequired();
        e.Property(x => x.ListingJson).IsRequired();
        e.HasOne<CareerStudio.Modules.Identity.DataObjects.User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        e.HasIndex(x => new { x.UserId, x.ListingId }).IsUnique();
    }
}

internal sealed class JobSearchResultConfiguration : IEntityTypeConfiguration<JobSearchResult>
{
    public void Configure(EntityTypeBuilder<JobSearchResult> e)
    {
        e.HasKey(x => x.QueryKey);
        e.Property(x => x.QueryKey).HasMaxLength(64);
        e.Property(x => x.ResultsJson).IsRequired();
        e.HasIndex(x => x.FetchedAt);
    }
}

internal sealed class JobSearchListingConfiguration : IEntityTypeConfiguration<JobSearchListing>
{
    public void Configure(EntityTypeBuilder<JobSearchListing> e)
    {
        e.HasKey(x => new { x.QueryKey, x.ListingId });
        e.Property(x => x.QueryKey).HasMaxLength(64);
        e.Property(x => x.ListingId).HasMaxLength(120);
        e.HasOne<JobSearchResult>().WithMany().HasForeignKey(x => x.QueryKey).OnDelete(DeleteBehavior.Cascade);
        e.HasIndex(x => x.ListingId);
    }
}

internal sealed class JobSearchUseConfiguration : IEntityTypeConfiguration<JobSearchUse>
{
    public void Configure(EntityTypeBuilder<JobSearchUse> e)
    {
        e.HasKey(x => new { x.Scope, x.Period });
        e.Property(x => x.Scope).HasMaxLength(40);
        e.Property(x => x.Period).HasMaxLength(10);
    }
}

/// <param name="MatchedSkills">The skills in the person's profile that the listing names, the top strengths first.</param>
/// <param name="MatchedTopStrengths">How many of those are marked as top strengths in the profile.</param>
/// <param name="Sources">Every site the listing was found on, the main one first.</param>
/// <param name="Categories">The groups it belongs to (see JobCategories): job boards it is on, and the kind of employer.</param>
public sealed record JobListingDto(
    string Id, string Title, string? Company, string? Location, bool Remote, DateTime? PostedAt, string? Source,
    string? ApplyUrl, string Description, string? EmploymentType, string? Salary, IReadOnlyList<string> MatchedSkills, int MatchedTopStrengths,
    IReadOnlyList<string> Sources, IReadOnlyList<string> Categories, bool FromEmployer = false)
{
    /// <summary>How many recruiters or hiring contacts the employer named on this job.</summary>
    public int Contacts { get; init; }
    /// <summary>True when the job was found by what it means and not by the words of its title (ADR 0056). Only said, never scored.</summary>
    public bool FoundByMeaning { get; init; }
}

/// <param name="Configured">False when this copy has no listings service: there is nothing to search.</param>
/// <param name="FromKept">True when the listings were kept from an earlier, identical search.</param>
/// <param name="SearchesLeftToday">New searches this account may still make today.</param>
/// <param name="HasMore">True when the service has results after these: the next page can be asked for.</param>
/// <param name="SkillsCompared">How many profile skills the listings were compared with. They come ordered by how many each names; the page re-orders them by date by default.</param>
/// <param name="EmployerJobsOpen">How many open jobs from employers' own boards fit this search whenever they were posted (ADR 0048): more than are shown when the search is for a short period.</param>
/// <summary>Why the listings service did not answer, when that would otherwise be lost: the same code and text as its refusal would have had.</summary>
public sealed record SearchNote(string Code, string Text);

public sealed record JobSearchDto(bool Configured, IReadOnlyList<JobListingDto> Items, bool FromKept, DateTime? FetchedAt, int SearchesLeftToday, int Page, bool HasMore, int SkillsCompared, int EmployerJobsOpen = 0, SearchNote? Note = null)
{
    /// <summary>The kind of job searched for: all, fulltime, contract, parttime or internship.</summary>
    public string? Type { get; init; }
    /// <summary>How many listings on this page fall under each kind (all counts every one). A listing with no stated kind is under all only.</summary>
    public IReadOnlyDictionary<string, int>? TypeCounts { get; init; }
}

/// <summary>
/// A listing as a visitor is shown it in the list: enough to see that the jobs are real, without the description
/// or the link to the posting. Those come when the listing is opened, and a free try opens only a few.
/// </summary>
/// <param name="Opened">True when this visitor has opened it already: opening it again does not count.</param>
public sealed record JobPreviewDto(string Id, string Title, string? Company, string? Location, bool Remote, DateTime? PostedAt, string? Source, string? EmploymentType, string? Salary, bool Opened);

/// <summary>A few listings for someone who has no account yet.</summary>
/// <param name="Total">How many listings the search found; an account sees them all, matched to its skills.</param>
/// <param name="OpensLeft">How many more of the listings this visitor may open in full.</param>
public sealed record JobSearchPreviewDto(bool Configured, IReadOnlyList<JobPreviewDto> Items, int Total, bool FromKept, int OpensLeft);

/// <summary>One listing opened by a visitor: the whole of it, as an account sees it, without anything matched to a profile.</summary>
public sealed record JobPreviewDetailDto(
    string Id, string Title, string? Company, string? Location, bool Remote, DateTime? PostedAt, string? Source,
    string? ApplyUrl, string Description, string? EmploymentType, string? Salary, int OpensLeft);

/// <summary>
/// The newest listings for the person's own opening search, from what is already kept: asking for this never
/// costs a search. Empty when nothing is kept; the page then offers to search.
/// </summary>
/// <param name="CanSearch">True when the profile has a role or skills to search by.</param>
public sealed record JobLatestDto(bool Configured, bool CanSearch, IReadOnlyList<JobListingDto> Items, DateTime? FetchedAt, int SearchesLeftToday, int Total);

/// <param name="Keywords">The job title to search for: the role in the profile.</param>
/// <param name="SkillWords">The profile's leading skills, the top strengths first, with commas between them.</param>
/// <param name="Skills">How many skills the profile has: listings are ordered by them.</param>
public sealed record JobSearchDefaultsDto(bool Configured, string? Keywords, string? SkillWords, string? Location, int SearchesLeftToday, int Skills, int Limit = 0)
{
    /// <summary>The kind of job the person looks for (their profile): all, fulltime, contract, parttime or internship.</summary>
    public string? JobType { get; init; }
}

/// <summary>
/// A listing opened from search, as it stands now or as it was when first opened (once the service no longer lists it).
/// </summary>
/// <param name="CapturedAt">When the stored copy was first made.</param>
/// <param name="MayBeClosed">True when the listing is no longer found: what is shown is the stored copy, and the posting may be closed.</param>
/// <param name="PositionId">The job it became, once the person acted on it; the page is then that job's page.</param>
/// <param name="DismissedAt">When the person said "not for me" to it; null otherwise.</param>
public sealed record ListingViewDto(JobListingDto Listing, DateTime CapturedAt, bool MayBeClosed, Guid? PositionId, DateTime? DismissedAt);
