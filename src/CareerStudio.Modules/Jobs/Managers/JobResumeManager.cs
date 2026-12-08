using CareerStudio.Modules.Exports.Managers;
using CareerStudio.Modules.Jobs.DataObjects;
using CareerStudio.Modules.Profiles.Managers;
using CareerStudio.Modules.Resumes.DataObjects;
using CareerStudio.Modules.Resumes.Managers;
using CareerStudio.Modules.Identity.Managers;
using CareerStudio.Modules.Shared;
using CareerStudio.Modules.Shared.Persistence;
using Microsoft.EntityFrameworkCore;

namespace CareerStudio.Modules.Jobs.Managers;

/// <summary>
/// Lets one position be tailored from a resume uploaded for it, instead of from the profile's base resume.
/// The upload is read the same way as on the profile (so it needs the AI reader for the work history), saved
/// as a resume of its own with the file kept beside it, and tied to this position only: the profile and its
/// base resume are not changed.
/// </summary>
public sealed class JobResumeManager(
    ICareerStudioDb db,
    ICurrentUser currentUser,
    PositionManager positions,
    ResumeImportManager import,
    ResumeManager resumes,
    SourceFileManager sourceFiles,
    TimeProvider clock)
{
    private IQueryable<Position> Owned => db.Positions.Where(p => p.UserId == currentUser.UserId);

    public async Task<PositionDto> UploadAsync(Guid positionId, byte[] content, string? fileName, CancellationToken ct)
    {
        var position = await Owned.FirstOrDefaultAsync(p => p.Id == positionId, ct) ?? throw new NotFoundException("Position");
        // A file that is already kept with one of this person's resumes has been read before: what was read then is
        // used again, so the same resume uploaded for another job costs no AI call.
        var known = await AlreadyReadAsync(content, ct);
        if (known is null && !import.Options.AiEnabled)
            throw new AiUnavailableException("Reading the work history from a resume needs the AI reader, which is not set up.");

        var read = known ?? (await import.ReadAsync(content, ct)).Resume;
        if (read is null || read.Sections.All(s => s.Entries.All(e => e.IsBlank())))
            throw new StateConflictException("resume_unreadable", "The work history in this file could not be read, so it cannot be used for this job. Try again, or use a Word version of the resume.");

        var name = $"{position.Title} – uploaded resume";
        if (name.Length > ResumeManager.MaxNameLength) name = name[..ResumeManager.MaxNameLength].TrimEnd();
        var created = await resumes.CreateAsync(new CreateResumeRequest(name, position.Title, null, read, null), idempotencyKey: null, ct);

        // The file is kept so tailored copies have its formatting. If it cannot be matched to what was read,
        // the resume is still used; its downloads then have the standard layout.
        try { await sourceFiles.AttachAsync(created.Value.Id, content, fileName, ct); }
        catch (AppException) { }

        await SetAsync(position, created.Value.Id, ct);
        return await positions.GetAsync(position.Id, ct);
    }

    /// <summary>The content of the caller's resume whose kept file is exactly these bytes and still matches it, if there is one.</summary>
    private async Task<Resumes.BusinessObjects.ResumeContent?> AlreadyReadAsync(byte[] content, CancellationToken ct)
    {
        var length = content.Length;
        var candidates = await db.ResumeSourceFiles.AsNoTracking()
            .Where(f => f.Content.Length == length && db.Resumes.Any(r => r.Id == f.ResumeId && r.UserId == currentUser.UserId && r.CurrentRevisionId == f.RevisionId))
            .OrderByDescending(f => f.CreatedAt).Select(f => new { f.ResumeId, f.Content }).Take(5).ToListAsync(ct);
        foreach (var candidate in candidates)
        {
            if (!candidate.Content.AsSpan().SequenceEqual(content)) continue;
            try { return (await resumes.GetAsync(candidate.ResumeId, ct)).Value.Content; }
            catch (NotFoundException) { }
        }
        return null;
    }

    /// <summary>Goes back to the profile's base resume. The uploaded resume stays in the library.</summary>
    public async Task<PositionDto> ClearAsync(Guid positionId, CancellationToken ct)
    {
        var position = await Owned.FirstOrDefaultAsync(p => p.Id == positionId, ct) ?? throw new NotFoundException("Position");
        await SetAsync(position, null, ct);
        return await positions.GetAsync(position.Id, ct);
    }

    /// <summary>Sets how many pages the tailored resume should be; null means as many as the resume it is tailored from.</summary>
    public async Task<PositionDto> SetPageTargetAsync(Guid positionId, int? pages, CancellationToken ct)
    {
        if (pages is < 1 or > Exports.BusinessObjects.PageFit.MaxPages) throw ValidationFailedException.For("pages", "Choose 1, 2 or 3 pages.");
        var position = await Owned.FirstOrDefaultAsync(p => p.Id == positionId, ct) ?? throw new NotFoundException("Position");
        position.PageTarget = pages;
        await SetAsync(position, position.BaseResumeId, ct);
        return await positions.GetAsync(position.Id, ct);
    }

    /// <summary>Replaces the positions the person has added for this job. They are their own facts; nothing here is generated.</summary>
    public async Task<PositionDto> SetExperiencesAsync(Guid positionId, SetExperiencesRequest request, CancellationToken ct)
    {
        var experiences = BusinessObjects.JobExperiences.Validate(request.Experiences);
        var position = await Owned.FirstOrDefaultAsync(p => p.Id == positionId, ct) ?? throw new NotFoundException("Position");
        position.ExtraExperienceJson = BusinessObjects.JobExperiences.Write(experiences);
        position.ExperienceChangedAt = clock.GetUtcNow().UtcDateTime;
        await SetAsync(position, position.BaseResumeId, ct);
        return await positions.GetAsync(position.Id, ct);
    }

    private async Task SetAsync(Position position, Guid? resumeId, CancellationToken ct)
    {
        position.BaseResumeId = resumeId;
        position.UpdatedAt = clock.GetUtcNow().UtcDateTime;
        // Changes proposed against the other resume no longer apply.
        var waiting = await db.PositionTailorings.Where(t => t.PositionId == position.Id && t.Status == TailoringStatus.Proposed).ToListAsync(ct);
        foreach (var old in waiting) old.Status = TailoringStatus.Discarded;
        await db.SaveChangesAsync(ct);
    }
}
