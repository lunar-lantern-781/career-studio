using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CareerStudio.Modules.Jobs.DataObjects;

public static class TailoringStatus
{
    /// <summary>Waiting for the person to accept or reject the changes.</summary>
    public const string Proposed = "proposed";
    /// <summary>A tailored resume was created from the accepted changes.</summary>
    public const string Applied = "applied";
    /// <summary>Replaced by a newer proposal without being applied.</summary>
    public const string Discarded = "discarded";
}

/// <summary>
/// One set of proposed changes to the base resume for a position, and what became of it. The changes (with the
/// person's decision on each, once made) are kept: they are the record the agent later learns preferences from.
/// </summary>
public sealed class PositionTailoring
{
    public Guid Id { get; set; }
    public Guid PositionId { get; set; }
    /// <summary>The resume the proposal was made against, and the exact revision of it.</summary>
    public Guid BaseResumeId { get; set; }
    public Guid BaseRevisionId { get; set; }
    public string Status { get; set; } = TailoringStatus.Proposed;
    public string Method { get; set; } = "";
    public string? Model { get; set; }
    public string ChangesJson { get; set; } = "[]";
    /// <summary>Proposals the application refused (for example, wording that added a figure or skill not in the resume).</summary>
    public int DroppedCount { get; set; }
    /// <summary>Keyword coverage of the resume before and after the changes (a <c>KeywordMatch</c> as JSON).</summary>
    public string? KeywordMatchJson { get; set; }
    /// <summary>Whether the tailored resume kept the formatting of the uploaded Word file. Null: there was no file to keep.</summary>
    public bool? OriginalFormat { get; set; }
    public Guid? ResultResumeId { get; set; }
    /// <summary>The number of pages the changes were proposed for; the tailored resume's standard layout is fitted to it.</summary>
    public int? PageTarget { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? DecidedAt { get; set; }
}

internal sealed class PositionTailoringConfiguration : IEntityTypeConfiguration<PositionTailoring>
{
    public void Configure(EntityTypeBuilder<PositionTailoring> e)
    {
        e.Property(x => x.Id).ValueGeneratedNever();
        e.Property(x => x.Status).HasMaxLength(20).IsRequired();
        e.Property(x => x.Method).HasMaxLength(20).IsRequired();
        e.Property(x => x.Model).HasMaxLength(100);
        e.Property(x => x.ChangesJson).IsRequired();
        e.HasOne<Position>().WithMany().HasForeignKey(x => x.PositionId).OnDelete(DeleteBehavior.Cascade);
        e.HasIndex(x => new { x.PositionId, x.CreatedAt });
    }
}

/// <param name="Decision">Null while proposed; <c>accepted</c> or <c>rejected</c> once applied.</param>
public sealed record TailoringChangeDto(string Id, string Type, string Where, string Before, string After, string Reason, string? Decision)
{
    /// <summary>For a removal: it is only needed to make room for the suggested new points (which start unticked).</summary>
    public bool ForNewPoints { get; init; }

    /// <summary>For a new point: skills it names that its position does not state, so the person must confirm it.</summary>
    public IReadOnlyList<string>? Unstated { get; init; }

    /// <summary>When the person changed the wording before applying: what the AI proposed (<c>After</c> is then the person's text). Null otherwise.</summary>
    public string? Suggested { get; init; }

    /// <summary>True when <c>After</c> is the person's own wording rather than the suggestion.</summary>
    public bool Edited { get; init; }
}

public sealed record TailoredResumeDto(Guid Id, string Name);

/// <param name="DroppedCount">Proposals refused by the application's truthfulness checks.</param>
/// <param name="TailoredResume">The resume created from the accepted changes; null until applied, or if it has since been deleted.</param>
public sealed record TailoringDto(
    Guid Id, string Status, string Method, string? Model, DateTime CreatedAt,
    IReadOnlyList<TailoringChangeDto> Changes, int DroppedCount,
    TailoredResumeDto? TailoredResume, IReadOnlyList<string> Warnings)
{
    /// <summary>How many of the job's keywords the resume covers before and after the changes; null on older proposals.</summary>
    public KeywordMatchDto? KeywordMatch { get; init; }
    /// <summary>
    /// Once applied: true when the Word download keeps the formatting of the uploaded file, false when it could not
    /// (a change could not be placed in the file) and the standard layout is used, null when no file was uploaded.
    /// </summary>
    public bool? OriginalFormat { get; init; }
}

/// <param name="Before">Percentage of terms the base resume covers.</param>
/// <param name="After">Percentage covered with the changes: all of them while proposed, the accepted ones once applied.</param>
public sealed record KeywordMatchDto(int Before, int After, IReadOnlyList<KeywordTermDto> Terms);

/// <param name="Status"><c>covered</c> (already in the resume), <c>added</c> (covered by the changes) or <c>missing</c>.</param>
/// <param name="InProfile">For a missing term: whether the profile lists it. False means nothing can truthfully be added.</param>
public sealed record KeywordTermDto(string Term, string Status, bool InProfile);

/// <param name="Edits">Optional. The person's own wording for suggested points, by change id; each id must also be in <c>Accepted</c>.</param>
public sealed record ApplyTailoringRequest(List<string>? Accepted, Dictionary<string, string>? Edits = null);

/// <summary>The full set of changes to be in use on a tailored resume that has been made. Unticking takes one out; ticking puts one back.</summary>
/// <param name="Accepted">The full set to be in use.</param>
/// <param name="Readd">Ids the person ticked again after being told they were marked not used because they took them out. Without it such a point is never put back, whatever <c>Accepted</c> says (a list from an older view, or an Undo).</param>
public sealed record AdjustTailoringRequest(List<string>? Accepted, List<string>? Readd = null);

/// <param name="Reason"><c>taken_out_by_you</c>: they took it out earlier and have not ticked it again since. <c>edited_by_you</c>: the text is no longer what was applied, so it was left alone. <c>not_found</c>: the point or its position is gone.</param>
public sealed record KeptChangeDto(string Id, string Reason);

/// <param name="Changed">Ids whose decision was flipped and whose text on the resume was changed or already matched.</param>
/// <param name="Kept">Ids the person asked to flip that were left as they are, with why. Their decision is unchanged.</param>
/// <param name="Reconciled">Ids marked rejected because their new point or wording was taken out of the resume since.</param>
/// <param name="RevisionId">The new resume revision (one per adjust, so Undo is one version back); null when the text did not change.</param>
public sealed record AdjustTailoringDto(
    TailoringDto Tailoring, IReadOnlyList<string> Changed, IReadOnlyList<KeptChangeDto> Kept, IReadOnlyList<string> Reconciled, Guid? RevisionId);
