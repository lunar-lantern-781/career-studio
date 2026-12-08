using System.Text.Json.Serialization;
using CareerStudio.Modules.Templates.BusinessObjects;
using CareerStudio.Modules.Resumes.BusinessObjects;
using CareerStudio.Modules.Shared;

namespace CareerStudio.Modules.Resumes.DataObjects;

public sealed record ResumeDto(
    Guid Id,
    string Name,
    string? TargetRole,
    string Status,
    Guid RevisionId,
    int RevisionNo,
    DateTime UpdatedAt,
    ResumeContent Content,
    ResumeDesign Design,
    IReadOnlyList<ContentIssue> Issues);

public sealed record ResumeSummaryDto(
    Guid Id,
    string Name,
    string? TargetRole,
    string Status,
    int RevisionNo,
    DateTime UpdatedAt,
    [property: JsonPropertyName("etag")] string ETag,
    LatestExportDto? LatestExport);

public sealed record LatestExportDto(Guid JobId, int RevisionNo, int? PageCount, IReadOnlyList<ArtifactRefDto> Artifacts);

public sealed record ArtifactRefDto(Guid Id, string Format);

public sealed record PagedResult<T>(IReadOnlyList<T> Items, int Page, int PageSize, int Total);

public sealed record ListResumesQuery(string? Search, string? Sort, string? Status, int Page = 1, int PageSize = 20);

public sealed record CreateResumeRequest(
    string? Name,
    string? TargetRole,
    string? TemplateKey,
    ResumeContent? Content,
    ResumeDesign? Design);

public sealed record SaveResumeRequest(string? Name, ResumeContent? Content, ResumeDesign? Design);

public sealed record PatchResumeRequest(string? Name, string? TargetRole);

public sealed record DuplicateResumeRequest(Guid? RevisionId, string? Name);

public sealed record SaveResultDto(
    Guid RevisionId,
    int RevisionNo,
    DateTime UpdatedAt,
    ResumeDesign Design,
    IReadOnlyList<ContentIssue> Issues);

public sealed record RevisionDto(Guid Id, int RevisionNo, DateTime CreatedAt, string CreatedBy);

/// <summary>One earlier version in full, for looking at it and bringing it back.</summary>
public sealed record RevisionContentDto(Guid Id, int RevisionNo, DateTime CreatedAt, ResumeContent Content, ResumeDesign Design);

/// <summary>A result paired with the ETag to send in the response header.</summary>
public sealed record WithETag<T>(T Value, string ETag, bool Replayed = false);
