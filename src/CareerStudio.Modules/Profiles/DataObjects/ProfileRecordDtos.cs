namespace CareerStudio.Modules.Profiles.DataObjects;

public sealed record ProfileLinksDto(string? Linkedin, string? Github, string? Portfolio, string? Website);

public sealed record SkillRefDto(Guid Id, string Name);

/// <param name="Kind"><c>experience</c> or <c>project</c>.</param>
public sealed record SkillUseDto(string Kind, Guid Id, string Label);

public sealed record ExperienceDto(Guid Id, string Employer, string? Client, string Title, string? Location,
    string? Start, string? End, bool Current, IReadOnlyList<string> Bullets, IReadOnlyList<SkillRefDto> Skills, string Source);

public sealed record ProjectDto(Guid Id, string Kind, string Title, string? Role, string? Description,
    string? Start, string? End, bool Current, string? RepositoryUrl, string? LiveUrl, Guid? ExperienceId,
    IReadOnlyList<SkillRefDto> Skills, string Source, string? Client = null);

public sealed record EducationDto(Guid Id, string Institution, string? Degree, string? Field, string? Start, string? Graduation, string? Honors, string Source);

public sealed record CertificationDto(Guid Id, string Name, string? Issuer, string? Earned, string? Expires, string? CredentialUrl, string Source);

// Inputs. Skills are sent by name: an existing profile skill is matched by its canonical name; a new one is added
// to the profile (source experience or project, level intermediate).
public sealed record SaveExperienceRequest(string? Employer, string? Client, string? Title, string? Location,
    string? Start, string? End, bool Current, List<string?>? Bullets, List<string?>? Skills);

public sealed record SaveProjectRequest(string? Kind, string? Title, string? Role, string? Description,
    string? Start, string? End, bool Current, string? RepositoryUrl, string? LiveUrl, Guid? ExperienceId, List<string?>? Skills)
{
    public string? Client { get; init; }
}

public sealed record SaveEducationRequest(string? Institution, string? Degree, string? Field, string? Start, string? Graduation, string? Honors);

public sealed record SaveCertificationRequest(string? Name, string? Issuer, string? Earned, string? Expires, string? CredentialUrl);

public sealed record ReorderRequest(List<Guid>? Ids);

// ---- Import: a proposal the person reviews, then applies. Nothing is stored by the proposal. ----

/// <param name="Status"><c>new</c>, <c>same</c> (already in the profile) or <c>changed</c> (same record, other details).</param>
/// <param name="Key">Names this item inside one proposal, so a project can say which job it belongs to.</param>
/// <param name="ExperienceKey">For a project: the key of the job it was done in, when known.</param>
public sealed record ProposedItem<T>(string Status, Guid? ExistingId, string Key, T Item, string? ExperienceKey = null);

public sealed record ImportedRecordsDto(
    ProfileLinksDto? Links,
    IReadOnlyList<ProposedItem<SaveExperienceRequest>> Experience,
    IReadOnlyList<ProposedItem<SaveProjectRequest>> Projects,
    IReadOnlyList<ProposedItem<SaveEducationRequest>> Education,
    IReadOnlyList<ProposedItem<SaveCertificationRequest>> Certifications)
{
    /// <summary>What could not be read or was left out, in words (for example that the built-in reader cannot read work history).</summary>
    public IReadOnlyList<string> Notes { get; init; } = [];
}

/// <summary>
/// One item the person chose to add. With <c>ReplaceId</c> it is merged into that record, never replacing it: skills are only added,
/// a value already there is kept unless its field name is in <c>Fields</c> (camelCase, e.g. "title", "bullets"), and blanks are filled.
/// </summary>
public sealed record ApplyItem<T>(Guid? ReplaceId, string? Key, T? Item, string? ExperienceKey = null, List<string>? Fields = null);

public sealed record ApplyProfileImportRequest(
    ProfileLinksDto? Links,
    List<ApplyItem<SaveExperienceRequest>>? Experience,
    List<ApplyItem<SaveProjectRequest>>? Projects,
    List<ApplyItem<SaveEducationRequest>>? Education,
    List<ApplyItem<SaveCertificationRequest>>? Certifications)
{
    /// <summary><c>resume</c> (an upload, the default) or <c>base-resume</c>: where the records are recorded as coming from.</summary>
    public string? Source { get; init; }
}
