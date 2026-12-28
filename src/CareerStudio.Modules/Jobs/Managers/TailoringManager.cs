using System.Text.Json;
using CareerStudio.Modules.Ai.ExternalServices;
using CareerStudio.Modules.Exports.BusinessObjects;
using CareerStudio.Modules.Identity.Managers;
using CareerStudio.Modules.Jobs.BusinessObjects;
using CareerStudio.Modules.Jobs.DataObjects;
using CareerStudio.Modules.Profiles.BusinessObjects;
using CareerStudio.Modules.Resumes.BusinessObjects;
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
    Ai.Managers.AiBudget aiBudget,
    BasicTailor basic,
    RuleBasedResumeExtractor reader,
    RelatedSkills related,
    TimeProvider clock,
    ILogger<TailoringManager> logger)
{
    public const int PastDecisionsForAgent = 6;
    /// <summary>What the agent is told when the person accepted a point but wrote their own wording instead of the suggestion.</summary>
    public const string ReworkedDecision = "accepted_with_own_wording";
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private DateTime UtcNow => clock.GetUtcNow().UtcDateTime;
    private IQueryable<Position> OwnedPositions => db.Positions.Where(p => p.UserId == currentUser.UserId);

    /// <summary>The most recent proposal for a position that has not been discarded, or null.</summary>
    public async Task<TailoringDto?> LatestAsync(Guid positionId, CancellationToken ct)
    {
        if (!await OwnedPositions.AnyAsync(p => p.Id == positionId, ct)) throw new NotFoundException("That job");
        var row = await db.PositionTailorings.AsNoTracking()
            .Where(t => t.PositionId == positionId && t.Status != TailoringStatus.Discarded)
            .OrderByDescending(t => t.CreatedAt).FirstOrDefaultAsync(ct);
        return row is null ? null : await ToDtoAsync(row, [], ct);
    }

    /// <param name="fresh">
    /// True to ask the AI agent again. Otherwise, when the agent has already proposed wording for this position
    /// and this exact resume, that wording is used again and no AI call is made: what changes between two
    /// proposals is usually something the application works out itself (skills to add, points to take out for
    /// the page count), and that part is always worked out anew.
    /// </param>
    public async Task<TailoringDto> ProposeAsync(Guid positionId, CancellationToken ct, bool fresh = false)
    {
        var position = await OwnedPositions.AsNoTracking().FirstOrDefaultAsync(p => p.Id == positionId, ct) ?? throw new NotFoundException("That job");
        var profile = await db.Profiles.AsNoTracking().Include(p => p.Skills).FirstOrDefaultAsync(p => p.UserId == currentUser.UserId, ct);
        var stored = await LoadBaseResumeAsync(position.BaseResumeId, profile?.BaseResumeId, ct);
        // Positions the person added for this job are part of what is tailored, though not of the stored resume.
        var experiences = JobExperiences.Read(position.ExtraExperienceJson);
        var baseResume = stored with { Content = JobExperiences.AddTo(stored.Content, experiences) };
        var addedNotes = experiences.ToDictionary(e => e.Id, e => new AddedPosition(e.Notes ?? "", JobExperiences.PointsFor(e)), StringComparer.Ordinal);
        var skills = (profile?.Skills ?? []).OrderBy(s => s.Position).ToList();

        var warnings = new List<string>();
        var method = PositionManager.MethodBasic;
        string? modelName = null;
        IReadOnlyList<RawChange>? proposed = null;
        var budget = Budget(baseResume, await sourceFiles.PagesAsync(stored, ct), await sourceFiles.HasCurrentAsync(baseResume, ct), position.PageTarget, await sourceFiles.FreeLinesAsync(baseResume, ct));
        // Notes can ask for points on particular positions; that needs room for several on one position whatever the page
        // budget says. The points that have least to do with the job are then taken out elsewhere to keep to the pages.
        var extraPoints = string.IsNullOrWhiteSpace(position.Notes) ? budget.ExtraPoints : TailoringRules.MaxAddedPerEntry;
        var maxPointChars = await sourceFiles.TwoLineCharsAsync(baseResume, ct);

        // The job's terms, and the position a reader looks at first with the job's skills it does not show.
        var profileSkillNames = skills.Select(s => s.Name).ToList();
        var jobTerms = KeywordMatch.Terms(PositionManager.Keywords(position), await LatestRequirementsAsync(position.Id, ct), position.Description, reader, related);
        // The two latest positions are where a reader looks: each is made to show the job's skills.
        var recent = TailoringRules.Recent(baseResume.Content)
            .Select(e => new RecentPosition(e.Id, TailoringRules.MissingFromRecent(baseResume.Content, e, jobTerms, profileSkillNames, reader, related))).ToList();
        var recentIds = recent.Select(r => r.EntryId).ToHashSet(StringComparer.Ordinal);

        if (!fresh && await EarlierAgentChangesAsync(position, baseResume, ct) is var (earlier, earlierModel))
        {
            proposed = earlier;
            method = PositionManager.MethodAi;
            modelName = earlierModel;
            warnings.Add("The AI's earlier wording for this job was used again, so no AI call was made. Choose “Propose again” if you want new wording.");
        }
        else if (model.IsConfigured && await aiBudget.AllowAsync(warnings, ct))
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
                { Keywords = PositionManager.Keywords(position), Notes = position.Notes, ExtraPointsPerPosition = extraPoints, MaxPointChars = maxPointChars, AddedPositions = addedNotes, Recent = recent };
                var (agentChanges, run) = await TailoringAgent.RunAsync(model, context, position.Title, position.ClientName, position.Description, ct);
                proposed = agentChanges;
                method = PositionManager.MethodAi;
                modelName = model.ModelFor(AiTasks.Tailoring);
                logger.LogInformation("Tailoring agent finished in {Turns} turns using tools {Tools}", run.Turns, string.Join(",", run.ToolsCalled));
            }
            catch (AiProviderException e)
            {
                await aiBudget.RefundAsync(e, ct);
                logger.LogWarning("Tailoring agent failed, using basic tailoring instead: {Reason}", e.Message);
                warnings.Add("The AI agent was not available, so only basic tailoring was done: it reorders skills and cannot reword anything.");
            }
        }

        proposed ??= basic.Propose(baseResume.Content, position.Description, related);
        var profileSkills = skills.Select(s => s.Name).ToList();
        var result = TailoringRules.Enforce(proposed, baseResume.Content, profileSkills, reader, related, extraPoints, maxPointChars, addedNotes, position.Notes, recentIds);

        // Keyword coverage, and skills the profile lists that the job asks for and the resume leaves out.
        var terms = KeywordMatch.Terms(PositionManager.Keywords(position), await LatestRequirementsAsync(position.Id, ct), position.Description, reader, related);
        var reworded = TailoringRules.Apply(baseResume.Content, result.Changes).Content;
        var changes = result.Changes.Concat(TailoringRules.ProposeSkills(terms, reworded, profileSkills, result.Changes.Count + 1, reader, related)).ToList();

        // A position the person added needs points to be worth having: say so when too few could be written.
        foreach (var experience in experiences)
        {
            var written = changes.Count(c => c.Type == ChangeTypes.AddBullet && c.EntryId == experience.Id);
            if (written < JobExperiences.MinPoints)
                warnings.Add($"Only {written} {(written == 1 ? "point" : "points")} could be written for {experience.Title}, {experience.Employer}. Add notes on what you did there and choose “Propose again”.");
        }

        // In the latest positions, points that have nothing to do with the job make way for the new ones, one for one.
        changes.AddRange(TailoringRules.ProposeSwaps(baseResume.Content, changes, terms, recentIds, changes.Count + 1, reader, related));

        // Keeping to the number of pages: if what will be applied by default is too long, the points that have
        // least to do with the job are proposed for removal.
        // With the person's own Word file, length is judged in that file; otherwise by lines in the standard layout.
        var inOwnFile = await sourceFiles.OwnFileExcessAsync(stored, budget.Pages, ct);
        double Excess(ResumeContent content) =>
            inOwnFile?.Invoke(content) ?? PageFit.Measure(ResumeLayout.Build(content, baseResume.Design), baseResume.Design).Lines - budget.AllowedLines;
        var (removals, fits) = TailoringRules.ProposeRemovals(
            baseResume.Content, changes.Where(c => c.Type != ChangeTypes.SuggestSkill).ToList(), terms, Excess,
            budget.Pages, changes.Count + 1, reader, related);
        // New points start unticked, for the person to confirm. The removals that are needed even without them come
        // first (the choice is made in the same order either way); the rest are only there to make room for the
        // new points, and are marked so that they start unticked too and follow the new points.
        var needed = TailoringRules.ProposeRemovals(
            baseResume.Content, changes.Where(c => c.Type is not (ChangeTypes.SuggestSkill or ChangeTypes.AddBullet) && !c.ForNewPoints).ToList(), terms, Excess,
            budget.Pages, changes.Count + 1, reader, related).Removals.Count;
        removals = removals.Select((r, i) => i < needed ? r : r with
        {
            ForNewPoints = true,
            Reason = $"Taken out to make room for the new points and keep the resume to {budget.Pages} {(budget.Pages == 1 ? "page" : "pages")}. It is among the points that have least to do with this job.",
        }).ToList();
        // A point that is taken out does not also need rewording.
        changes.AddRange(removals);
        var going = changes.Where(c => c.Type == ChangeTypes.RemoveBullet).Select(r => r.BulletId).ToHashSet(StringComparer.Ordinal);
        changes.RemoveAll(c => c.Type == ChangeTypes.RewriteBullet && going.Contains(c.BulletId));
        if (!fits)
            warnings.Add($"This resume is too long for {budget.Pages} {(budget.Pages == 1 ? "page" : "pages")} even after taking out the points that could go. Remove more yourself, or choose more pages.");
        var match = KeywordMatch.Measure(terms, baseResume.Content, TailoringRules.Apply(baseResume.Content, changes).Content, profileSkills, reader, related);

        // A newer proposal replaces any that is still waiting for a decision.
        var waiting = await db.PositionTailorings.Where(t => t.PositionId == position.Id && t.Status == TailoringStatus.Proposed).ToListAsync(ct);
        foreach (var old in waiting) old.Status = TailoringStatus.Discarded;

        var row = new PositionTailoring
        {
            Id = Guid.CreateVersion7(), PositionId = position.Id, BaseResumeId = baseResume.Id, BaseRevisionId = baseResume.RevisionId,
            Status = TailoringStatus.Proposed, Method = method, Model = modelName,
            ChangesJson = JsonSerializer.Serialize(changes, Json), DroppedCount = result.Dropped, CreatedAt = UtcNow,
            KeywordMatchJson = JsonSerializer.Serialize(match, Json), PageTarget = budget.Pages,
        };
        db.PositionTailorings.Add(row);
        await db.SaveChangesAsync(ct);
        return await ToDtoAsync(row, warnings, ct);
    }

    /// <summary>Creates a new resume from the base resume with the accepted changes applied, and records every decision.</summary>
    public async Task<TailoringDto> ApplyAsync(Guid positionId, Guid tailoringId, ApplyTailoringRequest request, CancellationToken ct)
    {
        var position = await OwnedPositions.AsNoTracking().FirstOrDefaultAsync(p => p.Id == positionId, ct) ?? throw new NotFoundException("That job");
        var row = await db.PositionTailorings.FirstOrDefaultAsync(t => t.Id == tailoringId && t.PositionId == position.Id, ct)
            ?? throw new NotFoundException("That tailoring proposal");
        if (row.Status != TailoringStatus.Proposed)
            throw new StateConflictException("invalid_state", "This proposal has already been used or replaced. Propose changes again.");

        var changes = JsonSerializer.Deserialize<List<TailoringChange>>(row.ChangesJson, Json) ?? [];
        var accepted = (request.Accepted ?? []).ToHashSet(StringComparer.Ordinal);
        if (accepted.Count == 0) throw ValidationFailedException.For("accepted", "Choose at least one change to use.");
        if (!accepted.IsSubsetOf(changes.Select(c => c.Id))) throw ValidationFailedException.For("accepted", "That change is no longer in this proposal. Propose changes again.");

        var stored = await LoadBaseResumeAsync(row.BaseResumeId, ct);
        var baseResume = stored with { Content = JobExperiences.AddTo(stored.Content, JobExperiences.Read(position.ExtraExperienceJson)) };
        if (baseResume.RevisionId != row.BaseRevisionId)
            throw new StateConflictException("proposal_stale", "Your base resume has changed since these changes were proposed. Propose changes again.");

        var (edited, editErrors) = TailoringRules.ApplyEdits(changes, accepted, request.Edits);
        if (edited is null) throw new ValidationFailedException(editErrors!);
        changes = edited;

        var decided = changes.Select(c => c with { Decision = accepted.Contains(c.Id) ? ChangeDecisions.Accepted : ChangeDecisions.Rejected }).ToList();
        var (content, applied) = TailoringRules.Apply(baseResume.Content, decided.Where(c => c.Decision == ChangeDecisions.Accepted));
        if (applied != accepted.Count)
            throw new StateConflictException("proposal_stale", "Some changes no longer fit your base resume. Propose changes again.");

        var name = position.ClientName is { Length: > 0 } client ? $"{position.Title} – {client}" : position.Title;
        if (name.Length > ResumeManager.MaxNameLength) name = name[..ResumeManager.MaxNameLength].TrimEnd();
        var created = await resumes.CreateAsync(new CreateResumeRequest(name, position.Title, null, content, baseResume.Design), idempotencyKey: null, ct);

        row.OriginalFormat = await sourceFiles.CarryOverAsync(stored, created.Value, ct, row.PageTarget);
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

        // What was accepted may be longer than what was proposed (a removal unticked, say): say so rather than leave it to be found in Word.
        var notes = new List<string>();
        if (row.OriginalFormat == true && row.PageTarget is { } pages
            && await sourceFiles.OwnFileExcessAsync(stored, pages, ct) is { } excess && excess(content) is > 0 and var over)
            notes.Add($"With the changes you chose, this resume is estimated to run about {Math.Max(1, (int)Math.Round(over / 10))} {(over < 15 ? "line" : "lines")} past {pages} {(pages == 1 ? "page" : "pages")}. Propose again and keep the suggested removals, or choose more pages.");
        return await ToDtoAsync(row, notes, ct);
    }

    /// <summary>
    /// Changes which of the applied changes are in use on the tailored resume, afterwards. Each change that flips is taken back
    /// or put back on the CURRENT resume from its stored before and after (no AI, no rebuild from the base), so edits made by hand
    /// elsewhere survive; a point whose text is no longer what was applied is left and reported. One new resume revision is
    /// written for the whole call. The tailoring row is locked while it runs, so two quick calls give what they would in order.
    /// </summary>
    public async Task<AdjustTailoringDto> AdjustAsync(Guid positionId, Guid tailoringId, AdjustTailoringRequest? request, CancellationToken ct)
    {
        var position = await OwnedPositions.AsNoTracking().FirstOrDefaultAsync(p => p.Id == positionId, ct) ?? throw new NotFoundException("That job");
        if (request?.Accepted is null) throw ValidationFailedException.For("accepted", "Send the ids of the changes to use.");
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var row = await db.PositionTailorings
            .FromSqlInterpolated($"SELECT * FROM PositionTailorings WITH (UPDLOCK, ROWLOCK) WHERE Id = {tailoringId} AND PositionId = {position.Id}")
            .FirstOrDefaultAsync(ct) ?? throw new NotFoundException("That tailoring proposal");
        if (row.Status != TailoringStatus.Applied || row.ResultResumeId is not { } resultId)
            throw new StateConflictException("invalid_state", "Changes can only be adjusted once a tailored resume has been made from them.");

        var changes = JsonSerializer.Deserialize<List<TailoringChange>>(row.ChangesJson, Json) ?? [];
        var wanted = request.Accepted.ToHashSet(StringComparer.Ordinal);
        if (!wanted.IsSubsetOf(changes.Select(c => c.Id))) throw ValidationFailedException.For("accepted", "That change is no longer in this proposal. Propose changes again.");
        var readd = (request.Readd ?? []).ToHashSet(StringComparer.Ordinal);
        if (!readd.IsSubsetOf(changes.Select(c => c.Id))) throw ValidationFailedException.For("readd", "That change is no longer in this proposal. Propose changes again.");

        // The base resume is not needed: every change is taken back or put back from its own before and after.
        WithETag<ResumeDto> current;
        try { current = await resumes.GetAsync(resultId, ct); }
        catch (NotFoundException) { throw new StateConflictException("invalid_state", "The tailored resume has been deleted, so its changes cannot be adjusted."); }
        var (resume, etag) = (current.Value, current.ETag);
        var content = resume.Content;

        // A new point or wording that was taken out of the resume by hand since (the preview's Remove) is recorded as not used.
        var reconciled = new List<string>();
        for (var i = 0; i < changes.Count; i++)
        {
            var c = changes[i];
            if (c.Decision != ChangeDecisions.Accepted || !TailoringRules.WasTakenOut(content, c)) continue;
            changes[i] = c with { Decision = ChangeDecisions.Rejected, TakenOut = true };
            reconciled.Add(c.Id);
        }

        var flipped = new List<string>();
        var kept = new List<KeptChangeDto>();
        var edited = false;
        var now = UtcNow;
        for (var i = 0; i < changes.Count; i++)
        {
            var c = changes[i];
            // What was found taken out in this very call is never put back in it, whatever list the page sent.
            if (reconciled.Contains(c.Id)) continue;
            var use = wanted.Contains(c.Id);
            if ((c.Decision == ChangeDecisions.Accepted) == use) continue;
            if (use && c.TakenOut && !readd.Contains(c.Id)) { kept.Add(new KeptChangeDto(c.Id, TailoringRules.TakenOutByYou)); continue; }
            var (result, reason) = use ? TailoringRules.Forward(content, c) : TailoringRules.Reverse(content, c);
            if (result == AdjustResult.Kept) { kept.Add(new KeptChangeDto(c.Id, reason!)); continue; }
            edited |= result == AdjustResult.Changed;
            changes[i] = c with { Decision = use ? ChangeDecisions.Accepted : ChangeDecisions.Rejected, TakenOut = false };
            flipped.Add(c.Id);
        }

        Guid? revision = null;
        if (edited)
        {
            var saved = await resumes.SaveAsync(resultId, new SaveResumeRequest(null, content, resume.Design), etag, ct);
            revision = saved.Value.RevisionId;
            await RefreshAfterEditAsync(position, row, resultId, ct);
        }
        if (flipped.Count > 0 || reconciled.Count > 0)
        {
            row.ChangesJson = JsonSerializer.Serialize(changes, Json);
            row.DecidedAt = now;
            await db.SaveChangesAsync(ct);
        }
        await tx.CommitAsync(ct);
        return new AdjustTailoringDto(await ToDtoAsync(row, [], ct), flipped, kept, reconciled, revision);
    }

    /// <summary>
    /// After the text of a tailored resume changed: its keyword coverage is measured again, and the copy of the person's own Word file
    /// is made again from the new text. When the base resume has changed since, neither can be worked out; a file that was kept is then
    /// no longer known to match, so it is marked as not kept.
    /// </summary>
    private async Task RefreshAfterEditAsync(Position position, PositionTailoring row, Guid resultId, CancellationToken ct)
    {
        ResumeDto? stored = null;
        try { stored = await LoadBaseResumeAsync(row.BaseResumeId, ct); }
        catch (StateConflictException) { }
        if (stored is null || stored.RevisionId != row.BaseRevisionId)
        {
            if (row.OriginalFormat == true) row.OriginalFormat = false;
            return;
        }
        var tailored = (await resumes.GetAsync(resultId, ct)).Value;
        row.OriginalFormat = await sourceFiles.CarryOverAsync(stored, tailored, ct, row.PageTarget);
        if (row.KeywordMatchJson is not null && JsonSerializer.Deserialize<KeywordMatchDto>(row.KeywordMatchJson, Json) is { } measured)
        {
            var baseWithExtras = JobExperiences.AddTo(stored.Content, JobExperiences.Read(position.ExtraExperienceJson));
            var profile = await db.Profiles.AsNoTracking().Include(p => p.Skills).FirstOrDefaultAsync(p => p.UserId == currentUser.UserId, ct);
            row.KeywordMatchJson = JsonSerializer.Serialize(KeywordMatch.Measure(measured.Terms.Select(t => t.Term).ToList(), baseWithExtras, tailored.Content,
                (profile?.Skills ?? []).Select(s => s.Name).ToList(), reader, related), Json);
        }
    }

    /// <summary>What the page target allows, worked out from the resume being tailored.</summary>
    /// <param name="Pages">The number of pages the tailored resume should be.</param>
    /// <param name="AllowedLines">How many lines of text fit in that many pages.</param>
    /// <param name="ExtraPoints">How many new bullet points to ask for per position.</param>
    internal sealed record PageBudget(int Pages, int AllowedLines, int ExtraPoints);

    /// <summary>
    /// The room there is for content. Lines are counted in the standard layout at the design's own sizes. For a
    /// resume with its own file the room on its last page is estimated from the file, and the tailored copy may
    /// be that much longer than the original and no more.
    /// New points are asked for to fill room that is free; when there is none, one per position is still asked
    /// for, and the least relevant existing points make way for them.
    /// </summary>
    /// <param name="freeLines">For a resume with its own Word file: the lines its last page could still hold, by estimate.</param>
    internal static PageBudget Budget(ResumeDto resume, int resumePages, bool ownFile, int? wanted, int? freeLines = null)
    {
        var size = PageFit.Measure(ResumeLayout.Build(resume.Content, resume.Design), resume.Design);
        var pages = Math.Clamp(wanted ?? resumePages, 1, PageFit.MaxPages);
        var perPage = ownFile ? (double)(size.Lines + (freeLines ?? 0)) / Math.Max(resumePages, 1) : (double)(size.Lines + size.Missing) / size.Pages;
        var allowed = (int)Math.Floor(perPage * pages);
        var positions = resume.Content.Sections.Where(s => s.Visible && s.Type == Resumes.BusinessObjects.SectionTypes.Experience)
            .SelectMany(s => s.Entries).Count(e => !e.IsBlank());
        var room = allowed - size.Lines;
        const double linesPerPoint = 1.8;
        var extra = positions == 0 || room < 0 ? 0 : Math.Clamp((int)Math.Ceiling(room / linesPerPoint / positions), 1, TailoringRules.MaxAddedPerEntry);
        return new PageBudget(pages, allowed, extra);
    }

    /// <summary>
    /// What the agent proposed last time for this position and this exact revision of the resume, turned back
    /// into proposals so they go through the same checks again. Only the agent's own kinds of change are taken;
    /// the application's (skills, removals) are worked out anew. Null when there is nothing to use again.
    /// </summary>
    private async Task<(IReadOnlyList<RawChange> Changes, string? Model)?> EarlierAgentChangesAsync(Position position, ResumeDto baseResume, CancellationToken ct)
    {
        var positionId = position.Id;
        // Wording from before a position was added does not cover it, and wording from before the client was researched does not use that.
        var since = new[] { position.ExperienceChangedAt, position.ClientBriefAt }.Max() ?? DateTime.MinValue;
        var row = await db.PositionTailorings.AsNoTracking()
            .Where(t => t.CreatedAt >= since)
            .Where(t => t.PositionId == positionId && t.BaseResumeId == baseResume.Id && t.BaseRevisionId == baseResume.RevisionId && t.Method == PositionManager.MethodAi)
            .OrderByDescending(t => t.CreatedAt).Select(t => new { t.ChangesJson, t.Model }).FirstOrDefaultAsync(ct);
        if (row is null) return null;
        var texts = baseResume.Content.Sections.SelectMany(s => s.Entries).SelectMany(e => e.Bullets).ToDictionary(b => b.Id, b => b.Text, StringComparer.Ordinal);
        var changes = (JsonSerializer.Deserialize<List<TailoringChange>>(row.ChangesJson, Json) ?? [])
            .Where(c => c.Type is ChangeTypes.RewriteBullet or ChangeTypes.RewriteSummary or ChangeTypes.ReorderSkills or ChangeTypes.AddBullet)
            .Select(c => new RawChange(c.Type, c.EntryId, c.BulletId, c.Type == ChangeTypes.ReorderSkills ? null : c.After,
                c.Order?.Select(id => texts.GetValueOrDefault(id)).ToList(), c.Reason))
            .ToList();
        return (changes, row.Model);
    }

    /// <summary>The resume uploaded for the position if there is one and it still exists, otherwise the profile's base resume.</summary>
    private async Task<ResumeDto> LoadBaseResumeAsync(Guid? forThisJob, Guid? profileBase, CancellationToken ct)
    {
        if (forThisJob is { } id)
        {
            try { return (await resumes.GetAsync(id, ct)).Value; }
            catch (NotFoundException) { }
        }
        return await LoadBaseResumeAsync(profileBase, ct);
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
            // The person's own wording is not the AI's: keep the suggestion as the proposed side and say it was reworded.
            .Select(c => c.Suggested is null ? c : c with { After = c.Suggested, Decision = ReworkedDecision })
            .Take(PastDecisionsForAgent).ToList();
    }

    private async Task<TailoringDto> ToDtoAsync(PositionTailoring row, IReadOnlyList<string> warnings, CancellationToken ct)
    {
        var changes = JsonSerializer.Deserialize<List<TailoringChange>>(row.ChangesJson, Json) ?? [];
        var tailored = row.ResultResumeId is not { } resultId ? null : await db.Resumes.AsNoTracking()
            .Where(r => r.Id == resultId && r.UserId == currentUser.UserId)
            .Select(r => new TailoredResumeDto(r.Id, r.Name)).FirstOrDefaultAsync(ct);
        return new TailoringDto(row.Id, row.Status, row.Method, row.Model, row.CreatedAt,
            changes.Select(c => new TailoringChangeDto(c.Id, c.Type, c.Where, c.Before, c.After, c.Reason, c.Decision) { ForNewPoints = c.ForNewPoints, Unstated = c.Unstated, Suggested = c.Suggested, Edited = c.Suggested is not null }).ToList(),
            row.DroppedCount, tailored, warnings)
        {
            KeywordMatch = row.KeywordMatchJson is null ? null : JsonSerializer.Deserialize<KeywordMatchDto>(row.KeywordMatchJson, Json),
            OriginalFormat = row.OriginalFormat,
        };
    }
}
