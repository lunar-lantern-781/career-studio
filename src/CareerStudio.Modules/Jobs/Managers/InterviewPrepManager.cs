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
    BasicJobAnalyzer basic, RelatedSkills related, TimeProvider clock, ILogger<InterviewPrepManager> logger, CareerStudioDbContext counts)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private sealed record Stored(CheckedPrep Prep, string Method, string? Model, DateTime CreatedAt, IReadOnlyList<string> Warnings);

    /// <summary>The preparation kept for a position, or null when none has been made.</summary>
    public async Task<InterviewPrepDto?> GetAsync(Guid positionId, CancellationToken ct)
    {
        var json = await db.Positions.AsNoTracking().Where(p => p.Id == positionId && p.UserId == currentUser.UserId).Select(p => new { p.PrepJson }).FirstOrDefaultAsync(ct)
            ?? throw new NotFoundException("That job");
        return json.PrepJson is null ? null : ToDto(JsonSerializer.Deserialize<Stored>(json.PrepJson, Json));
    }

    /// <summary>Makes the preparation for a position from the profile as it is now, and keeps it in place of any earlier one.</summary>
    public async Task<InterviewPrepDto> PrepareAsync(Guid positionId, CancellationToken ct)
    {
        var position = await db.Positions.FirstOrDefaultAsync(p => p.Id == positionId && p.UserId == currentUser.UserId, ct) ?? throw new NotFoundException("That job");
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
                await aiBudget.RefundAsync(e, ct);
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
            var answers = earlier.Prep.Questions.Where(q => q.Answer is not null).GroupBy(q => q.Question, StringComparer.OrdinalIgnoreCase).ToDictionary(g => g.Key, g => g.First().Answer!, StringComparer.OrdinalIgnoreCase);
            prep = prep with
            {
                Topics = prep.Topics.Select(t => details.TryGetValue(related.Canonical(t.Topic), out var kept) ? t with { Detail = kept } : t).ToList(),
                Questions = prep.Questions.Select(q => answers.TryGetValue(q.Question, out var kept) ? q with { Answer = kept } : q).ToList(),
            };
        }
        if (prep.Topics.Count == 0) warnings.Add("Nothing to prepare was recognized in this description.");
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
        var position = await db.Positions.FirstOrDefaultAsync(p => p.Id == positionId && p.UserId == currentUser.UserId, ct) ?? throw new NotFoundException("That job");
        var stored = (position.PrepJson is null ? null : JsonSerializer.Deserialize<Stored>(position.PrepJson, Json))
            ?? throw new StateConflictException("no_preparation", "Prepare for the interview first; then any topic can be explained.");
        var wanted = TextSanitizer.SingleLine(request?.Topic);
        var topic = stored.Prep.Topics.FirstOrDefault(t => string.Equals(t.Topic, wanted, StringComparison.OrdinalIgnoreCase))
            ?? throw ValidationFailedException.For("topic", "That is not one of the topics in this preparation.");

        // Already explained and not asked to go deeper: what is kept is given back, and nothing is spent.
        var deeper = request!.More && topic.Detail is not null;
        if (topic.Detail is not null && !deeper) return ToDto(stored)!;
        if (deeper && topic.Detail!.Points.Count >= InterviewPrepRules.MaxTotalPoints)
            throw ValidationFailedException.For("topic", "This topic already has as many points explained as it can hold.");

        if (!model.IsConfigured) throw new AiUnavailableException("Detailed explanations are written by the AI agent, which is not set up on this copy.");
        if (await aiBudget.TryUseAsync(ct) is not null)
            throw new AccountException(429, "ai_limit_reached", $"Today's AI allowance is used up, so this cannot be explained just now. It starts again {Ai.Managers.AiBudget.ResetsIn(clock.GetUtcNow())}.");

        var seniority = await db.Profiles.AsNoTracking().Where(p => p.UserId == currentUser.UserId).Select(p => p.Seniority).FirstOrDefaultAsync(ct);
        PrepTopicDetailDto detail;
        try
        {
            var already = deeper ? topic.Detail!.Points.Select(p => p.Point).ToList() : null;
            var raw = await TopicExplainAgent.RunAsync(model, position.Title, position.Description, topic, seniority, TopicExplainRules.LevelWords(topic.Status), ct, already);
            // Going deeper, the headings are the writer's own: the topic's listed points are already explained.
            detail = TopicExplainRules.Enforce(raw, deeper ? topic with { WhatToKnow = [] } : topic, model.ModelFor(AiTasks.InterviewPrep), clock.GetUtcNow().UtcDateTime);
            if (deeper)
            {
                var had = topic.Detail!.Points.Select(p => p.Point).ToHashSet(StringComparer.OrdinalIgnoreCase);
                var added = detail.Points.Where(p => had.Add(p.Point)).Take(InterviewPrepRules.MaxTotalPoints - topic.Detail.Points.Count).ToList();
                if (added.Count == 0) throw new AiProviderException("Nothing new was added.");
                detail = topic.Detail with { Points = [.. topic.Detail.Points, .. added], Mistakes = topic.Detail.Mistakes.Concat(detail.Mistakes).Distinct(StringComparer.OrdinalIgnoreCase).Take(TopicExplainRules.MaxMistakes * 2).ToList() };
            }
        }
        catch (AiProviderException e)
        {
            await aiBudget.RefundAsync(e, ct);
            logger.LogWarning("Topic explanation failed: {Reason}", e.Message);
            throw new AiUnavailableException("The explanation could not be written just now. Try again in a moment." + (e.NotCharged ? " It was not counted against your allowance." : ""));
        }

        stored = stored with { Prep = stored.Prep with { Topics = stored.Prep.Topics.Select(t => ReferenceEquals(t, topic) ? t with { Detail = detail } : t).ToList() } };
        position.PrepJson = JsonSerializer.Serialize(stored, Json);
        await db.SaveChangesAsync(ct);
        return ToDto(stored)!;
    }

    /// <summary>
    /// Adds further questions or further topics to the kept preparation, when the person asks for more. AI only.
    /// What comes back passes the same checks as the first run; anything already there is left out.
    /// </summary>
    public async Task<InterviewPrepDto> MoreAsync(Guid positionId, MorePrepRequest? request, CancellationToken ct)
    {
        var position = await db.Positions.FirstOrDefaultAsync(p => p.Id == positionId && p.UserId == currentUser.UserId, ct) ?? throw new NotFoundException("That job");
        var stored = (position.PrepJson is null ? null : JsonSerializer.Deserialize<Stored>(position.PrepJson, Json))
            ?? throw new StateConflictException("no_preparation", "Prepare for the interview first; then you can ask for more.");
        var what = request?.What?.Trim().ToLowerInvariant();
        if (what is not (PrepMoreAgent.Questions or PrepMoreAgent.Topics)) throw ValidationFailedException.For("what", "Ask for more questions or more topics.");
        var kind = request!.Kind?.Trim().ToLowerInvariant();
        if (string.IsNullOrEmpty(kind)) kind = null;
        if (kind is not null && (what != PrepMoreAgent.Questions || !InterviewPrepRules.Kinds.Contains(kind))) throw ValidationFailedException.For("kind", "Choose a kind of question from the list.");
        var prep = stored.Prep;
        var (count, most) = what == PrepMoreAgent.Questions ? (prep.Questions.Count, InterviewPrepRules.MaxTotalQuestions) : (prep.Topics.Count, InterviewPrepRules.MaxTotalTopics);
        if (count >= most) throw ValidationFailedException.For("what", $"This preparation already has {most} {what}, which is as many as it can hold.");

        var profile = await db.Profiles.AsNoTracking().Include(p => p.Skills).FirstOrDefaultAsync(p => p.UserId == currentUser.UserId, ct);
        var facts = new PrepFacts(profile?.CurrentTitle, profile?.TargetRole, profile?.Seniority,
            (profile?.Skills ?? []).OrderBy(s => s.Position).Select(s => new AgentProfileSkill(s.Name, s.Kind, s.Level, s.Years, s.IsTopStrength)).ToList(),
            await replies.WorkForAsync(position, ct));

        if (!model.IsConfigured) throw new AiUnavailableException("More is written by the AI agent, which is not set up on this copy.");
        if (await aiBudget.TryUseAsync(ct) is not null)
            throw new AccountException(429, "ai_limit_reached", $"Today's AI allowance is used up, so no more can be added just now. It starts again {Ai.Managers.AiBudget.ResetsIn(clock.GetUtcNow())}.");
        try
        {
            var raw = await PrepMoreAgent.RunAsync(model, what, kind, facts, prep, position.Title, position.ClientName, position.Description, ct);
            if (what == PrepMoreAgent.Topics)
            {
                var have = prep.Topics.Select(t => related.Canonical(t.Topic)).ToHashSet(StringComparer.Ordinal);
                var added = InterviewPrepRules.Enforce(new RawPrep(null, [], raw.Topics, [], []), facts, position.Description, related).Topics
                    .Where(t => have.Add(related.Canonical(t.Topic))).Take(most - count).ToList();
                if (added.Count == 0) throw new AiProviderException("Nothing new was added.");
                prep = prep with { Topics = [.. prep.Topics, .. added] };
            }
            else
            {
                // The topics already kept go through with the new questions, only so that each question can be tied to one.
                var known = prep.Topics.Select(t => new RawPrepTopic(t.Topic, t.Priority, t.ProfileSkill, t.WhatToKnow, t.Evidence)).ToList();
                var have = prep.Questions.Select(q => q.Question).ToHashSet(StringComparer.OrdinalIgnoreCase);
                var added = InterviewPrepRules.Enforce(new RawPrep(null, [], known, raw.Questions, []), facts, position.Description, related, InterviewPrepRules.MaxTotalTopics).Questions
                    .Where(q => (kind is null || q.Kind == kind) && have.Add(q.Question)).Take(most - count).ToList();
                if (added.Count == 0) throw new AiProviderException("Nothing new was added.");
                prep = prep with { Questions = [.. prep.Questions, .. added] };
            }
        }
        catch (AiProviderException e)
        {
            await aiBudget.RefundAsync(e, ct);
            logger.LogWarning("More preparation failed: {Reason}", e.Message);
            throw new AiUnavailableException("Nothing more could be added just now. Try again in a moment." + (e.NotCharged ? " It was not counted against your allowance." : ""));
        }

        stored = stored with { Prep = prep };
        position.PrepJson = JsonSerializer.Serialize(stored, Json);
        await db.SaveChangesAsync(ct);
        return ToDto(stored)!;
    }

    /// <summary>
    /// Writes a full answer to one question of the kept preparation and keeps it with the question. AI only.
    /// A behavioural question is answered from the person's own resume; any other from the subject alone.
    /// </summary>
    public async Task<InterviewPrepDto> AnswerAsync(Guid positionId, AnswerQuestionRequest? request, CancellationToken ct)
    {
        var position = await db.Positions.FirstOrDefaultAsync(p => p.Id == positionId && p.UserId == currentUser.UserId, ct) ?? throw new NotFoundException("That job");
        var stored = (position.PrepJson is null ? null : JsonSerializer.Deserialize<Stored>(position.PrepJson, Json))
            ?? throw new StateConflictException("no_preparation", "Prepare for the interview first; then any question can be answered.");
        var wanted = TextSanitizer.SingleLine(request?.Question);
        var question = stored.Prep.Questions.FirstOrDefault(q => string.Equals(q.Question, wanted, StringComparison.OrdinalIgnoreCase))
            ?? throw ValidationFailedException.For("question", "That is not one of the questions in this preparation.");

        if (!model.IsConfigured) throw new AiUnavailableException("Full answers are written by the AI agent, which is not set up on this copy.");
        if (await aiBudget.TryUseAsync(ct) is not null)
            throw new AccountException(429, "ai_limit_reached", $"Today's AI allowance is used up, so this cannot be answered just now. It starts again {Ai.Managers.AiBudget.ResetsIn(clock.GetUtcNow())}.");

        var seniority = await db.Profiles.AsNoTracking().Where(p => p.UserId == currentUser.UserId).Select(p => p.Seniority).FirstOrDefaultAsync(ct);
        var topic = stored.Prep.Topics.FirstOrDefault(t => string.Equals(t.Topic, question.Topic, StringComparison.OrdinalIgnoreCase));
        // Only a question about the person's own past is given their work; the others have no need of it.
        var work = question.Kind == QuestionAnswerAgent.Behavioral ? await replies.WorkForAsync(position, ct) : [];
        PrepAnswerDto answer;
        try
        {
            var raw = await QuestionAnswerAgent.RunAsync(model, position.Title, position.Description, question, seniority, topic is null ? null : TopicExplainRules.LevelWords(topic.Status), work, ct);
            answer = QuestionAnswerRules.Enforce(raw, question, model.ModelFor(AiTasks.InterviewPrep), clock.GetUtcNow().UtcDateTime);
        }
        catch (AiProviderException e)
        {
            await aiBudget.RefundAsync(e, ct);
            logger.LogWarning("Question answer failed: {Reason}", e.Message);
            throw new AiUnavailableException("The answer could not be written just now. Try again in a moment." + (e.NotCharged ? " It was not counted against your allowance." : ""));
        }

        stored = stored with { Prep = stored.Prep with { Questions = stored.Prep.Questions.Select(q => ReferenceEquals(q, question) ? q with { Answer = answer } : q).ToList() } };
        position.PrepJson = JsonSerializer.Serialize(stored, Json);
        await db.SaveChangesAsync(ct);
        return ToDto(stored)!;
    }

    /// <summary>How much of a preparation a visitor is shown. An account gets the rest, matched to its profile.</summary>
    public const int PreviewExpectations = 3;
    public const int PreviewTopics = 4;
    public const int PreviewQuestions = 3;
    public const int MaxTopic = 120;
    /// <summary>
    /// Previews one free try may have. It is counted apart from the free try's AI runs, so that looking at
    /// interview preparation cannot use up the runs its one tailored resume needs.
    /// </summary>
    public const int PreviewsPerVisitor = 2;

    /// <summary>
    /// A preview for someone without an account (a free try): from a job description if they have one, otherwise
    /// from a role, skill or topic. It is the start of a preparation: a few expectations, topics and questions.
    /// Nothing is matched to a profile, because they have none, and nothing is kept. One use of the free try's
    /// small AI allowance; without AI, a job description still gives the skills it names.
    /// </summary>
    public async Task<PrepPreviewDto> PreviewAsync(PrepPreviewRequest? request, CancellationToken ct)
    {
        var description = TextSanitizer.MultiLine(request?.Description).Trim();
        var topic = TextSanitizer.SingleLine(request?.Topic);
        var errors = new Dictionary<string, string[]>();
        if (description.Length == 0 && topic.Length < 2) errors["topic"] = ["Paste a job description, or say the role, skill or topic you are preparing for."];
        if (description.Length is > 0 and < PositionLimits.MinDescription) errors["description"] = [$"That is too short to be a job description. Paste at least {PositionLimits.MinDescription} characters, or leave it empty."];
        if (description.Length > PositionLimits.MaxDescription) errors["description"] = [$"Paste at most {PositionLimits.MaxDescription:N0} characters."];
        if (topic.Length > MaxTopic) errors["topic"] = [$"Keep this to {MaxTopic} characters. It is now {topic.Length}."];
        if (errors.Count > 0) throw new ValidationFailedException(errors);

        var fromDescription = description.Length > 0;
        var nobody = new PrepFacts(null, null, null, [], []);
        var title = topic.Length > 0 ? topic : "Not given";
        // With no description, the topic stands in for one. It is the person's own words, and is data like any description.
        var text = fromDescription ? description
            : $"No job description was given. The person is preparing for interviews about: {topic}. Work from what interviews on this usually ask.";

        const string account = "Create an account for more: it is free, and prepares you against your own profile.";
        // A free try's previews are counted (in the small table of counters the job search uses, under a name of their own).
        JobSearchUse? previews = null;
        if (currentUser.IsGuest)
        {
            var scope = currentUser.UserId.ToString("N");
            previews = await counts.Set<JobSearchUse>().FirstOrDefaultAsync(u => u.Scope == scope && u.Period == "prep", ct);
            if (previews is null) counts.Set<JobSearchUse>().Add(previews = new JobSearchUse { Scope = scope, Period = "prep" });
            if (previews.Count >= PreviewsPerVisitor)
                throw new AccountException(429, "preview_limit_reached", $"That is all the interview preparation a free try has. {account}");
        }

        RawPrep? raw = null;
        var method = PositionManager.MethodBasic;
        if (model.IsConfigured)
        {
            if (await aiBudget.TryUseAsync(ct) is not null)
                throw new AccountException(429, "ai_limit_reached", $"That is all the interview preparation a free try has. {account}");
            try
            {
                raw = await InterviewPrepAgent.RunAsync(model, nobody, title, null,
                    text + $"\n\n[This is a short preview: return at most {PreviewExpectations} expectations, {PreviewTopics + 1} topics and {PreviewQuestions} questions, and no stories.]", ct);
                method = PositionManager.MethodAi;
            }
            catch (AiProviderException e)
            {
                await aiBudget.RefundAsync(e, ct);
                logger.LogWarning("Interview preparation preview failed: {Reason}", e.Message);
            }
        }
        if (raw is null)
        {
            // Without AI a description still names skills; a bare topic has nothing to read.
            if (!fromDescription) throw new AiUnavailableException("Interview preparation from a topic is not available just now. Paste a job description, or try again in a moment.");
            raw = InterviewPrepRules.Basic(JobAnalysisRules.Enforce(basic.Analyze(description, [], related), [], description, related).Requirements);
        }

        var prep = InterviewPrepRules.Enforce(raw, nobody, fromDescription ? description : "", related);
        if (previews is not null)
        {
            previews.Count++;
            await counts.SaveChangesAsync(ct);
        }
        return new PrepPreviewDto(prep.RoleFocus,
            prep.Expectations.Take(PreviewExpectations).ToList(),
            // In the order they came: most important first. With no profile, "to learn" says nothing, so it is left out.
            prep.Topics.OrderBy(t => Array.IndexOf(InterviewPrepRules.Priorities, t.Priority)).Take(PreviewTopics).Select(t => new PrepPreviewTopicDto(t.Topic, t.Priority, t.WhatToKnow)).ToList(),
            prep.Questions.Take(PreviewQuestions).Select(q => new PrepPreviewQuestionDto(q.Question, q.Kind, q.GoodAnswer)).ToList(),
            fromDescription, method);
    }

    private static InterviewPrepDto? ToDto(Stored? s) => s is null ? null
        : new InterviewPrepDto(s.Prep.RoleFocus, s.Prep.Expectations, s.Prep.Topics, s.Prep.Questions, s.Prep.Stories, s.Method, s.Model, DateTime.SpecifyKind(s.CreatedAt, DateTimeKind.Utc), s.Warnings);
}
