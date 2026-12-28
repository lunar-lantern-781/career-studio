using CareerStudio.Modules.Resumes.BusinessObjects;

namespace CareerStudio.Modules.Profiles.DataObjects;

/// <summary>The resume every tailored copy is made from. It is never changed by tailoring.</summary>
public sealed record BaseResumeDto(Guid Id, string Name, DateTime UpdatedAt);

public sealed record SetBaseResumeRequest(ResumeContent? Content);

public sealed record ProfileDto(
    BaseResumeDto? BaseResume,
    string? FullName,
    string? CurrentTitle,
    string? CurrentClient,
    string? TargetRole,
    string? RoleCode,
    string? RoleTitle,
    string? Seniority,
    IReadOnlyList<ProfileSkillDto> Skills,
    DateTime UpdatedAt,
    ProfileLinksDto? Links = null,
    IReadOnlyList<ExperienceDto>? Experience = null,
    IReadOnlyList<ProjectDto>? Projects = null,
    IReadOnlyList<EducationDto>? Education = null,
    IReadOnlyList<CertificationDto>? Certifications = null,
    string? JobType = null);

/// <param name="UsedMonths">Months of dated jobs and projects that used the skill, overlaps counted once; null when none is dated.</param>
/// <param name="UndatedUses">Jobs and projects that used it but have no start month.</param>
public sealed record ProfileSkillDto(
    Guid Id, string Name, string Kind, string? Group, string Level, int? Years, bool TopStrength, string Source,
    int? UsedMonths = null, int UndatedUses = 0, IReadOnlyList<SkillUseDto>? UsedIn = null);

/// <summary>Replaces the whole profile. Skills keep their id when it is sent back; skills left out are removed.</summary>
public sealed record SaveProfileRequest(string? TargetRole, string? RoleCode, string? Seniority, List<SaveProfileSkill>? Skills)
{
    public string? FullName { get; init; }
    public string? CurrentTitle { get; init; }
    public string? CurrentClient { get; init; }
    /// <summary>Null leaves the links as they are, so a client that never sends them cannot erase them.</summary>
    public ProfileLinksDto? Links { get; init; }
    /// <summary>The kind of job looked for: all, fulltime, contract, parttime or internship. Null leaves it as it is.</summary>
    public string? JobType { get; init; }
}

public sealed record SaveProfileSkill(
    Guid? Id, string? Name, string? Kind, string? Group, string? Level, int? Years, bool TopStrength, string? Source);

/// <summary><c>Seniority</c> is set when the search dropped a level word (e.g. "senior") to find the role.</summary>
public sealed record RoleMatchDto(string Code, string Title, string? MatchedTitle, string? Seniority);

/// <summary>One suggestion for a text box (university, degree, field of study). Detail is quiet extra text, such as the country.</summary>
public sealed record SuggestionDto(string Name, string? Detail);

public sealed record RoleSkillDto(string Name, string Kind, string? Group, bool Hot, bool InDemand);

public sealed record RoleSkillsDto(string Code, string Title, string Source, IReadOnlyList<RoleSkillDto> Skills);

public sealed record RelatedSkillsRequest(List<string?>? Names);

/// <summary><c>Because</c> names the person's own skills that led to this suggestion.</summary>
public sealed record RelatedSkillDto(string Name, string Kind, IReadOnlyList<string> Because);

/// <summary>What was read from an uploaded resume. A proposal only: nothing is stored until the profile is saved.</summary>
/// <param name="Method"><c>ai</c> when the AI provider read it, <c>basic</c> for the built-in rules.</param>
public sealed record ResumeImportDto(
    string? FullName,
    string? CurrentTitle,
    string? CurrentClient,
    IReadOnlyList<ImportedSkillDto> Skills,
    string Method,
    IReadOnlyList<string> Warnings,
    ResumeContent? Resume = null,
    ImportedRecordsDto? Records = null);

public sealed record ImportedSkillDto(string Name, string Kind);

public sealed record ResumeImportOptionsDto(bool AiEnabled, int MaxBytes, IReadOnlyList<string> Accepted);
