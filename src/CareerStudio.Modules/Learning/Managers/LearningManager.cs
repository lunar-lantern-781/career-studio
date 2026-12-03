using System.Text.RegularExpressions;
using CareerStudio.Modules.Identity.Managers;
using CareerStudio.Modules.Learning.DataObjects;
using CareerStudio.Modules.Shared;
using CareerStudio.Modules.Shared.Persistence;
using Microsoft.EntityFrameworkCore;

namespace CareerStudio.Modules.Learning.Managers;

/// <summary>
/// A person's progress through the Learning Studio's lessons, kept with their account so it follows them from
/// one device to another (ADR 0030). Progress only moves forward: re-reading an earlier step does not undo it.
/// Accounts only, like the Learn pages themselves.
/// </summary>
public sealed partial class LearningManager(CareerStudioDbContext db, ICurrentUser currentUser, TimeProvider clock)
{
    [GeneratedRegex("^[a-z0-9]+(-[a-z0-9]+)*$")]
    private static partial Regex Slug();

    public async Task<IReadOnlyList<LessonProgressDto>> ListAsync(CancellationToken ct)
    {
        RequireAccount();
        var rows = await db.Set<LessonProgress>().AsNoTracking().Where(p => p.UserId == currentUser.UserId).OrderBy(p => p.LessonSlug).ToListAsync(ct);
        return rows.Select(ToDto).ToList();
    }

    public async Task<LessonProgressDto> ReachAsync(string? lesson, SaveLessonProgressRequest? request, CancellationToken ct)
    {
        RequireAccount();
        var slug = (lesson ?? "").Trim();
        var errors = new Dictionary<string, string[]>();
        if (slug.Length is 0 or > LearningLimits.MaxSlug || !Slug().IsMatch(slug)) errors["lesson"] = ["That is not the name of a lesson."];
        if (request?.Step is not (>= 1 and <= LearningLimits.MaxStep)) errors["step"] = [$"Give a step from 1 to {LearningLimits.MaxStep}."];
        if (errors.Count > 0) throw new ValidationFailedException(errors);

        var row = await db.Set<LessonProgress>().FirstOrDefaultAsync(p => p.UserId == currentUser.UserId && p.LessonSlug == slug, ct);
        if (row is null)
        {
            if (await db.Set<LessonProgress>().CountAsync(p => p.UserId == currentUser.UserId, ct) >= LearningLimits.MaxLessons)
                throw ValidationFailedException.For("lesson", "No more lessons can be recorded for this account.");
            db.Set<LessonProgress>().Add(row = new LessonProgress { UserId = currentUser.UserId, LessonSlug = slug });
        }
        var (step, done) = (Math.Max(row.Step, request!.Step!.Value), row.Done || request.Done == true);
        if (step != row.Step || done != row.Done || row.UpdatedAt == default)
        {
            (row.Step, row.Done, row.UpdatedAt) = (step, done, clock.GetUtcNow().UtcDateTime);
            try
            {
                await db.SaveChangesAsync(ct);
            }
            catch (DbUpdateException)
            {
                // Two tabs recording the same lesson for the first time at once: the other one's row is there now.
                db.ChangeTracker.Clear();
                row = await db.Set<LessonProgress>().AsNoTracking().FirstAsync(p => p.UserId == currentUser.UserId && p.LessonSlug == slug, ct);
            }
        }
        return ToDto(row);
    }

    /// <summary>Forgets all of this person's progress, so the course can be taken again from the start.</summary>
    public async Task ResetAsync(CancellationToken ct)
    {
        RequireAccount();
        await db.Set<LessonProgress>().Where(p => p.UserId == currentUser.UserId).ExecuteDeleteAsync(ct);
    }

    private void RequireAccount()
    {
        if (currentUser.IsGuest) throw new AccountException(403, "account_required", "Create an account to use the lessons: it is free.");
    }

    private static LessonProgressDto ToDto(LessonProgress p) => new(p.LessonSlug, p.Step, p.Done, DateTime.SpecifyKind(p.UpdatedAt, DateTimeKind.Utc));
}
