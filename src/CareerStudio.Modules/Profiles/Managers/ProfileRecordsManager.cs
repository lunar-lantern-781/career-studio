using CareerStudio.Modules.Resumes.DataObjects;
using CareerStudio.Modules.Profiles.BusinessObjects;
using CareerStudio.Modules.Profiles.DataObjects;
using CareerStudio.Modules.Resumes.BusinessObjects;
using CareerStudio.Modules.Shared;
using CareerStudio.Modules.Shared.Persistence;
using Microsoft.EntityFrameworkCore;

namespace CareerStudio.Modules.Profiles.Managers;

/// <summary>
/// Jobs, projects, education and certifications of the profile (ADR 0054). Every write carries the profile's ETag
/// and changes it, because a write can add skills that a stale whole-profile save would otherwise delete. Records
/// are always looked up through the current user's own profile: someone else's id is simply not found.
/// </summary>
public sealed class ProfileRecordsManager(ICareerStudioDb db, Identity.Managers.ICurrentUser currentUser, ProfileManager profiles, RelatedSkills related, TimeProvider clock)
{
    private const string StaleMessage = "Your profile was changed elsewhere. Reload it before saving again.";

    private DateTime UtcNow => clock.GetUtcNow().UtcDateTime;
    private YearMonth Today => new(UtcNow.Year, UtcNow.Month);

    // ---- Experience ----

    public Task<WithETag<ProfileDto>> CreateExperienceAsync(SaveExperienceRequest? request, string? ifMatch, CancellationToken ct) =>
        WriteAsync(ifMatch, async (p, pruned) =>
        {
            var clean = Valid(ProfileRecordRules.Experience(Body(request), Today));
            await RequireRoomAsync(db.ProfileExperiences, p, ProfileRecordLimits.MaxExperience, "experience", ct);
            await StageExperienceAsync(p, null, clean, RecordSources.Manual, pruned, ct);
        }, ct);

    public Task<WithETag<ProfileDto>> UpdateExperienceAsync(Guid id, SaveExperienceRequest? request, string? ifMatch, CancellationToken ct) =>
        WriteAsync(ifMatch, async (p, pruned) =>
        {
            var existing = await db.ProfileExperiences.FirstOrDefaultAsync(x => x.Id == id && x.ProfileId == p.Id, ct) ?? throw new NotFoundException("That job entry");
            var clean = Valid(ProfileRecordRules.Experience(Body(request), Today));
            await StageExperienceAsync(p, existing, clean, existing.Source, pruned, ct);
        }, ct);

    public Task<WithETag<ProfileDto>> DeleteExperienceAsync(Guid id, string? ifMatch, CancellationToken ct) =>
        WriteAsync(ifMatch, async (p, pruned) =>
        {
            var existing = await db.ProfileExperiences.FirstOrDefaultAsync(x => x.Id == id && x.ProfileId == p.Id, ct) ?? throw new NotFoundException("That job entry");
            pruned.UnionWith(await db.ProfileExperienceSkills.Where(x => x.ExperienceId == id).Select(x => x.ProfileSkillId).ToListAsync(ct));
            // The projects done in this job stay; they just no longer name it.
            foreach (var project in await db.ProfileProjects.Where(x => x.ExperienceId == id).ToListAsync(ct)) project.ExperienceId = null;
            db.ProfileExperiences.Remove(existing);
        }, ct);

    public Task<WithETag<ProfileDto>> ReorderExperienceAsync(ReorderRequest? request, string? ifMatch, CancellationToken ct) =>
        WriteAsync(ifMatch, (p, _) => ReorderAsync(db.ProfileExperiences, p, request, ct), ct);

    // ---- Projects ----

    public Task<WithETag<ProfileDto>> CreateProjectAsync(SaveProjectRequest? request, string? ifMatch, CancellationToken ct) =>
        WriteAsync(ifMatch, async (p, pruned) =>
        {
            var clean = Valid(ProfileRecordRules.Project(Body(request), Today));
            await RequireRoomAsync(db.ProfileProjects, p, ProfileRecordLimits.MaxProjects, "projects", ct);
            await StageProjectAsync(p, null, clean, RecordSources.Manual, clean.ExperienceId, pruned, ct);
        }, ct);

    public Task<WithETag<ProfileDto>> UpdateProjectAsync(Guid id, SaveProjectRequest? request, string? ifMatch, CancellationToken ct) =>
        WriteAsync(ifMatch, async (p, pruned) =>
        {
            var existing = await db.ProfileProjects.FirstOrDefaultAsync(x => x.Id == id && x.ProfileId == p.Id, ct) ?? throw new NotFoundException("That project");
            var clean = Valid(ProfileRecordRules.Project(Body(request), Today));
            await StageProjectAsync(p, existing, clean, existing.Source, clean.ExperienceId, pruned, ct);
        }, ct);

    public Task<WithETag<ProfileDto>> DeleteProjectAsync(Guid id, string? ifMatch, CancellationToken ct) =>
        WriteAsync(ifMatch, async (p, pruned) =>
        {
            var existing = await db.ProfileProjects.FirstOrDefaultAsync(x => x.Id == id && x.ProfileId == p.Id, ct) ?? throw new NotFoundException("That project");
            pruned.UnionWith(await db.ProfileProjectSkills.Where(x => x.ProjectId == id).Select(x => x.ProfileSkillId).ToListAsync(ct));
            db.ProfileProjects.Remove(existing);
        }, ct);

    public Task<WithETag<ProfileDto>> ReorderProjectsAsync(ReorderRequest? request, string? ifMatch, CancellationToken ct) =>
        WriteAsync(ifMatch, (p, _) => ReorderAsync(db.ProfileProjects, p, request, ct), ct);

    // ---- Education ----

    public Task<WithETag<ProfileDto>> CreateEducationAsync(SaveEducationRequest? request, string? ifMatch, CancellationToken ct) =>
        WriteAsync(ifMatch, async (p, _) =>
        {
            var clean = Valid(ProfileRecordRules.Education(Body(request)));
            await RequireRoomAsync(db.ProfileEducation, p, ProfileRecordLimits.MaxEducation, "education", ct);
            await StageEducationAsync(p, null, clean, RecordSources.Manual, ct);
        }, ct);

    public Task<WithETag<ProfileDto>> UpdateEducationAsync(Guid id, SaveEducationRequest? request, string? ifMatch, CancellationToken ct) =>
        WriteAsync(ifMatch, async (p, _) =>
        {
            var existing = await db.ProfileEducation.FirstOrDefaultAsync(x => x.Id == id && x.ProfileId == p.Id, ct) ?? throw new NotFoundException("That education entry");
            await StageEducationAsync(p, existing, Valid(ProfileRecordRules.Education(Body(request))), existing.Source, ct);
        }, ct);

    public Task<WithETag<ProfileDto>> DeleteEducationAsync(Guid id, string? ifMatch, CancellationToken ct) =>
        WriteAsync(ifMatch, async (p, _) =>
            db.ProfileEducation.Remove(await db.ProfileEducation.FirstOrDefaultAsync(x => x.Id == id && x.ProfileId == p.Id, ct) ?? throw new NotFoundException("That education entry")), ct);

    public Task<WithETag<ProfileDto>> ReorderEducationAsync(ReorderRequest? request, string? ifMatch, CancellationToken ct) =>
        WriteAsync(ifMatch, (p, _) => ReorderAsync(db.ProfileEducation, p, request, ct), ct);

    // ---- Certifications ----

    public Task<WithETag<ProfileDto>> CreateCertificationAsync(SaveCertificationRequest? request, string? ifMatch, CancellationToken ct) =>
        WriteAsync(ifMatch, async (p, _) =>
        {
            var clean = Valid(ProfileRecordRules.Certification(Body(request)));
            await RequireRoomAsync(db.ProfileCertifications, p, ProfileRecordLimits.MaxCertifications, "certifications", ct);
            await StageCertificationAsync(p, null, clean, RecordSources.Manual, ct);
        }, ct);

    public Task<WithETag<ProfileDto>> UpdateCertificationAsync(Guid id, SaveCertificationRequest? request, string? ifMatch, CancellationToken ct) =>
        WriteAsync(ifMatch, async (p, _) =>
        {
            var existing = await db.ProfileCertifications.FirstOrDefaultAsync(x => x.Id == id && x.ProfileId == p.Id, ct) ?? throw new NotFoundException("That certification");
            await StageCertificationAsync(p, existing, Valid(ProfileRecordRules.Certification(Body(request))), existing.Source, ct);
        }, ct);

    public Task<WithETag<ProfileDto>> DeleteCertificationAsync(Guid id, string? ifMatch, CancellationToken ct) =>
        WriteAsync(ifMatch, async (p, _) =>
            db.ProfileCertifications.Remove(await db.ProfileCertifications.FirstOrDefaultAsync(x => x.Id == id && x.ProfileId == p.Id, ct) ?? throw new NotFoundException("That certification")), ct);

    public Task<WithETag<ProfileDto>> ReorderCertificationsAsync(ReorderRequest? request, string? ifMatch, CancellationToken ct) =>
        WriteAsync(ifMatch, (p, _) => ReorderAsync(db.ProfileCertifications, p, request, ct), ct);

    // ---- Staging (shared by the single writes and the import) ----

    internal async Task<ProfileExperience> StageExperienceAsync(Profile p, ProfileExperience? row, SaveExperienceRequest clean, string source, ISet<Guid> pruned, CancellationToken ct, ISet<string>? merge = null)
    {
        var existed = row is not null;
        if (row is null)
        {
            row = new ProfileExperience { Id = Guid.CreateVersion7(), ProfileId = p.Id, Source = source, CreatedAt = UtcNow, Position = await NextPositionAsync(db.ProfileExperiences, p, ct) };
            db.ProfileExperiences.Add(row);
        }
        if (merge is not null && existed) clean = MergeExperience(row, clean, merge);
        (row.Employer, row.Client, row.Title, row.Location, row.Start, row.End, row.IsCurrent) =
            (clean.Employer!, clean.Client, clean.Title!, clean.Location, clean.Start, clean.End, clean.Current);
        row.Bullets = clean.Bullets!.Select(b => b!).ToList();
        row.UpdatedAt = UtcNow;

        var wanted = ResolveSkills(p, clean.Skills!, SkillSources.Experience);
        var links = await db.ProfileExperienceSkills.Where(x => x.ExperienceId == row.Id).ToListAsync(ct);
        // An import only ever adds links; nothing the person tied to the job is removed.
        foreach (var gone in links.Where(l => merge is null && !wanted.Contains(l.ProfileSkillId))) { db.ProfileExperienceSkills.Remove(gone); pruned.Add(gone.ProfileSkillId); }
        foreach (var id in wanted.Where(id => links.All(l => l.ProfileSkillId != id))) db.ProfileExperienceSkills.Add(new ProfileExperienceSkill { ExperienceId = row.Id, ProfileSkillId = id });
        return row;
    }

    internal async Task<ProfileProject> StageProjectAsync(Profile p, ProfileProject? row, SaveProjectRequest clean, string source, Guid? experienceId, ISet<Guid> pruned, CancellationToken ct, ISet<string>? merge = null)
    {
        if (merge is not null && row is not null)
        {
            clean = MergeProject(row, clean, merge);
            experienceId = merge.Contains("experienceId") || row.ExperienceId is null ? experienceId : row.ExperienceId;
        }
        if (experienceId is { } job && !await db.ProfileExperiences.AnyAsync(x => x.Id == job && x.ProfileId == p.Id, ct) && !db.ProfileExperiences.Local.Any(x => x.Id == job && x.ProfileId == p.Id))
            throw ValidationFailedException.For("experienceId", "Choose one of your own jobs.");
        if (row is null)
        {
            row = new ProfileProject { Id = Guid.CreateVersion7(), ProfileId = p.Id, Source = source, CreatedAt = UtcNow, Position = await NextPositionAsync(db.ProfileProjects, p, ct) };
            db.ProfileProjects.Add(row);
        }
        (row.Kind, row.Title, row.Role, row.Client, row.Description, row.Start, row.End, row.IsCurrent, row.RepositoryUrl, row.LiveUrl, row.ExperienceId) =
            (clean.Kind!, clean.Title!, clean.Role, clean.Client, clean.Description, clean.Start, clean.End, clean.Current, clean.RepositoryUrl, clean.LiveUrl, experienceId);
        row.UpdatedAt = UtcNow;

        var wanted = ResolveSkills(p, clean.Skills!, SkillSources.Project);
        var links = await db.ProfileProjectSkills.Where(x => x.ProjectId == row.Id).ToListAsync(ct);
        foreach (var gone in links.Where(l => merge is null && !wanted.Contains(l.ProfileSkillId))) { db.ProfileProjectSkills.Remove(gone); pruned.Add(gone.ProfileSkillId); }
        foreach (var id in wanted.Where(id => links.All(l => l.ProfileSkillId != id))) db.ProfileProjectSkills.Add(new ProfileProjectSkill { ProjectId = row.Id, ProfileSkillId = id });
        return row;
    }

    internal async Task StageEducationAsync(Profile p, ProfileEducation? row, SaveEducationRequest clean, string source, CancellationToken ct, ISet<string>? merge = null)
    {
        if (merge is not null && row is not null)
            clean = new SaveEducationRequest(Pick(row.Institution, clean.Institution, merge, "institution"), Pick(row.Degree, clean.Degree, merge, "degree"), Pick(row.Field, clean.Field, merge, "field"),
                Pick(row.Start, clean.Start, merge, "start"), Pick(row.Graduation, clean.Graduation, merge, "graduation"), Pick(row.Honors, clean.Honors, merge, "honors"));
        if (row is null)
        {
            row = new ProfileEducation { Id = Guid.CreateVersion7(), ProfileId = p.Id, Source = source, CreatedAt = UtcNow, Position = await NextPositionAsync(db.ProfileEducation, p, ct) };
            db.ProfileEducation.Add(row);
        }
        (row.Institution, row.Degree, row.Field, row.Start, row.Graduation, row.Honors) = (clean.Institution!, clean.Degree, clean.Field, clean.Start, clean.Graduation, clean.Honors);
        row.UpdatedAt = UtcNow;
    }

    internal async Task StageCertificationAsync(Profile p, ProfileCertification? row, SaveCertificationRequest clean, string source, CancellationToken ct, ISet<string>? merge = null)
    {
        if (merge is not null && row is not null)
            clean = new SaveCertificationRequest(Pick(row.Name, clean.Name, merge, "name"), Pick(row.Issuer, clean.Issuer, merge, "issuer"), Pick(row.Earned, clean.Earned, merge, "earned"),
                Pick(row.Expires, clean.Expires, merge, "expires"), Pick(row.CredentialUrl, clean.CredentialUrl, merge, "credentialUrl"));
        if (row is null)
        {
            row = new ProfileCertification { Id = Guid.CreateVersion7(), ProfileId = p.Id, Source = source, CreatedAt = UtcNow, Position = await NextPositionAsync(db.ProfileCertifications, p, ct) };
            db.ProfileCertifications.Add(row);
        }
        (row.Name, row.Issuer, row.Earned, row.Expires, row.CredentialUrl) = (clean.Name!, clean.Issuer, clean.Earned, clean.Expires, clean.CredentialUrl);
        row.UpdatedAt = UtcNow;
    }

    /// <summary>A free try keeps nothing of a full profile: records need an account, like job emails.</summary>
    internal static void RequireAccount(Identity.Managers.ICurrentUser user)
    {
        if (user.IsGuest) throw new AccountException(403, "account_required", "Create an account to keep your full profile: it is free.");
    }

    /// <summary>A value the person chose to take from the import, else what is already there, else the import fills the blank.</summary>
    private static string? Pick(string? existing, string? incoming, ISet<string> chosen, string field) =>
        chosen.Contains(field) ? incoming : string.IsNullOrWhiteSpace(existing) ? incoming : existing;

    private static SaveExperienceRequest MergeExperience(ProfileExperience row, SaveExperienceRequest clean, ISet<string> chosen)
    {
        var current = chosen.Contains("current") ? clean.Current : row.IsCurrent;
        var start = Pick(row.Start, clean.Start, chosen, "start");
        var end = current ? null : Pick(row.End, clean.End, chosen, "end");
        if (start is not null && end is not null && string.CompareOrdinal(end, start) < 0)
            throw ValidationFailedException.For("end", "The end cannot be before the start.");
        var bullets = chosen.Contains("bullets") || row.Bullets.Count == 0 ? clean.Bullets : row.Bullets.Select(b => (string?)b).ToList();
        return new SaveExperienceRequest(Pick(row.Employer, clean.Employer, chosen, "employer"), Pick(row.Client, clean.Client, chosen, "client"), Pick(row.Title, clean.Title, chosen, "title"),
            Pick(row.Location, clean.Location, chosen, "location"), start, end, current, bullets, clean.Skills);
    }

    private static SaveProjectRequest MergeProject(ProfileProject row, SaveProjectRequest clean, ISet<string> chosen)
    {
        var current = chosen.Contains("current") ? clean.Current : row.IsCurrent;
        var start = Pick(row.Start, clean.Start, chosen, "start");
        var end = current ? null : Pick(row.End, clean.End, chosen, "end");
        if (start is not null && end is not null && string.CompareOrdinal(end, start) < 0)
            throw ValidationFailedException.For("end", "The end cannot be before the start.");
        return new SaveProjectRequest(Pick(row.Kind, clean.Kind, chosen, "kind"), Pick(row.Title, clean.Title, chosen, "title"), Pick(row.Role, clean.Role, chosen, "role"),
            Pick(row.Description, clean.Description, chosen, "description"), start, end, current, Pick(row.RepositoryUrl, clean.RepositoryUrl, chosen, "repositoryUrl"),
            Pick(row.LiveUrl, clean.LiveUrl, chosen, "liveUrl"), clean.ExperienceId, clean.Skills) { Client = Pick(row.Client, clean.Client, chosen, "client") };
    }

    /// <summary>
    /// The profile skills a record names, as ids. An existing skill is matched by its canonical name; a new one is
    /// added to the profile (level intermediate) so it shows on the Skills tab. Never adds anything the person did not name.
    /// </summary>
    private HashSet<Guid> ResolveSkills(Profile p, IReadOnlyList<string?> names, string source)
    {
        var byName = new Dictionary<string, ProfileSkill>(StringComparer.Ordinal);
        foreach (var s in p.Skills) byName.TryAdd(related.Canonical(s.Name), s);
        var ids = new HashSet<Guid>();
        foreach (var raw in names)
        {
            var name = related.Display(raw!);
            var key = related.Canonical(name);
            if (!byName.TryGetValue(key, out var skill))
            {
                if (p.Skills.Count >= ProfileLimits.MaxSkills) throw ValidationFailedException.For("skills", $"You can keep at most {ProfileLimits.MaxSkills} skills. Delete one you no longer need to add another.");
                skill = new ProfileSkill
                {
                    Id = Guid.CreateVersion7(), ProfileId = p.Id, Name = name, Kind = SkillKinds.Technology, Level = SkillLevels.Intermediate,
                    Source = source, Position = p.Skills.Count,
                };
                p.Skills.Add(skill); // tracked through the profile, so it is saved with it
                byName[key] = skill;
            }
            ids.Add(skill.Id);
        }
        return ids;
    }

    // ---- Plumbing ----

    /// <summary>Runs one change on the caller's own profile if the ETag is current, saves it, and returns the whole profile with its new ETag.</summary>
    internal async Task<WithETag<ProfileDto>> WriteAsync(string? ifMatch, Func<Profile, HashSet<Guid>, Task> change, CancellationToken ct)
    {
        RequireAccount(currentUser);
        if (string.IsNullOrWhiteSpace(ifMatch)) throw new IfMatchRequiredException();
        if (!ETag.TryParse(ifMatch, out var expected)) throw new StaleETagException(StaleMessage);
        var p = await profiles.EnsureAsync(ct);
        if (!p.RowVersion.AsSpan().SequenceEqual(expected)) throw new StaleETagException(StaleMessage);

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var pruned = new HashSet<Guid>();
        await change(p, pruned);
        p.UpdatedAt = UtcNow > p.UpdatedAt ? UtcNow : p.UpdatedAt.AddTicks(1); // always a change, so the row version moves
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { throw new StaleETagException(StaleMessage); }

        // A skill that only came from a job or project goes when its last use goes; one the person entered never does.
        if (pruned.Count > 0)
        {
            var orphans = await db.ProfileSkills.Where(s => s.ProfileId == p.Id && pruned.Contains(s.Id)
                    && (s.Source == SkillSources.Experience || s.Source == SkillSources.Project)
                    && !db.ProfileExperienceSkills.Any(l => l.ProfileSkillId == s.Id) && !db.ProfileProjectSkills.Any(l => l.ProfileSkillId == s.Id))
                .ToListAsync(ct);
            if (orphans.Count > 0)
            {
                db.ProfileSkills.RemoveRange(orphans);
                await db.SaveChangesAsync(ct);
            }
        }
        await tx.CommitAsync(ct);
        db.ChangeTracker.Clear();
        return await profiles.GetAsync(ct);
    }

    private async Task ReorderAsync<T>(DbSet<T> set, Profile p, ReorderRequest? request, CancellationToken ct) where T : class, IProfileRecord
    {
        var ids = request?.Ids ?? throw ValidationFailedException.For("ids", "Send the ids in the order you want.");
        var rows = await set.Where(x => x.ProfileId == p.Id).ToListAsync(ct);
        if (ids.Count != rows.Count || ids.Distinct().Count() != ids.Count || rows.Any(r => !ids.Contains(r.Id)))
            throw ValidationFailedException.For("ids", "Send every item exactly once.");
        for (var i = 0; i < ids.Count; i++) rows.Single(r => r.Id == ids[i]).Position = i;
    }

    private static async Task<int> NextPositionAsync<T>(DbSet<T> set, Profile p, CancellationToken ct) where T : class, IProfileRecord
    {
        // Rows added earlier in the same save are not in the database yet, so they count too: each new one gets its own place.
        var saved = await set.Where(x => x.ProfileId == p.Id).Select(x => (int?)x.Position).MaxAsync(ct) ?? -1;
        var pending = set.Local.Where(x => x.ProfileId == p.Id).Select(x => x.Position).DefaultIfEmpty(-1).Max();
        return Math.Max(saved, pending) + 1;
    }

    /// <summary>What the person calls the records at a path, for "You can keep at most 50 jobs".</summary>
    internal static string Noun(string path) => path switch { "experience" => "jobs", "projects" => "projects", "education" => "education entries", "certifications" => "certifications", _ => "of these" };

    private static async Task RequireRoomAsync<T>(DbSet<T> set, Profile p, int max, string path, CancellationToken ct) where T : class, IProfileRecord
    {
        if (await set.CountAsync(x => x.ProfileId == p.Id, ct) >= max) throw ValidationFailedException.For(path, $"You can keep at most {max} {Noun(path)}. Delete one you no longer need to add another.");
    }

    internal static T Body<T>(T? request) where T : class => request ?? throw ValidationFailedException.For("body", "Send the details to save.");

    internal static T Valid<T>((T Clean, ValidationErrors Errors) result) =>
        result.Errors.IsValid ? result.Clean : throw new ValidationFailedException(result.Errors.ToDictionary());
}
