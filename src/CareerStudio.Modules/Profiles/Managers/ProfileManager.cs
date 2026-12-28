using CareerStudio.Modules.Identity.Managers;
using CareerStudio.Modules.Profiles.BusinessObjects;
using CareerStudio.Modules.Profiles.DataObjects;
using CareerStudio.Modules.Resumes.BusinessObjects;
using CareerStudio.Modules.Resumes.DataObjects;
using CareerStudio.Modules.Resumes.Managers;
using CareerStudio.Modules.Shared;
using CareerStudio.Modules.Shared.Persistence;
using Microsoft.EntityFrameworkCore;

namespace CareerStudio.Modules.Profiles.Managers;

/// <summary>Profile use cases. A user has exactly one profile; it is created empty the first time it is read.</summary>
public sealed class ProfileManager(ICareerStudioDb db, ICurrentUser currentUser, RoleCatalog roles, ResumeManager resumes, TimeProvider clock)
{
    private const string StaleMessage = "Your profile was changed elsewhere. Reload it before saving again.";

    private DateTime UtcNow => clock.GetUtcNow().UtcDateTime;

    public const string BaseResumeName = "Base resume";

    public async Task<WithETag<ProfileDto>> GetAsync(CancellationToken ct)
    {
        var profile = await FindAsync(ct) ?? await CreateEmptyAsync(ct);
        return await ToResultAsync(profile, ct);
    }

    /// <summary>
    /// Saves the given content as a new resume and makes it the base resume. A previous base resume stays in
    /// the library, untouched. Returns the profile with its new ETag (the profile row changes).
    /// </summary>
    public async Task<WithETag<ProfileDto>> SetBaseResumeAsync(SetBaseResumeRequest request, CancellationToken ct)
    {
        if (request.Content is null) throw ValidationFailedException.For("content", "Resume content is required.");
        var profile = await FindAsync(ct) ?? await CreateEmptyAsync(ct);

        var created = await resumes.CreateAsync(new CreateResumeRequest(BaseResumeName, profile.TargetRole, null, request.Content, null), idempotencyKey: null, ct);

        profile.BaseResumeId = created.Value.Id;
        profile.UpdatedAt = UtcNow;
        await db.SaveChangesAsync(ct);
        return await ToResultAsync(profile, ct);
    }

    public async Task<WithETag<ProfileDto>> SaveAsync(SaveProfileRequest request, string? ifMatch, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(ifMatch)) throw new IfMatchRequiredException();
        if (!ETag.TryParse(ifMatch, out var expected)) throw new StaleETagException(StaleMessage);

        var profile = await FindAsync(ct) ?? throw new StaleETagException(StaleMessage);
        if (!profile.RowVersion.AsSpan().SequenceEqual(expected)) throw new StaleETagException(StaleMessage);

        var normalized = ProfileRules.Normalize(request);
        var errors = ProfileRules.Validate(normalized);
        if (normalized.RoleCode is not null && !roles.Contains(normalized.RoleCode))
            errors.Add("roleCode", "That role is not in the list. Choose one from the list.");
        (ProfileLinksDto Clean, ValidationErrors Errors)? links = request.Links is null ? null : ProfileRecordRules.Links(request.Links);
        if (links is { } l) errors.Merge(l.Errors);
        var jobType = request.JobType?.Trim().ToLowerInvariant();
        if (!string.IsNullOrEmpty(jobType) && !JobTypes.Choices.Contains(jobType))
            errors.Add("jobType", "Choose all, full time, contract, part time or internship.");
        if (!errors.IsValid) throw new ValidationFailedException(errors.ToDictionary());
        if (!string.IsNullOrEmpty(jobType)) profile.JobType = jobType;

        if (links is { } given)
            (profile.LinkedinUrl, profile.GithubUrl, profile.PortfolioUrl, profile.WebsiteUrl) = (given.Clean.Linkedin, given.Clean.Github, given.Clean.Portfolio, given.Clean.Website);
        profile.FullName = normalized.FullName;
        profile.CurrentTitle = normalized.CurrentTitle;
        profile.CurrentClient = normalized.CurrentClient;
        profile.TargetRole = normalized.TargetRole;
        profile.RoleCode = normalized.RoleCode;
        profile.Seniority = normalized.Seniority;
        profile.UpdatedAt = UtcNow; // always written, so the row version changes even when only skills change

        var existing = profile.Skills.ToDictionary(s => s.Id);
        var kept = new HashSet<Guid>();
        var position = 0;
        foreach (var s in normalized.Skills!)
        {
            // An id that is not one of this profile's skills (or is repeated) is treated as a new skill.
            if (s.Id is not { } id || !existing.TryGetValue(id, out var row) || !kept.Add(id))
            {
                row = new ProfileSkill { Id = Guid.CreateVersion7(), ProfileId = profile.Id };
                db.ProfileSkills.Add(row);
            }
            // A skill that came from a job or project becomes the person's own once they change what they say about it.
            var edited = row.Name.Length > 0 && row.Source is SkillSources.Experience or SkillSources.Project
                && (row.Level != s.Level || row.Years != s.Years || row.IsTopStrength != s.TopStrength);
            row.Name = s.Name!;
            row.Kind = s.Kind!;
            row.Group = s.Group;
            row.Level = s.Level!;
            row.Years = s.Years;
            row.IsTopStrength = s.TopStrength;
            row.Source = edited ? SkillSources.Manual : s.Source!;
            row.Position = position++;
        }
        var dropped = existing.Values.Where(s => !kept.Contains(s.Id)).ToList();
        if (dropped.Count > 0)
        {
            // The links from jobs and projects to a skill have no cascade on the skill side, so they go first.
            var ids = dropped.Select(s => s.Id).ToList();
            db.ProfileExperienceSkills.RemoveRange(await db.ProfileExperienceSkills.Where(x => ids.Contains(x.ProfileSkillId)).ToListAsync(ct));
            db.ProfileProjectSkills.RemoveRange(await db.ProfileProjectSkills.Where(x => ids.Contains(x.ProfileSkillId)).ToListAsync(ct));
        }
        db.ProfileSkills.RemoveRange(dropped);

        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { throw new StaleETagException(StaleMessage); }

        db.ChangeTracker.Clear();
        return await ToResultAsync(await FindAsync(ct) ?? throw new NotFoundException("Your profile"), ct);
    }

    /// <summary>The caller's own profile with its skills (tracked), made empty first if there is none.</summary>
    internal async Task<Profile> EnsureAsync(CancellationToken ct) => await FindAsync(ct) ?? await CreateEmptyAsync(ct);

    private Task<Profile?> FindAsync(CancellationToken ct) =>
        db.Profiles.Include(p => p.Skills).FirstOrDefaultAsync(p => p.UserId == currentUser.UserId, ct);

    private async Task<Profile> CreateEmptyAsync(CancellationToken ct)
    {
        var now = UtcNow;
        var profile = new Profile { Id = Guid.CreateVersion7(), UserId = currentUser.UserId, CreatedAt = now, UpdatedAt = now };
        db.Profiles.Add(profile);
        try
        {
            await db.SaveChangesAsync(ct);
            return profile;
        }
        catch (DbUpdateException)
        {
            // Two first reads raced; the unique index on UserId let only one through.
            db.ChangeTracker.Clear();
            return await FindAsync(ct) ?? throw new StateConflictException("invalid_state", "The profile could not be created just now. Wait a minute, then try again.");
        }
    }

    private async Task<WithETag<ProfileDto>> ToResultAsync(Profile p, CancellationToken ct)
    {
        // Looked up through the owner, so a stale or foreign id resolves to nothing.
        var baseResume = p.BaseResumeId is not { } baseId ? null : await db.Resumes.AsNoTracking()
            .Where(r => r.Id == baseId && r.UserId == currentUser.UserId)
            .Select(r => new BaseResumeDto(r.Id, r.Name, r.UpdatedAt))
            .FirstOrDefaultAsync(ct);

        var experience = await db.ProfileExperiences.AsNoTracking().Where(x => x.ProfileId == p.Id).OrderBy(x => x.Position).ThenBy(x => x.CreatedAt).ThenBy(x => x.Id).ToListAsync(ct);
        var projects = await db.ProfileProjects.AsNoTracking().Where(x => x.ProfileId == p.Id).OrderBy(x => x.Position).ThenBy(x => x.CreatedAt).ThenBy(x => x.Id).ToListAsync(ct);
        var education = await db.ProfileEducation.AsNoTracking().Where(x => x.ProfileId == p.Id).OrderBy(x => x.Position).ThenBy(x => x.CreatedAt).ThenBy(x => x.Id).ToListAsync(ct);
        var certifications = await db.ProfileCertifications.AsNoTracking().Where(x => x.ProfileId == p.Id).OrderBy(x => x.Position).ThenBy(x => x.CreatedAt).ThenBy(x => x.Id).ToListAsync(ct);
        var expLinks = await db.ProfileExperienceSkills.AsNoTracking().Where(l => db.ProfileExperiences.Any(e => e.Id == l.ExperienceId && e.ProfileId == p.Id)).ToListAsync(ct);
        var projLinks = await db.ProfileProjectSkills.AsNoTracking().Where(l => db.ProfileProjects.Any(e => e.Id == l.ProjectId && e.ProfileId == p.Id)).ToListAsync(ct);

        var skillById = p.Skills.ToDictionary(s => s.Id);
        var expOfSkill = expLinks.ToLookup(l => l.ProfileSkillId, l => l.ExperienceId);
        var projOfSkill = projLinks.ToLookup(l => l.ProfileSkillId, l => l.ProjectId);
        var skillsOfExp = expLinks.ToLookup(l => l.ExperienceId, l => l.ProfileSkillId);
        var skillsOfProj = projLinks.ToLookup(l => l.ProjectId, l => l.ProfileSkillId);
        var expById = experience.ToDictionary(e => e.Id);
        var projById = projects.ToDictionary(e => e.Id);
        IReadOnlyList<SkillRefDto> Refs(IEnumerable<Guid> ids) =>
            ids.Where(skillById.ContainsKey).Select(id => skillById[id]).OrderBy(s => s.Position).Select(s => new SkillRefDto(s.Id, s.Name)).ToList();

        var today = new YearMonth(UtcNow.Year, UtcNow.Month);
        static YearMonth? Parse(string? v) => YearMonth.TryParse(v, out var ym) ? ym : null;
        // A start with no end that is not marked ongoing is not counted as one month: it is undated for the years.
        static SkillYears.Use UseOf(string? start, string? end, bool current) =>
            Parse(start) is not null && Parse(end) is null && !current ? new(null, null, false) : new(Parse(start), Parse(end), current);
        var skills = p.Skills.OrderBy(s => s.Position).Select(s =>
        {
            var uses = new List<SkillYears.Use>();
            var usedIn = new List<SkillUseDto>();
            foreach (var e in expOfSkill[s.Id].Where(expById.ContainsKey).Select(id => expById[id]).OrderBy(e => e.Position))
            {
                uses.Add(UseOf(e.Start, e.End, e.IsCurrent));
                usedIn.Add(new SkillUseDto("experience", e.Id, e.Title.Length > 0 ? $"{e.Title}, {e.Employer}" : e.Employer));
            }
            foreach (var pr in projOfSkill[s.Id].Where(projById.ContainsKey).Select(id => projById[id]).OrderBy(e => e.Position))
            {
                uses.Add(UseOf(pr.Start, pr.End, pr.IsCurrent));
                usedIn.Add(new SkillUseDto("project", pr.Id, pr.Title));
            }
            var (months, undated) = SkillYears.Compute(uses, today);
            return new ProfileSkillDto(s.Id, s.Name, s.Kind, s.Group, s.Level, s.Years, s.IsTopStrength, s.Source, months, undated, usedIn);
        }).ToList();

        return new(
            new ProfileDto(
                baseResume,
                p.FullName,
                p.CurrentTitle,
                p.CurrentClient,
                p.TargetRole,
                p.RoleCode,
                p.RoleCode is null ? null : roles.TitleOf(p.RoleCode),
                p.Seniority,
                skills,
                p.UpdatedAt,
                new ProfileLinksDto(p.LinkedinUrl, p.GithubUrl, p.PortfolioUrl, p.WebsiteUrl),
                experience.Select(e => new ExperienceDto(e.Id, e.Employer, e.Client, e.Title, e.Location, e.Start, e.End, e.IsCurrent, e.Bullets,
                    Refs(skillsOfExp[e.Id]), e.Source)).ToList(),
                projects.Select(x => new ProjectDto(x.Id, x.Kind, x.Title, x.Role, x.Description, x.Start, x.End, x.IsCurrent, x.RepositoryUrl, x.LiveUrl, x.ExperienceId,
                    Refs(skillsOfProj[x.Id]), x.Source, x.Client)).ToList(),
                education.Select(x => new EducationDto(x.Id, x.Institution, x.Degree, x.Field, x.Start, x.Graduation, x.Honors, x.Source)).ToList(),
                certifications.Select(x => new CertificationDto(x.Id, x.Name, x.Issuer, x.Earned, x.Expires, x.CredentialUrl, x.Source)).ToList(),
                p.JobType ?? JobTypes.All),
            ETag.From(p.RowVersion));
    }
}
