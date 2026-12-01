using CareerStudio.Modules.Identity.Managers;
using CareerStudio.Modules.Profiles.BusinessObjects;
using CareerStudio.Modules.Profiles.DataObjects;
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
            errors.Add("roleCode", "Unknown role.");
        if (!errors.IsValid) throw new ValidationFailedException(errors.ToDictionary());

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
            row.Name = s.Name!;
            row.Kind = s.Kind!;
            row.Group = s.Group;
            row.Level = s.Level!;
            row.Years = s.Years;
            row.IsTopStrength = s.TopStrength;
            row.Source = s.Source!;
            row.Position = position++;
        }
        db.ProfileSkills.RemoveRange(existing.Values.Where(s => !kept.Contains(s.Id)));

        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { throw new StaleETagException(StaleMessage); }

        db.ChangeTracker.Clear();
        return await ToResultAsync(await FindAsync(ct) ?? throw new NotFoundException("Profile"), ct);
    }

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
            return await FindAsync(ct) ?? throw new StateConflictException("invalid_state", "The profile could not be created. Try again.");
        }
    }

    private async Task<WithETag<ProfileDto>> ToResultAsync(Profile p, CancellationToken ct)
    {
        // Looked up through the owner, so a stale or foreign id resolves to nothing.
        var baseResume = p.BaseResumeId is not { } baseId ? null : await db.Resumes.AsNoTracking()
            .Where(r => r.Id == baseId && r.UserId == currentUser.UserId)
            .Select(r => new BaseResumeDto(r.Id, r.Name, r.UpdatedAt))
            .FirstOrDefaultAsync(ct);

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
                p.Skills.OrderBy(s => s.Position)
                    .Select(s => new ProfileSkillDto(s.Id, s.Name, s.Kind, s.Group, s.Level, s.Years, s.IsTopStrength, s.Source))
                    .ToList(),
                p.UpdatedAt),
            ETag.From(p.RowVersion));
    }
}
