using System.Text.Json;
using CareerStudio.Modules.Ai.ExternalServices;
using CareerStudio.Modules.Identity.Managers;
using CareerStudio.Modules.Jobs.BusinessObjects;
using CareerStudio.Modules.Jobs.DataObjects;
using CareerStudio.Modules.Profiles.BusinessObjects;
using CareerStudio.Modules.Resumes.BusinessObjects;
using CareerStudio.Modules.Shared;
using CareerStudio.Modules.Shared.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace CareerStudio.Modules.Jobs.Managers;

/// <summary>
/// Preparation for the interview for one position (ADR 0033): what the role is really asking for, what to
/// prepare, the questions likely to be asked and which of the person's own work to have ready. Scoped to the
/// current user. The latest one is kept with the position and replaced when asked for again.
/// </summary>
public sealed class InterviewPrepManager(
    ICareerStudioDb db, ICurrentUser currentUser, IAgentModel model, Ai.Managers.AiBudget aiBudget, ReplyManager replies,
    BasicJobAnalyzer basic, RelatedSkills related, TimeProvider clock, ILogger<InterviewPrepManager> logger)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private sealed record Stored(CheckedPrep Prep, string Method, string? Model, DateTime CreatedAt, IReadOnlyList<string> Warnings);

    /// <summary>The preparation kept for a position, or null when none has been made.</summary>
    public async Task<InterviewPrepDto?> GetAsync(Guid positionId, CancellationToken ct)
    {
        var json = await db.Positions.AsNoTracking().Where(p => p.Id == positionId && p.UserId == currentUser.UserId).Select(p => new { p.PrepJson }).FirstOrDefaultAsync(ct)
            ?? throw new NotFoundException("Position");
        return json.PrepJson is null ? null : ToDto(JsonSerializer.Deserialize<Stored>(json.PrepJson, Json));
    }

    /// <summary>Makes the preparation for a position from the profile as it is now, and keeps it in place of any earlier one.</summary>
    public async Task<InterviewPrepDto> PrepareAsync(Guid positionId, CancellationToken ct)
    {
        var position = await db.Positions.FirstOrDefaultAsync(p => p.Id == positionId && p.UserId == currentUser.UserId, ct) ?? throw new NotFoundException("Position");
        var profile = await db.Profiles.AsNoTracking().Include(p => p.Skills).FirstOrDefaultAsync(p => p.UserId == currentUser.UserId, ct);
        var skills = (profile?.Skills ?? []).OrderBy(s => s.Position).ToList();
        if (skills.Count == 0)
            throw new StateConflictException("profile_empty", "Add your skills to your profile first, so the preparation can say what you already know and what you still need.");

        var facts = new PrepFacts(profile!.CurrentTitle, profile.TargetRole, profile.Seniority,
            skills.Select(s => new AgentProfileSkill(s.Name, s.Kind, s.Level, s.Years, s.IsTopStrength)).ToList(),
            await replies.WorkForAsync(position, ct));

        var warnings = new List<string>();
        var method = PositionManager.MethodBasic;
        string? modelName = null;
        RawPrep? raw = null;
        if (model.IsConfigured && await aiBudget.AllowAsync(warnings, ct))
        {
            try
            {
                raw = await InterviewPrepAgent.RunAsync(model, facts, position.Title, position.ClientName, position.Description, ct);
                method = PositionManager.MethodAi;
                modelName = model.ModelFor(AiTasks.InterviewPrep);
            }
            catch (AiProviderException e)
            {
                await aiBudget.RefundAsync(ct);
                // Our own message only: nothing from the job or the person is logged.
                logger.LogWarning("Interview preparation agent failed, using the basic list instead: {Reason}", e.Message);
                warnings.Add("The AI agent was not available.");
            }
        }
        if (raw is null)
        {
            // The skills the description names, compared with the profile: what a job analysis without AI finds.
            var found = JobAnalysisRules.Enforce(basic.Analyze(position.Description, skills.Select(s => (s.Name, s.IsTopStrength)).ToList(), related), skills.Select(s => s.Name).ToList(), position.Description, related);
            raw = InterviewPrepRules.Basic(found.Requirements);
            warnings.Add("This is the basic list: the skills the description names, compared with your profile. It cannot say what the role is really about or what you are likely to be asked.");
        }

        var prep = InterviewPrepRules.Enforce(raw, facts, position.Description, related);
        // Explanations already written for a topic that is still there are kept: they were paid for.
        if (position.PrepJson is not null && JsonSerializer.Deserialize<Stored>(position.PrepJson, Json) is { } earlier)
        {
            var details = earlier.Prep.Topics.Where(t => t.Detail is not null).ToDictionary(t => related.Canonical(t.Topic), t => t.Detail!, StringComparer.Ordinal);
            prep = prep with { Topics = prep.Topics.Select(t => details.TryGetValue(related.Canonical(t.Topic), out var kept) ? t with { Detail = kept } : t).ToList() };
        }
        if (prep.Topics.Count == 0) warnings.Add("Nothing to prepare was recognised in this description.");
        var stored = new Stored(prep, method, modelName, clock.GetUtcNow().UtcDateTime, warnings);
        position.PrepJson = JsonSerializer.Serialize(stored, Json);
        await db.SaveChangesAsync(ct);
        return ToDto(stored)!;
    }

    /// <summary>
    /// Explains one topic of the kept preparation in depth and keeps the explanation with it. AI only: there is
    /// no basic version of an explanation, so without AI this is refused rather than faked.
    /// </summary>
    public async Task<InterviewPrepDto> ExplainAsync(Guid positionId, ExplainTopicRequest? request, CancellationToken ct)
    {
        var position = await db.Positions.FirstOrDefaultAsync(p => p.Id == positionId && p.UserId == currentUser.UserId, ct) ?? throw new NotFoundException("Position");
        var stored = (position.PrepJson is null ? null : JsonSerializer.Deserialize<Stored>(position.PrepJson, Json))
            ?? throw new StateConflictException("no_preparation", "Prepare for the interview first; then any topic can be explained.");
        var wanted = TextSanitizer.SingleLine(request?.Topic);
        var topic = stored.Prep.Topics.FirstOrDefault(t => string.Equals(t.Topic, wanted, StringComparison.OrdinalIgnoreCase))
            ?? throw ValidationFailedException.For("topic", "That is not one of the topics in this preparation.");

        if (!model.IsConfigured) throw new AiUnavailableException("Detailed explanations are written by the AI agent, which is not set up on this copy.");
        if (await aiBudget.TryUseAsync(ct) is not null)
            throw new AccountException(429, "ai_limit_reached", "Today's AI allowance is used up, so this cannot be explained just now. It starts again at midnight UTC.");

        var seniority = await db.Profiles.AsNoTracking().Where(p => p.UserId == currentUser.UserId).Select(p => p.Seniority).FirstOrDefaultAsync(ct);
        PrepTopicDetailDto detail;
        try
        {
            var raw = await TopicExplainAgent.RunAsync(model, position.Title, position.Description, topic, seniority, TopicExplainRules.LevelWords(topic.Status), ct);
            detail = TopicExplainRules.Enforce(raw, topic, model.ModelFor(AiTasks.InterviewPrep), clock.GetUtcNow().UtcDateTime);
        }
        catch (AiProviderException e)
        {
            await aiBudget.RefundAsync(ct);
            logger.LogWarning("Topic explanation failed: {Reason}", e.Message);
            throw new AiUnavailableException("The explanation could not be written just now. Try again in a moment; it was not counted against your allowance.");
        }

        stored = stored with { Prep = stored.Prep with { Topics = stored.Prep.Topics.Select(t => ReferenceEquals(t, topic) ? t with { Detail = detail } : t).ToList() } };
        position.PrepJson = JsonSerializer.Serialize(stored, Json);
        await db.SaveChangesAsync(ct);
        return ToDto(stored)!;
    }

    private static InterviewPrepDto? ToDto(Stored? s) => s is null ? null
        : new InterviewPrepDto(s.Prep.RoleFocus, s.Prep.Expectations, s.Prep.Topics, s.Prep.Questions, s.Prep.Stories, s.Method, s.Model, DateTime.SpecifyKind(s.CreatedAt, DateTimeKind.Utc), s.Warnings);
}
