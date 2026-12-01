using System.Text.Json;
using CareerStudio.Modules.Ai.ExternalServices;
using CareerStudio.Modules.Identity.Managers;
using CareerStudio.Modules.Jobs.BusinessObjects;
using CareerStudio.Modules.Jobs.DataObjects;
using CareerStudio.Modules.Profiles.BusinessObjects;
using CareerStudio.Modules.Resumes.DataObjects;
using CareerStudio.Modules.Resumes.Managers;
using CareerStudio.Modules.Shared;
using CareerStudio.Modules.Shared.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace CareerStudio.Modules.Jobs.Managers;

/// <summary>
/// Tailoring a resume to a position: propose changes against the base resume, then create a new resume from the
/// ones the person accepts. The base resume is only ever read. Everything is scoped to the current user.
/// </summary>
public sealed class TailoringManager(
    ICareerStudioDb db,
    ICurrentUser currentUser,
    ResumeManager resumes,
    Exports.Managers.SourceFileManager sourceFiles,
    IAgentModel model,
    BasicTailor basic,
    RuleBasedResumeExtractor reader,
    RelatedSkills related,
    TimeProvider clock,
    ILogger<TailoringManager> logger)
{
    public const int PastDecisionsForAgent = 20;
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private DateTime UtcNow => clock.GetUtcNow().UtcDateTime;
    private IQueryable<Position> OwnedPositions => db.Positions.Where(p => p.UserId == currentUser.UserId);

    /// <summary>The most recent proposal for a position that has not been discarded, or null.</summary>
    public async Task<TailoringDto?> LatestAsync(Guid positionId, CancellationToken ct)
    {
        if (!await OwnedPositions.AnyAsync(p => p.Id == positionId, ct)) throw new NotFoundException("Position");
        var row = await db.PositionTailorings.AsNoTracking()
            .Where(t => t.PositionId == positionId && t.Status != TailoringStatus.Discarded)
            .OrderByDescending(t => t.CreatedAt).FirstOrDefaultAsync(ct);
        return row is null ? null : await ToDtoAsync(row, [], ct);
    }

    public async Task<TailoringDto> ProposeAsync(Guid positionId, CancellationToken ct)
    {
        var position = await OwnedPositions.AsNoTracking().FirstOrDefaultAsync(p => p.Id == positionId, ct) ?? throw new NotFoundException("Position");
        var profile = await db.Profiles.AsNoTracking().Include(p => p.Skills).FirstOrDefaultAsync(p => p.UserId == currentUser.UserId, ct);
        var baseResume = await LoadBaseResumeAsync(profile?.BaseResumeId, ct);
        var skills = (profile?.Skills ?? []).OrderBy(s => s.Position).ToList();

        var warnings = new List<string>();
        var method = PositionManager.MethodBasic;
        string? modelName = null;
        IReadOnlyList<RawChange>? proposed = null;
        var extraPoints = ExtraPointsPerPosition(baseResume);

        if (model.IsConfigured)
        {
            try
            {
                var context = new TailoringContext(
                    baseResume.Content,
                    new AgentProfile(profile?.CurrentTitle, profile?.TargetRole, profile?.Seniority,
                        skills.Select(s => new AgentProfileSkill(s.Name, s.Kind, s.Level, s.Years, s.IsTopStrength)).ToList()),
                    await LatestRequirementsAsync(position.Id, ct),
                    position.ClientBriefJson is null ? null : JsonSerializer.Deserialize<ClientBrief>(position.ClientBriefJson, Json)?.Summary,
                    await PastDecisionsAsync(ct))
                { Keywords = PositionManager.Keywords(position), Notes = position.Notes, ExtraPointsPerPosition = extraPoints };
                var (agentChanges, run) = await TailoringAgent.RunAsync(model, context, position.Title, position.ClientName, position.Description, ct);
                proposed = agentChanges;
                method = PositionManager.MethodAi;
                modelName = model.ModelName;
                logger.LogInformation("Tailoring agent finished in {Turns} turns using tools {Tools}", run.Turns, string.Join(",", run.ToolsCalled));
            }
            catch (AiProviderException e)
            {
                logger.LogWarning("Tailoring agent failed, using basic tailoring instead: {Reason}", e.Message);
                warnings.Add("The AI agent was not available, so only basic tailoring was done: it reorders skills and cannot reword anything.");
            }
        }

        proposed ??= basic.Propose(baseResume.Content, position.Description, related);
        var profileSkills = skills.Select(s => s.Name).ToList();
        var result = TailoringRules.Enforce(proposed, baseResume.Content, profileSkills, reader, related, extraPoints);

        // Keyword coverage, and skills the profile lists that the job asks for and the resume leaves out.
        var terms = KeywordMatch.Terms(PositionManager.Keywords(position), await LatestRequirementsAsync(position.Id, ct), position.Description, reader, related);
        var reworded = TailoringRules.Apply(baseResume.Content, result.Changes).Content;
        var changes = result.Changes.Concat(TailoringRules.ProposeSkills(terms, reworded, profileSkills, result.Changes.Count + 1, reader, related)).ToList();
        var match = KeywordMatch.Measure(terms, baseResume.Content, TailoringRules.Apply(baseResume.Content, changes).Content, profileSkills, reader, related);

        // A newer proposal replaces any that is still waiting for a decision.
        var waiting = await db.PositionTailorings.Where(t => t.PositionId == position.Id && t.Status == TailoringStatus.Proposed).ToListAsync(ct);
        foreach (var old in waiting) old.Status = TailoringStatus.Discarded;

        var row = new PositionTailoring
        {
            Id = Guid.CreateVersion7(), PositionId = position.Id, BaseResumeId = baseResume.Id, BaseRevisionId = baseResume.RevisionId,
            Status = TailoringStatus.Proposed, Method = method, Model = modelName,
            ChangesJson = JsonSerializer.Serialize(changes, Json), DroppedCount = result.Dropped, CreatedAt = UtcNow,
            KeywordMatchJson = JsonSerializer.Serialize(match, Json),
        };
        db.PositionTailorings.Add(row);
        await db.SaveChangesAsync(ct);
        return await ToDtoAsync(row, warnings, ct);
    }

    /// <summary>Creates a new resume from the base resume with the accepted changes applied, and records every decision.</summary>
    public async Task<TailoringDto> ApplyAsync(Guid positionId, Guid tailoringId, ApplyTailoringRequest request, CancellationToken ct)
    {
        var position = await OwnedPositions.AsNoTracking().FirstOrDefaultAsync(p => p.Id == positionId, ct) ?? throw new NotFoundException("Position");
        var row = await db.PositionTailorings.FirstOrDefaultAsync(t => t.Id == tailoringId && t.PositionId == position.Id, ct)
            ?? throw new NotFoundException("Tailoring proposal");
        if (row.Status != TailoringStatus.Proposed)
            throw new StateConflictException("invalid_state", "This proposal has already been used or replaced. Propose changes again.");

        var changes = JsonSerializer.Deserialize<List<TailoringChange>>(row.ChangesJson, Json) ?? [];
        var accepted = (request.Accepted ?? []).ToHashSet(StringComparer.Ordinal);
        if (accepted.Count == 0) throw ValidationFailedException.For("accepted", "Choose at least one change to use.");
        if (!accepted.IsSubsetOf(changes.Select(c => c.Id))) throw ValidationFailedException.For("accepted", "Unknown change.");

        var baseResume = await LoadBaseResumeAsync(row.BaseResumeId, ct);
        if (baseResume.RevisionId != row.BaseRevisionId)
            throw new StateConflictException("proposal_stale", "Your base resume has changed since these changes were proposed. Propose changes again.");

        var decided = changes.Select(c => c with { Decision = accepted.Contains(c.Id) ? ChangeDecisions.Accepted : ChangeDecisions.Rejected }).ToList();
        var (content, applied) = TailoringRules.Apply(baseResume.Content, decided.Where(c => c.Decision == ChangeDecisions.Accepted));
        if (applied != accepted.Count)
            throw new StateConflictException("proposal_stale", "Some changes no longer fit your base resume. Propose changes again.");

        var name = position.ClientName is { Length: > 0 } client ? $"{position.Title} – {client}" : position.Title;
        if (name.Length > ResumeManager.MaxNameLength) name = name[..ResumeManager.MaxNameLength].TrimEnd();
        var created = await resumes.CreateAsync(new CreateResumeRequest(name, position.Title, null, content, baseResume.Design), idempotencyKey: null, ct);

        row.OriginalFormat = await sourceFiles.CarryOverAsync(baseResume, created.Value, ct);
        row.ChangesJson = JsonSerializer.Serialize(decided, Json);
        if (row.KeywordMatchJson is not null && JsonSerializer.Deserialize<KeywordMatchDto>(row.KeywordMatchJson, Json) is { } proposedMatch)
        {
            // Measured again for what was actually accepted.
            var profile = await db.Profiles.AsNoTracking().Include(p => p.Skills).FirstOrDefaultAsync(p => p.UserId == currentUser.UserId, ct);
            var match = KeywordMatch.Measure(proposedMatch.Terms.Select(t => t.Term).ToList(), baseResume.Content, content,
                (profile?.Skills ?? []).Select(s => s.Name).ToList(), reader, related);
            row.KeywordMatchJson = JsonSerializer.Serialize(match, Json);
        }
        row.Status = TailoringStatus.Applied;
        row.ResultResumeId = created.Value.Id;
        row.DecidedAt = UtcNow;
        await db.SaveChangesAsync(ct);
        return await ToDtoAsync(row, [], ct);
    }

    /// <summary>
    /// How many new bullet points to ask for per position, so the page is filled with content rather than with
    /// wider spacing: enough to cover the lines the base resume is short of a full page, shared between the
    /// positions, and never more than <see cref="TailoringRules.MaxAddedPerEntry"/> each.
    /// </summary>
    internal static int ExtraPointsPerPosition(ResumeDto baseResume)
    {
        var positions = baseResume.Content.Sections.Where(s => s.Visible && s.Type == Resumes.BusinessObjects.SectionTypes.Experience)
            .SelectMany(s => s.Entries).Count(e => !e.IsBlank());
        if (positions == 0) return 0;
        var missing = Exports.BusinessObjects.PageFit.MissingLines(Exports.BusinessObjects.ResumeLayout.Build(baseResume.Content, baseResume.Design), baseResume.Design);
        if (missing < 2) return 0;
        const double linesPerPoint = 1.8;
        return Math.Clamp((int)Math.Ceiling(missing / linesPerPoint / positions), 1, TailoringRules.MaxAddedPerEntry);
    }

    private async Task<ResumeDto> LoadBaseResumeAsync(Guid? baseResumeId, CancellationToken ct)
    {
        const string message = "Save a base resume first: upload your resume on the Profile page and choose to save it as your base resume.";
        if (baseResumeId is not { } id) throw new StateConflictException("base_resume_missing", message);
        try { return (await resumes.GetAsync(id, ct)).Value; }
        catch (NotFoundException) { throw new StateConflictException("base_resume_missing", message); }
    }

    private async Task<IReadOnlyList<RequirementDto>?> LatestRequirementsAsync(Guid positionId, CancellationToken ct)
    {
        var json = await db.PositionAnalyses.AsNoTracking().Where(a => a.PositionId == positionId)
            .OrderByDescending(a => a.CreatedAt).Select(a => a.ResultJson).FirstOrDefaultAsync(ct);
        return json is null ? null : JsonSerializer.Deserialize<CheckedAnalysis>(json, Json)?.Requirements;
    }

    /// <summary>This user's own earlier decisions, newest first. Other users' decisions are never read.</summary>
    private async Task<IReadOnlyList<TailoringChange>> PastDecisionsAsync(CancellationToken ct)
    {
        var rows = await db.PositionTailorings.AsNoTracking()
            .Where(t => t.Status == TailoringStatus.Applied && OwnedPositions.Any(p => p.Id == t.PositionId))
            .OrderByDescending(t => t.DecidedAt).Take(5).Select(t => t.ChangesJson).ToListAsync(ct);
        return rows.SelectMany(json => JsonSerializer.Deserialize<List<TailoringChange>>(json, Json) ?? [])
            .Where(c => c.Decision is not null && c.Type is ChangeTypes.RewriteBullet or ChangeTypes.RewriteSummary)
            .Take(PastDecisionsForAgent).ToList();
    }

    private async Task<TailoringDto> ToDtoAsync(PositionTailoring row, IReadOnlyList<string> warnings, CancellationToken ct)
    {
        var changes = JsonSerializer.Deserialize<List<TailoringChange>>(row.ChangesJson, Json) ?? [];
        var tailored = row.ResultResumeId is not { } resultId ? null : await db.Resumes.AsNoTracking()
            .Where(r => r.Id == resultId && r.UserId == currentUser.UserId)
            .Select(r => new TailoredResumeDto(r.Id, r.Name)).FirstOrDefaultAsync(ct);
        return new TailoringDto(row.Id, row.Status, row.Method, row.Model, row.CreatedAt,
            changes.Select(c => new TailoringChangeDto(c.Id, c.Type, c.Where, c.Before, c.After, c.Reason, c.Decision)).ToList(),
            row.DroppedCount, tailored, warnings)
        {
            KeywordMatch = row.KeywordMatchJson is null ? null : JsonSerializer.Deserialize<KeywordMatchDto>(row.KeywordMatchJson, Json),
            OriginalFormat = row.OriginalFormat,
        };
    }
}
