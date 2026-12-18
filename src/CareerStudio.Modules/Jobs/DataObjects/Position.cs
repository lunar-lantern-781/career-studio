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
    /// <summary>The address of the posting to apply at, when the job came from a listing (an http or https address).</summary>
    public string? ApplyUrl { get; set; }
    /// <summary>Where that posting was found, in words (LinkedIn, the employer's site), when it is known.</summary>
    public string? Source { get; set; }
    /// <summary>
    /// A resume uploaded for this position, tailored from instead of the profile's base resume. Null means the
    /// profile's base resume is used. Not a foreign key: if that resume is deleted, the profile's is used again.
    /// </summary>
    public Guid? BaseResumeId { get; set; }
    /// <summary>How many pages the tailored resume should be (1 to 3). Null: as many as the resume it is tailored from.</summary>
    public int? PageTarget { get; set; }
    /// <summary>Positions the person added for this job only (a list of <c>JobExperience</c> as JSON), if any.</summary>
    public string? ExtraExperienceJson { get; set; }
    /// <summary>When that list last changed: wording the agent proposed before then does not cover it and is not used again.</summary>
    public DateTime? ExperienceChangedAt { get; set; }
    /// <summary>Checked web research about the client (a <c>ClientBrief</c> as JSON), if it has been run.</summary>
    public string? ClientBriefJson { get; set; }
    public string? ClientBriefModel { get; set; }
    public DateTime? ClientBriefAt { get; set; }
    /// <summary>The email the recruiter sent about this position, as the person pasted it, if they did.</summary>
    public string? RecruiterEmail { get; set; }
    /// <summary>The latest reply written for it (a <c>StoredReply</c> as JSON), if one has been.</summary>
    public string? ReplyJson { get; set; }
    /// <summary>The latest interview preparation made for it (checked, as JSON), if one has been.</summary>
    public string? PrepJson { get; set; }
    /// <summary>Where the person's application stands (see <see cref="PositionStages"/>). Their own record; nothing is sent anywhere.</summary>
    public string Stage { get; set; } = PositionStages.Saved;
    /// <summary>When they last changed it; null while it is as it was when the job was added.</summary>
    public DateTime? StageChangedAt { get; set; }
    /// <summary>When the person said they applied (the stage track); null while they have not, or when moved back.</summary>
    public DateTime? AppliedAt { get; set; }
    /// <summary>The date of the interview, as the person gave it. Null when none was given.</summary>
    public DateTime? InterviewAt { get; set; }
    public DateTime? OfferAt { get; set; }
    /// <summary>When the person closed the job ("not going ahead"). Moving it to any stage again clears it.</summary>
    public DateTime? ClosedAt { get; set; }
    /// <summary>"You said you sent it": when the person said they sent the stored reply. Their word; nothing is sent from here.</summary>
    public DateTime? ReplySentAt { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
    public byte[] RowVersion { get; set; } = [];
}

/// <summary>How far an application has got, as the person records it. The order is the order they happen in.</summary>
public static class PositionStages
{
    public const string Saved = "saved";
    public const string Applied = "applied";
    public const string Interviewing = "interviewing";
    public const string Offer = "offer";
    public const string Closed = "closed";
    /// <summary>What can be stored. "Tailored" is not one: it is shown for a saved job that has a tailored resume.</summary>
    public static readonly IReadOnlyList<string> All = [Saved, Applied, Interviewing, Offer, Closed];

    /// <summary>The stage as the track shows it: a saved job with a tailored resume is Tailored. Nothing is stored for that.</summary>
    public static string Pipeline(string stage, bool tailored) => stage == Saved && tailored ? "tailored" : stage;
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
    /// <summary>
    /// A hash of everything the analysis was made from (the job, the profile's skills, the resume in use, the
    /// client brief, the model). An analysis asked for again with the same hash is not run again. Null when not recorded.
    /// </summary>
    public string? Fingerprint { get; set; }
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
        e.Property(x => x.ApplyUrl).HasMaxLength(BusinessObjects.PositionLimits.MaxApplyUrl);
        e.Property(x => x.Source).HasMaxLength(BusinessObjects.PositionLimits.MaxSource);
        e.Property(x => x.ClientBriefModel).HasMaxLength(100);
        e.Property(x => x.Stage).HasMaxLength(20).IsRequired().HasDefaultValue(PositionStages.Saved);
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
        e.Property(x => x.Fingerprint).HasMaxLength(64);
        e.HasOne<Position>().WithMany().HasForeignKey(x => x.PositionId).OnDelete(DeleteBehavior.Cascade);
        e.HasIndex(x => new { x.PositionId, x.CreatedAt });
    }
}
