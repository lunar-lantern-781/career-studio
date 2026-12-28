using System.Text.Json.Nodes;
using CareerStudio.Modules.Ai.ExternalServices;
using CareerStudio.Modules.Ai.Managers;
using CareerStudio.Modules.Identity.Managers;
using CareerStudio.Modules.Learning.BusinessObjects;
using CareerStudio.Modules.Learning.DataObjects;
using CareerStudio.Modules.Resumes.BusinessObjects;
using CareerStudio.Modules.Shared;
using CareerStudio.Modules.Shared.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace CareerStudio.Modules.Learning.Managers;

/// <summary>
/// Lessons written by AI (ADR 0030). Only the application's owner may have one written, publish it or remove
/// it; a lesson is a draft, seen by the owner alone, until they publish it. Everyone with an account reads
/// the published ones, from storage: reading a lesson never calls AI. Writing one counts against the
/// owner's daily AI allowance like any other AI run.
/// </summary>
public sealed class LessonWriterManager(
    CareerStudioDbContext db, ICurrentUser currentUser, AccountManager accounts, IAgentModel model, AiBudget aiBudget,
    TimeProvider clock, ILogger<LessonWriterManager> logger)
{
    public const int MaxTopic = 600;
    /// <summary>Drafts waiting to be read. More than this and the owner is asked to deal with them first.</summary>
    public const int MaxDrafts = 20;

    /// <summary>Published lessons for everyone with an account; for the owner, their drafts too.</summary>
    public async Task<IReadOnlyList<GeneratedLessonDto>> ListAsync(CancellationToken ct)
    {
        RequireAccount();
        var owner = await accounts.IsOwnerAsync(currentUser.UserId, ct);
        var rows = await db.Set<GeneratedLesson>().AsNoTracking()
            .Where(l => l.Status == LessonStatus.Published || owner)
            .OrderBy(l => l.CreatedAt).ToListAsync(ct);
        return rows.Select(ToDto).ToList();
    }

    public async Task<GeneratedLessonDto> WriteAsync(WriteLessonRequest? request, CancellationToken ct)
    {
        await RequireOwnerAsync(ct);
        var course = (request?.Course ?? "").Trim();
        var module = (request?.Module ?? "").Trim();
        var courseTitle = TextSanitizer.SingleLine(request?.CourseTitle);
        var moduleTitle = TextSanitizer.SingleLine(request?.ModuleTitle);
        var topic = TextSanitizer.MultiLine(request?.Topic);
        var kind = (request?.Kind ?? "").Trim().ToLowerInvariant();
        var errors = new Dictionary<string, string[]>();
        if (course.Length is 0 or > 40 || !LessonRules.Slug().IsMatch(course)) errors["course"] = ["Choose a course."];
        if (module.Length is 0 or > 40 || !LessonRules.Slug().IsMatch(module)) errors["module"] = ["Choose a module."];
        if (courseTitle.Length is 0 or > 80 || moduleTitle.Length is 0 or > 80) errors["module"] = ["Choose a course and a module."];
        if (kind is not (LessonWriterAgent.KindCode or LessonWriterAgent.KindSystem)) errors["kind"] = ["Choose the kind of lesson."];
        if (topic.Length < 10) errors["topic"] = ["Say what the lesson should teach, in a sentence or two."];
        else if (topic.Length > MaxTopic) errors["topic"] = [$"Keep this to {MaxTopic} characters. It is now {topic.Length}."];
        if (errors.Count > 0) throw new ValidationFailedException(errors);

        if (!model.IsConfigured) throw new AiUnavailableException("Lessons are written by the AI agent, which is not set up on this copy.");
        if (await db.Set<GeneratedLesson>().CountAsync(l => l.Status == LessonStatus.Draft, ct) >= MaxDrafts)
            throw new StateConflictException("too_many_drafts", "There are many drafts waiting. Publish or remove some before writing more.");
        if (await aiBudget.TryUseAsync(ct) is { } refused) throw new AccountException(429, "ai_limit_reached", refused);

        var existing = (request!.Existing ?? []).Where(e => e is not null).Take(200).ToList();
        var titles = existing.Select(e => TextSanitizer.SingleLine(e!.Title)).Where(t => t.Length is > 0 and <= 120).ToList();
        titles.AddRange(await db.Set<GeneratedLesson>().AsNoTracking().Where(l => l.CourseKey == course).Select(l => l.Title).ToListAsync(ct));

        var taken = existing.Select(e => e!.Slug ?? "").Concat(await db.Set<GeneratedLesson>().AsNoTracking().Select(l => l.Slug).ToListAsync(ct)).ToHashSet(StringComparer.Ordinal);
        var known = titles.Distinct().Take(60).ToList();

        // Up to two tries: an answer that fails the checks is sent back once with what was wrong. Small slips (a
        // name a few letters too long) are common and cheap to fix; a lesson that is still unfit is not kept.
        JsonObject? lesson = null;
        IReadOnlyList<string> problems = [];
        var (slug, title) = ("", "");
        string? correction = null;
        for (var attempt = 1; attempt <= 2; attempt++)
        {
            JsonNode? raw;
            try
            {
                raw = (await LessonWriterAgent.RunAsync(model, kind, courseTitle, moduleTitle, topic, known, ct, correction)).Lesson;
            }
            catch (AiProviderException e)
            {
                await aiBudget.RefundAsync(e, ct);
                logger.LogWarning("Lesson writing failed: {Reason}", e.Message);
                throw new AiUnavailableException("The lesson could not be written just now. Try again in a moment.");
            }

            // A name of its own: from the title, the course in front, and a number when that is taken.
            title = TextSanitizer.SingleLine(raw is JsonObject && raw["title"] is JsonValue t && t.TryGetValue<string>(out var given) ? given : null);
            slug = FreeSlug(course, title, taken);
            lesson = LessonRules.Normalize(raw, slug, module);
            problems = lesson is null ? ["the answer was not a lesson"] : LessonRules.Problems(lesson);
            if (problems.Count == 0) break;
            logger.LogWarning("A written lesson failed the checks on try {Attempt}: {Problems}", attempt, string.Join(" | ", problems.Take(6)));
            correction = LessonWriterAgent.Correction(raw?.ToJsonString() ?? "", problems);
        }
        if (lesson is null || problems.Count > 0)
        {
            // Nothing unfit is stored. The run is given back: it produced nothing the owner can use.
            await aiBudget.RefundAsync(ct);
            throw new StateConflictException("lesson_unfit", $"The lesson that came back did not pass the checks ({string.Join("; ", problems.Take(3))}). Try again, or make the topic narrower.");
        }

        var row = new GeneratedLesson
        {
            Id = Guid.CreateVersion7(), Slug = slug, CourseKey = course, ModuleKey = module, Title = title.Length <= 120 ? title : title[..120],
            LessonJson = lesson.ToJsonString(), Status = LessonStatus.Draft, Model = model.ModelFor(AiTasks.LessonWriting),
            CreatedByUserId = currentUser.UserId, CreatedAt = clock.GetUtcNow().UtcDateTime,
        };
        db.Set<GeneratedLesson>().Add(row);
        await db.SaveChangesAsync(ct);
        return ToDto(row);
    }

    public async Task<GeneratedLessonDto> PublishAsync(Guid id, CancellationToken ct)
    {
        await RequireOwnerAsync(ct);
        var row = await db.Set<GeneratedLesson>().FirstOrDefaultAsync(l => l.Id == id, ct) ?? throw new NotFoundException("That lesson");
        if (row.Status != LessonStatus.Published)
        {
            (row.Status, row.PublishedAt) = (LessonStatus.Published, clock.GetUtcNow().UtcDateTime);
            await db.SaveChangesAsync(ct);
        }
        return ToDto(row);
    }

    /// <summary>Takes a published lesson back to a draft: it disappears for everyone but the owner. Progress in it is kept.</summary>
    public async Task<GeneratedLessonDto> UnpublishAsync(Guid id, CancellationToken ct)
    {
        await RequireOwnerAsync(ct);
        var row = await db.Set<GeneratedLesson>().FirstOrDefaultAsync(l => l.Id == id, ct) ?? throw new NotFoundException("That lesson");
        (row.Status, row.PublishedAt) = (LessonStatus.Draft, null);
        await db.SaveChangesAsync(ct);
        return ToDto(row);
    }

    public async Task DeleteAsync(Guid id, CancellationToken ct)
    {
        await RequireOwnerAsync(ct);
        if (await db.Set<GeneratedLesson>().Where(l => l.Id == id).ExecuteDeleteAsync(ct) == 0) throw new NotFoundException("That lesson");
    }

    public static string FreeSlug(string course, string title, IReadOnlySet<string> taken)
    {
        var words = new string(title.ToLowerInvariant().Select(c => char.IsAsciiLetterOrDigit(c) ? c : '-').ToArray())
            .Split('-', StringSplitOptions.RemoveEmptyEntries);
        var stem = $"{course}-{string.Join('-', words.Take(6))}".Trim('-');
        if (stem.Length > LearningLimits.MaxSlug - 4) stem = stem[..(LearningLimits.MaxSlug - 4)].TrimEnd('-');
        if (words.Length == 0) stem = $"{course}-lesson";
        var slug = stem;
        for (var n = 2; taken.Contains(slug); n++) slug = $"{stem}-{n}";
        return slug;
    }

    private void RequireAccount()
    {
        if (currentUser.IsGuest) throw new AccountException(403, "account_required", "Create an account to use the lessons: it is free.");
    }

    private async Task RequireOwnerAsync(CancellationToken ct)
    {
        RequireAccount();
        // Not found rather than forbidden: who the owner is, and that this exists, is not something to confirm.
        if (!await accounts.IsOwnerAsync(currentUser.UserId, ct)) throw new NotFoundException("That page");
    }

    private static GeneratedLessonDto ToDto(GeneratedLesson l) =>
        new(l.Id, l.Slug, l.CourseKey, l.ModuleKey, l.Title, l.Status, l.Model, DateTime.SpecifyKind(l.CreatedAt, DateTimeKind.Utc), JsonNode.Parse(l.LessonJson)!);
}
