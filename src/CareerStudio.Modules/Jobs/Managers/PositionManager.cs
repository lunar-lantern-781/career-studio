using System.Text.Json;
using CareerStudio.Modules.Ai.ExternalServices;
using CareerStudio.Modules.Identity.Managers;
using CareerStudio.Modules.Jobs.BusinessObjects;
using CareerStudio.Modules.Jobs.DataObjects;
using CareerStudio.Modules.Jobs.ExternalServices;
using CareerStudio.Modules.Profiles.BusinessObjects;
using CareerStudio.Modules.Resumes.BusinessObjects;
using CareerStudio.Modules.Shared;
using CareerStudio.Modules.Shared.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace CareerStudio.Modules.Jobs.Managers;

/// <summary>
/// Positions and their analysis. Everything is scoped to the current user; someone else's position is
/// indistinguishable from one that does not exist (404). No AI call is made inside a database transaction.
/// </summary>
public sealed class PositionManager(
    ICareerStudioDb db,
    ICurrentUser currentUser,
    IAgentModel model,
    IClientResearcher researcher,
    BasicJobAnalyzer basic,
    RelatedSkills related,
    TimeProvider clock,
    ILogger<PositionManager> logger)
{
    public const string MethodAi = "ai";
    public const string MethodBasic = "basic";
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private DateTime UtcNow => clock.GetUtcNow().UtcDateTime;
    private IQueryable<Position> Owned => db.Positions.Where(p => p.UserId == currentUser.UserId);

    public bool AiEnabled => model.IsConfigured;

    public async Task<IReadOnlyList<PositionSummaryDto>> ListAsync(CancellationToken ct)
    {
        var positions = await Owned.AsNoTracking().OrderByDescending(p => p.CreatedAt).Take(PositionLimits.MaxPositions)
            .Select(p => new { p.Id, p.Title, p.ClientName, p.CreatedAt })
            .ToListAsync(ct);
        var ids = positions.Select(p => p.Id).ToList();
        var analyses = await db.PositionAnalyses.AsNoTracking().Where(a => ids.Contains(a.PositionId))
            .Select(a => new { a.PositionId, a.MatchScore, a.Method, a.CreatedAt })
            .ToListAsync(ct);
        var latest = analyses.GroupBy(a => a.PositionId).ToDictionary(g => g.Key, g => g.MaxBy(a => a.CreatedAt)!);

        return positions.Select(p => new PositionSummaryDto(p.Id, p.Title, p.ClientName, p.CreatedAt,
            latest.TryGetValue(p.Id, out var a) ? new AnalysisSummaryDto(a.MatchScore, a.Method, a.CreatedAt) : null)).ToList();
    }

    public async Task<PositionDto> GetAsync(Guid id, CancellationToken ct)
    {
        var position = await Owned.AsNoTracking().FirstOrDefaultAsync(p => p.Id == id, ct) ?? throw new NotFoundException("Position");
        var analysis = await db.PositionAnalyses.AsNoTracking().Where(a => a.PositionId == id)
            .OrderByDescending(a => a.CreatedAt).FirstOrDefaultAsync(ct);
        return ToDto(position, analysis is null ? null : ToDto(analysis, []));
    }

    public async Task<PositionDto> CreateAsync(CreatePositionRequest request, CancellationToken ct)
    {
        var title = ProfileRules.CleanLine(request.Title);
        var client = ProfileRules.CleanLine(request.ClientName);
        var description = TextSanitizer.MultiLine(request.Description);

        var errors = new ValidationErrors();
        if (title is null) errors.Add("title", "Enter the job title.");
        else if (title.Length > PositionLimits.MaxTitle) errors.Add("title", $"Job title must be {PositionLimits.MaxTitle} characters or fewer.");
        if (client is { Length: > PositionLimits.MaxClient }) errors.Add("clientName", $"Client name must be {PositionLimits.MaxClient} characters or fewer.");
        if (description.Length < PositionLimits.MinDescription) errors.Add("description", "Paste the job description (at least a few sentences).");
        else if (description.Length > PositionLimits.MaxDescription) errors.Add("description", $"The job description must be {PositionLimits.MaxDescription:N0} characters or fewer.");

        var keywords = (request.Keywords ?? []).Select(ProfileRules.CleanLine).Where(k => k is not null).Select(k => k!)
            .Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        if (keywords.Count > PositionLimits.MaxKeywords) errors.Add("keywords", $"Give at most {PositionLimits.MaxKeywords} keywords.");
        else if (keywords.Any(k => k.Length > PositionLimits.MaxKeyword)) errors.Add("keywords", $"Each keyword must be {PositionLimits.MaxKeyword} characters or fewer.");
        var notes = TextSanitizer.MultiLine(request.Notes);
        if (notes.Length > PositionLimits.MaxNotes) errors.Add("notes", $"Notes must be {PositionLimits.MaxNotes:N0} characters or fewer.");
        if (!errors.IsValid) throw new ValidationFailedException(errors.ToDictionary());

        if (await Owned.CountAsync(ct) >= PositionLimits.MaxPositions)
            throw new StateConflictException("limit_reached", $"You can keep at most {PositionLimits.MaxPositions} positions. Delete one you no longer need.");

        var now = UtcNow;
        var position = new Position
        {
            Id = Guid.CreateVersion7(), UserId = currentUser.UserId, Title = title!, ClientName = client,
            Description = description, CreatedAt = now, UpdatedAt = now,
            KeywordsJson = keywords.Count > 0 ? JsonSerializer.Serialize(keywords, Json) : null,
            Notes = notes.Length > 0 ? notes : null,
        };
        db.Positions.Add(position);
        await db.SaveChangesAsync(ct);
        return ToDto(position, null);
    }

    public async Task DeleteAsync(Guid id, CancellationToken ct)
    {
        var position = await Owned.FirstOrDefaultAsync(p => p.Id == id, ct) ?? throw new NotFoundException("Position");
        db.Positions.Remove(position);
        await db.SaveChangesAsync(ct);
    }

    /// <summary>Compares the position with the caller's current profile and stores the result as a new analysis.</summary>
    public async Task<JobAnalysisDto> AnalyzeAsync(Guid id, CancellationToken ct)
    {
        var position = await Owned.AsNoTracking().FirstOrDefaultAsync(p => p.Id == id, ct) ?? throw new NotFoundException("Position");
        var profile = await db.Profiles.AsNoTracking().Include(p => p.Skills).FirstOrDefaultAsync(p => p.UserId == currentUser.UserId, ct);
        var skills = (profile?.Skills ?? []).OrderBy(s => s.Position).ToList();
        if (skills.Count == 0)
            throw new StateConflictException("profile_empty", "Add your skills to your profile first, so there is something to compare this position with.");

        var warnings = new List<string>();
        var method = MethodBasic;
        string? modelName = null;
        RawAnalysis? raw = null;

        if (model.IsConfigured)
        {
            try
            {
                var agentProfile = new AgentProfile(profile!.CurrentTitle, profile.TargetRole, profile.Seniority,
                    skills.Select(s => new AgentProfileSkill(s.Name, s.Kind, s.Level, s.Years, s.IsTopStrength)).ToList());
                var brief = position.ClientBriefJson is null ? null : JsonSerializer.Deserialize<ClientBrief>(position.ClientBriefJson, Json)?.Summary;
                var (analysis, run) = await JobAnalysisAgent.RunAsync(model, agentProfile, position.Title, position.ClientName, position.Description, ct, brief);
                raw = analysis;
                method = MethodAi;
                modelName = model.ModelName;
                logger.LogInformation("Job analysis agent finished in {Turns} turns using tools {Tools}", run.Turns, string.Join(",", run.ToolsCalled));
            }
            catch (AiProviderException e)
            {
                // Our own message only: no job description, profile data, key or provider response is logged.
                logger.LogWarning("Job analysis agent failed, using basic analysis instead: {Reason}", e.Message);
                warnings.Add("The AI agent was not available, so basic analysis was used. It only recognises named skills.");
            }
        }

        raw ??= basic.Analyze(position.Description, skills.Select(s => (s.Name, s.IsTopStrength)).ToList(), related);
        var result = JobAnalysisRules.Enforce(raw, skills.Select(s => s.Name).ToList(), position.Description, related);
        if (result.Requirements.Count == 0) warnings.Add("No requirements were recognised in this description.");

        var row = new PositionAnalysis
        {
            Id = Guid.CreateVersion7(), PositionId = position.Id, Method = method, Model = modelName,
            MatchScore = result.MatchScore, ResultJson = JsonSerializer.Serialize(result, Json), CreatedAt = UtcNow,
        };
        db.PositionAnalyses.Add(row);
        await db.SaveChangesAsync(ct);
        return ToDto(row, warnings);
    }

    /// <summary>
    /// Looks the position's client up on the web and stores a checked brief on the position. Only the client
    /// name and job title leave the system. There is no non-AI fallback: without a provider this is unavailable.
    /// </summary>
    public async Task<ClientBriefDto> ResearchClientAsync(Guid id, CancellationToken ct)
    {
        var position = await Owned.FirstOrDefaultAsync(p => p.Id == id, ct) ?? throw new NotFoundException("Position");
        if (string.IsNullOrWhiteSpace(position.ClientName))
            throw new StateConflictException("client_missing", "This position has no client name to research.");
        if (!researcher.IsConfigured)
            throw new AiUnavailableException("Client research needs the AI provider, which is not configured.");

        ClientBrief brief;
        try
        {
            var (text, sources) = await researcher.ResearchAsync(position.ClientName, position.Title, ct);
            brief = ClientBriefRules.Clean(text, sources);
        }
        catch (AiProviderException e)
        {
            logger.LogWarning("Client research failed: {Reason}", e.Message);
            throw new AiUnavailableException("The client could not be researched just now. Try again in a moment.");
        }
        if (brief.Summary.Length == 0)
            throw new AiUnavailableException("The research came back empty. Try again in a moment.");

        position.ClientBriefJson = JsonSerializer.Serialize(brief, Json);
        position.ClientBriefModel = researcher.ModelName;
        position.ClientBriefAt = position.UpdatedAt = UtcNow;
        await db.SaveChangesAsync(ct);
        return ToBriefDto(position)!;
    }

    public bool ResearchEnabled => researcher.IsConfigured;

    private static ClientBriefDto? ToBriefDto(Position p)
    {
        if (p.ClientBriefJson is null || p.ClientBriefAt is null) return null;
        var brief = JsonSerializer.Deserialize<ClientBrief>(p.ClientBriefJson, Json);
        return brief is null ? null : new ClientBriefDto(brief.Summary, brief.Sources.Select(s => new ClientSourceDto(s.Title, s.Url)).ToList(), p.ClientBriefModel, p.ClientBriefAt.Value);
    }

    private static PositionDto ToDto(Position p, JobAnalysisDto? analysis) =>
        new(p.Id, p.Title, p.ClientName, p.Description, p.CreatedAt, analysis, ToBriefDto(p)) { Keywords = Keywords(p), Notes = p.Notes };

    public static IReadOnlyList<string> Keywords(Position p) =>
        p.KeywordsJson is null ? [] : JsonSerializer.Deserialize<List<string>>(p.KeywordsJson, Json) ?? [];

    private static JobAnalysisDto ToDto(PositionAnalysis row, IReadOnlyList<string> warnings)
    {
        var r = JsonSerializer.Deserialize<CheckedAnalysis>(row.ResultJson, Json)
            ?? throw new InvalidOperationException("Stored analysis is empty.");
        return new JobAnalysisDto(row.Id, row.MatchScore, r.Summary, r.Requirements, r.StrengthsToLead, r.Keywords, row.Method, row.Model, row.CreatedAt, warnings);
    }
}
