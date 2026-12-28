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
    Ai.Managers.AiBudget aiBudget,
    IClientResearcher researcher,
    BasicJobAnalyzer basic,
    RelatedSkills related,
    RuleBasedResumeExtractor reader,
    Resumes.Managers.ResumeManager resumes,
    Exports.Managers.SourceFileManager sourceFiles,
    Microsoft.Extensions.Options.IOptions<Identity.Managers.GuestOptions> guestOptions,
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
            .Select(p => new { p.Id, p.Title, p.ClientName, p.CreatedAt, p.Stage, p.AppliedAt, p.InterviewAt, p.OfferAt, p.ClosedAt, p.ReplySentAt, HasReply = p.ReplyJson != null, HasPrep = p.PrepJson != null })
            .ToListAsync(ct);
        var ids = positions.Select(p => p.Id).ToList();
        var analyses = await db.PositionAnalyses.AsNoTracking().Where(a => ids.Contains(a.PositionId))
            .Select(a => new { a.PositionId, a.MatchScore, a.Method, a.CreatedAt })
            .ToListAsync(ct);
        var latest = analyses.GroupBy(a => a.PositionId).ToDictionary(g => g.Key, g => g.MaxBy(a => a.CreatedAt)!);

        var links = await ResumeLinksAsync(ct);
        var existing = (await db.Resumes.AsNoTracking().Where(r => r.UserId == currentUser.UserId).Select(r => r.Id).ToListAsync(ct)).ToHashSet();
        var mine = links.Links.Where(l => existing.Contains(l.ResumeId)).ToLookup(l => l.PositionId);

        return positions.Select(p =>
        {
            var tailored = mine[p.Id].Where(l => l.Kind == "tailored").ToList();
            return new PositionSummaryDto(p.Id, p.Title, p.ClientName, DateTime.SpecifyKind(p.CreatedAt, DateTimeKind.Utc),
                latest.TryGetValue(p.Id, out var a) ? new AnalysisSummaryDto(a.MatchScore, a.Method, a.CreatedAt) : null,
                tailored.Count, tailored.Count == 0 ? null : tailored.Max(l => l.At), mine[p.Id].Count(), p.Stage, p.HasReply, p.HasPrep)
            {
                Pipeline = PositionStages.Pipeline(p.Stage, tailored.Count > 0),
                AppliedAt = Utc(p.AppliedAt), InterviewAt = Utc(p.InterviewAt), OfferAt = Utc(p.OfferAt), ClosedAt = Utc(p.ClosedAt), ReplySentAt = Utc(p.ReplySentAt),
            };
        }).ToList();
    }

    public async Task<PositionDto> GetAsync(Guid id, CancellationToken ct)
    {
        var position = await Owned.AsNoTracking().FirstOrDefaultAsync(p => p.Id == id, ct) ?? throw new NotFoundException("That job");
        var analysis = await db.PositionAnalyses.AsNoTracking().Where(a => a.PositionId == id)
            .OrderByDescending(a => a.CreatedAt).FirstOrDefaultAsync(ct);
        var baseResume = await BaseResumeAsync(position, ct);
        if (baseResume is not null)
        {
            try { baseResume = baseResume with { Pages = await sourceFiles.PagesAsync((await resumes.GetAsync(baseResume.Id, ct)).Value, ct) }; }
            catch (NotFoundException) { }
        }
        var tailored = await db.PositionTailorings.AsNoTracking().AnyAsync(t => t.PositionId == id && t.ResultResumeId != null
            && db.Resumes.Any(r => r.Id == t.ResultResumeId && r.UserId == currentUser.UserId), ct);
        var sent = await PositionSourceEmail.SentAsync(db, currentUser.UserId, id, PositionSourceEmail.VersionOf(position.ReplyJson), ct);
        return ToDto(position, analysis is null ? null : ToDto(analysis, [])) with
        {
            BaseResume = baseResume, SourceEmail = await PositionSourceEmail.LoadAsync(db, currentUser.UserId, id, ct),
            ReplySent = sent.Current, EarlierSends = sent.Earlier,
            Track = new StageDatesDto(position.Stage, PositionStages.Pipeline(position.Stage, tailored), Utc(position.StageChangedAt), Utc(position.AppliedAt), Utc(position.InterviewAt), Utc(position.OfferAt), Utc(position.ClosedAt), Utc(position.ReplySentAt)),
        };
    }

    private static DateTime? Utc(DateTime? value) => value is { } v ? DateTime.SpecifyKind(v, DateTimeKind.Utc) : null;

    /// <summary>
    /// Moves a job along the stage track and stores when, as the person says it (their own record; nothing is sent anywhere).
    /// Moving to a stage clears the dates of the stages after it, so a job moved back does not keep a date for what has not happened;
    /// closing keeps the earlier ones, and moving a closed job to any stage opens it again. Re-entering a stage with no date keeps the date already stored for it. The stage "reopen" restores a closed job from its stored dates. "Tailored" cannot be set: it follows from
    /// having a tailored resume.
    /// </summary>
    public async Task<PositionDto> SetStageAsync(Guid id, SetStageRequest? request, CancellationToken ct)
    {
        var stage = request?.Stage?.Trim().ToLowerInvariant();
        if (stage == "reopen") return await ReopenAsync(id, ct);
        if (stage == "tailored") throw ValidationFailedException.For("stage", "Tailored follows from making a tailored resume: it cannot be set by hand.");
        if (stage is null || !PositionStages.All.Contains(stage)) throw ValidationFailedException.For("stage", "Choose a stage from the list.");
        var now = UtcNow;
        DateTime? on = null;
        if (request!.On is { } given)
        {
            on = given.Kind == DateTimeKind.Unspecified ? DateTime.SpecifyKind(given, DateTimeKind.Utc) : given.ToUniversalTime();
            if (on < now.AddYears(-2) || on > now.AddYears(2)) throw ValidationFailedException.For("on", "Give a date within two years of today.");
            if (stage is PositionStages.Applied or PositionStages.Offer or PositionStages.Closed && on > now.AddDays(1))
                throw ValidationFailedException.For("on", "That cannot be a day that has not come yet. Use the date it happened.");
        }
        var position = await Owned.FirstOrDefaultAsync(p => p.Id == id, ct) ?? throw new NotFoundException("That job");
        var before = (position.Stage, position.AppliedAt, position.InterviewAt, position.OfferAt, position.ClosedAt);
        position.Stage = stage;
        switch (stage)
        {
            case PositionStages.Saved:
                (position.AppliedAt, position.InterviewAt, position.OfferAt, position.ClosedAt) = (null, null, null, null);
                break;
            case PositionStages.Applied:
                (position.AppliedAt, position.InterviewAt, position.OfferAt, position.ClosedAt) = (on ?? position.AppliedAt ?? now, null, null, null);
                break;
            case PositionStages.Interviewing:
                (position.InterviewAt, position.OfferAt, position.ClosedAt) = (on ?? position.InterviewAt, null, null);
                break;
            case PositionStages.Offer:
                (position.OfferAt, position.ClosedAt) = (on ?? position.OfferAt ?? now, null);
                break;
            case PositionStages.Closed:
                position.ClosedAt = on ?? now;
                break;
        }
        if (before != (position.Stage, position.AppliedAt, position.InterviewAt, position.OfferAt, position.ClosedAt))
        {
            position.StageChangedAt = now;
            await db.SaveChangesAsync(ct);
        }
        return await GetAsync(id, ct);
    }

    /// <summary>
    /// Takes a closed job back to the furthest stage its stored dates show (offer, interviewing, applied, else saved). Every date is
    /// kept and only the closing date is cleared. A job that is not closed is returned unchanged.
    /// </summary>
    private async Task<PositionDto> ReopenAsync(Guid id, CancellationToken ct)
    {
        var position = await Owned.FirstOrDefaultAsync(p => p.Id == id, ct) ?? throw new NotFoundException("That job");
        if (position.Stage == PositionStages.Closed)
        {
            position.Stage = position.OfferAt is not null ? PositionStages.Offer
                : position.InterviewAt is not null ? PositionStages.Interviewing
                : position.AppliedAt is not null ? PositionStages.Applied : PositionStages.Saved;
            position.ClosedAt = null;
            position.StageChangedAt = UtcNow;
            await db.SaveChangesAsync(ct);
        }
        return await GetAsync(id, ct);
    }

    public async Task<PositionDto> CreateAsync(CreatePositionRequest request, CancellationToken ct)
    {
        var title = ProfileRules.CleanLine(request.Title);
        var client = ProfileRules.CleanLine(request.ClientName);
        var description = TextSanitizer.MultiLine(request.Description);

        var errors = new ValidationErrors();
        if (title is null) errors.Add("title", "Enter the job title.");
        else if (title.Length > PositionLimits.MaxTitle) errors.Add("title", $"Job title must be {PositionLimits.MaxTitle} characters or fewer.");
        if (client is { Length: > PositionLimits.MaxClient }) errors.Add("clientName", $"Company name must be {PositionLimits.MaxClient} characters or fewer.");
        if (description.Length < PositionLimits.MinDescription) errors.Add("description", "Paste the job description (at least a few sentences).");
        else if (description.Length > PositionLimits.MaxDescription) errors.Add("description", $"The job description must be {PositionLimits.MaxDescription:N0} characters or fewer.");

        var keywords = (request.Keywords ?? []).Select(ProfileRules.CleanLine).Where(k => k is not null).Select(k => k!)
            .Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        if (keywords.Count > PositionLimits.MaxKeywords) errors.Add("keywords", $"Give at most {PositionLimits.MaxKeywords} keywords.");
        else if (keywords.Any(k => k.Length > PositionLimits.MaxKeyword)) errors.Add("keywords", $"Each keyword must be {PositionLimits.MaxKeyword} characters or fewer.");
        var notes = TextSanitizer.MultiLine(request.Notes);
        if (notes.Length > PositionLimits.MaxNotes) errors.Add("notes", $"Notes must be {PositionLimits.MaxNotes:N0} characters or fewer.");
        if (request.PageTarget is < 1 or > Exports.BusinessObjects.PageFit.MaxPages) errors.Add("pageTarget", "Choose 1, 2 or 3 pages.");
        // The posting's address is shown as a link to open: only an ordinary web address is kept.
        // The one rule for a link a person gives: http or https only, no user name or password in it, no bare IP address.
        var (applyUrl, applyUrlError) = WebAddresses.Normalize(request.ApplyUrl, "The posting's address", max: PositionLimits.MaxApplyUrl, requireScheme: true);
        if (applyUrlError is not null) errors.Add("applyUrl", applyUrlError);
        var source = ProfileRules.CleanLine(request.Source);
        if (source is { Length: > PositionLimits.MaxSource }) errors.Add("source", $"Where the job was found must be {PositionLimits.MaxSource} characters or fewer.");
        if (!errors.IsValid) throw new ValidationFailedException(errors.ToDictionary());

        // Without an account a visitor may make a small number of jobs, and so of tailored resumes.
        if (currentUser.IsGuest && await Owned.CountAsync(ct) >= Math.Max(1, guestOptions.Value.JobsPerGuest))
            throw new AccountException(403, "account_required", "You have made your free resumes. Create an account to tailor more: it is free.");

        if (await Owned.CountAsync(ct) >= PositionLimits.MaxPositions)
            throw new StateConflictException("limit_reached", $"You can keep at most {PositionLimits.MaxPositions} positions. Delete one you no longer need.");

        var now = UtcNow;
        var position = new Position
        {
            Id = Guid.CreateVersion7(), UserId = currentUser.UserId, Title = title!, ClientName = client,
            Description = description, CreatedAt = now, UpdatedAt = now,
            KeywordsJson = keywords.Count > 0 ? JsonSerializer.Serialize(keywords, Json) : null,
            Notes = notes.Length > 0 ? notes : null, PageTarget = request.PageTarget,
            ApplyUrl = applyUrl, Source = source,
        };
        db.Positions.Add(position);
        // A listing opened earlier is kept with the job it became.
        if (!string.IsNullOrWhiteSpace(request.ListingId) && request.ListingId.Length <= 120)
            foreach (var snapshot in await db.Set<JobListingSnapshot>().Where(s => s.UserId == currentUser.UserId && s.ListingId == request.ListingId).ToListAsync(ct))
                (snapshot.PositionId, snapshot.DismissedAt) = (position.Id, null);
        await db.SaveChangesAsync(ct);
        return ToDto(position, null);
    }

    /// <summary>
    /// Deletes the position with its analyses and proposals. With <paramref name="withResumes"/>, the resumes that
    /// belong to this position alone go too: the ones tailored for it and one uploaded for it. The profile's base
    /// resume is never among them.
    /// </summary>
    public async Task DeleteAsync(Guid id, CancellationToken ct, bool withResumes = false)
    {
        // A free try has a small number of jobs: one cannot be deleted to make room for another.
        if (currentUser.IsGuest) throw new AccountException(403, "account_required", "Create an account to manage your jobs: it is free.");
        var position = await Owned.FirstOrDefaultAsync(p => p.Id == id, ct) ?? throw new NotFoundException("That job");
        var resumeIds = withResumes ? (await ResumeLinksAsync(ct)).Links.Where(l => l.PositionId == id).Select(l => l.ResumeId).Distinct().ToList() : [];
        db.Positions.Remove(position);
        // The opened search result behind a deleted job goes with it: left behind, it would come back in the Jobs list as "opened".
        db.Set<JobListingSnapshot>().RemoveRange(await db.Set<JobListingSnapshot>().Where(s => s.UserId == currentUser.UserId && s.PositionId == id).ToListAsync(ct));
        await db.SaveChangesAsync(ct);
        foreach (var resumeId in resumeIds)
        {
            try { await resumes.DeleteAsync(resumeId, ct, evenIfActive: true); }
            catch (NotFoundException) { /* already deleted from the library */ }
        }
    }

    /// <summary>Compares the position with the caller's current profile and stores the result as a new analysis.</summary>
    public async Task<JobAnalysisDto> AnalyzeAsync(Guid id, CancellationToken ct)
    {
        var position = await Owned.AsNoTracking().FirstOrDefaultAsync(p => p.Id == id, ct) ?? throw new NotFoundException("That job");
        var profile = await db.Profiles.AsNoTracking().Include(p => p.Skills).FirstOrDefaultAsync(p => p.UserId == currentUser.UserId, ct);
        var skills = (profile?.Skills ?? []).OrderBy(s => s.Position).ToList();
        if (skills.Count == 0)
            throw new StateConflictException("profile_empty", "Add your skills to your profile first, so there is something to compare this position with.");

        var warnings = new List<string>();
        var method = MethodBasic;
        string? modelName = null;
        RawAnalysis? raw = null;

        // The resume used for this position: what it states counts as covered, and it is part of what the analysis depends on.
        Resumes.DataObjects.ResumeDto? resumeInUse = null;
        if (await BaseResumeAsync(position, ct) is { } inUse)
        {
            try { resumeInUse = (await resumes.GetAsync(inUse.Id, ct)).Value; }
            catch (NotFoundException) { }
        }

        // Nothing it depends on has changed since the last AI analysis: that one is returned, and no AI call is made.
        var fingerprint = model.IsConfigured ? Fingerprint(position, skills, resumeInUse, model.ModelFor(AiTasks.Analysis)) : null;
        if (fingerprint is not null)
        {
            var same = await db.PositionAnalyses.AsNoTracking().Where(a => a.PositionId == id).OrderByDescending(a => a.CreatedAt).FirstOrDefaultAsync(ct);
            if (same is { Method: MethodAi } && same.Fingerprint == fingerprint)
                return ToDto(same, ["Nothing this analysis depends on has changed, so the earlier result is shown and no AI call was made."]);
        }

        if (model.IsConfigured && await aiBudget.AllowAsync(warnings, ct))
        {
            try
            {
                var agentProfile = new AgentProfile(profile!.CurrentTitle, profile.TargetRole, profile.Seniority,
                    skills.Select(s => new AgentProfileSkill(s.Name, s.Kind, s.Level, s.Years, s.IsTopStrength)).ToList());
                var brief = position.ClientBriefJson is null ? null : JsonSerializer.Deserialize<ClientBrief>(position.ClientBriefJson, Json)?.Summary;
                var (analysis, run) = await JobAnalysisAgent.RunAsync(model, agentProfile, position.Title, position.ClientName, position.Description, ct, brief);
                raw = analysis;
                method = MethodAi;
                modelName = model.ModelFor(AiTasks.Analysis);
                logger.LogInformation("Job analysis agent finished in {Turns} turns using tools {Tools}", run.Turns, string.Join(",", run.ToolsCalled));
            }
            catch (AiProviderException e)
            {
                await aiBudget.RefundAsync(e, ct);
                // Our own message only: no job description, profile data, key or provider response is logged.
                logger.LogWarning("Job analysis agent failed, using basic analysis instead: {Reason}", e.Message);
                warnings.Add("The AI agent was not available, so basic analysis was used. It only recognizes named skills.");
            }
        }

        raw ??= basic.Analyze(position.Description, skills.Select(s => (s.Name, s.IsTopStrength)).ToList(), related);
        // What the resume used for this position states also counts: a job tailored from an uploaded resume is
        // compared with that resume, not only with the profile's skill list.
        Func<string, bool>? inResume = null;
        if (resumeInUse is not null)
        {
            var content = resumeInUse.Content;
            inResume = skill => KeywordMatch.Covers(content, skill, reader, related);
        }
        var result = JobAnalysisRules.Enforce(raw, skills.Select(s => s.Name).ToList(), position.Description, related, inResume);
        if (result.Requirements.Count == 0) warnings.Add("No requirements were recognized in this description.");

        var row = new PositionAnalysis
        {
            Id = Guid.CreateVersion7(), PositionId = position.Id, Method = method, Model = modelName,
            MatchScore = result.MatchScore, ResultJson = JsonSerializer.Serialize(result, Json), CreatedAt = UtcNow,
            Fingerprint = method == MethodAi ? fingerprint : null,
        };
        db.PositionAnalyses.Add(row);
        await db.SaveChangesAsync(ct);
        return ToDto(row, warnings);
    }

    private static string Fingerprint(Position position, IReadOnlyList<Profiles.DataObjects.ProfileSkill> skills, Resumes.DataObjects.ResumeDto? resume, string modelName)
    {
        var text = string.Join('\u001f',
            position.Title, position.ClientName, position.Description, position.ClientBriefAt?.Ticks,
            string.Join('|', skills.Select(s => $"{s.Name};{s.Level};{s.Years};{s.IsTopStrength}")),
            resume?.Id, resume?.RevisionId, modelName);
        return Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(text)));
    }

    /// <summary>How long a client brief is used before the web is searched again for it.</summary>
    public static readonly TimeSpan BriefLifetime = TimeSpan.FromDays(30);

    /// <summary>
    /// Records the person's answer to "do you have this?" for gaps in the latest analysis. Each one they say yes
    /// to is saved in their profile as a skill (it is their statement, like any skill they add by hand), and the
    /// analysis is scored again with it. No AI is involved, and only requirements the analysis listed as gaps are
    /// accepted, so nothing else can be written to the profile this way.
    /// </summary>
    public async Task<JobAnalysisDto> ConfirmExperienceAsync(Guid id, ConfirmExperienceRequest request, CancellationToken ct)
    {
        var position = await Owned.AsNoTracking().FirstOrDefaultAsync(p => p.Id == id, ct) ?? throw new NotFoundException("That job");
        var latest = await db.PositionAnalyses.AsNoTracking().Where(a => a.PositionId == id).OrderByDescending(a => a.CreatedAt).FirstOrDefaultAsync(ct)
            ?? throw new StateConflictException("not_analysed", "Analyse this position first.");
        var analysis = JsonSerializer.Deserialize<CheckedAnalysis>(latest.ResultJson, Json) ?? throw new InvalidOperationException("Stored analysis is empty.");

        var gaps = analysis.Requirements.Where(r => r.Status == JobAnalysisRules.Missing).Select(r => r.Skill).ToHashSet(StringComparer.Ordinal);
        var chosen = (request.Have ?? []).Where(h => h is not null).Select(h => h!).Distinct(StringComparer.Ordinal).ToList();
        if (chosen.Count == 0) throw ValidationFailedException.For("have", "Tick at least one skill you have, then save.");
        if (!chosen.All(gaps.Contains)) throw ValidationFailedException.For("have", "That is not one of this position's gaps. Analyse again.");

        var profile = await db.Profiles.Include(p => p.Skills).FirstOrDefaultAsync(p => p.UserId == currentUser.UserId, ct)
            ?? throw new StateConflictException("profile_empty", "Add your skills to your profile first, so there is something to compare this position with.");
        // A profile can list the same skill under two names (".NET" and "Microsoft .NET"); the first one stands for it.
        var owned = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var skill in profile.Skills.OrderBy(s => s.Position)) owned.TryAdd(related.Canonical(skill.Name), skill.Name);
        var next = profile.Skills.Count == 0 ? 0 : profile.Skills.Max(s => s.Position) + 1;
        var named = new Dictionary<string, string>(StringComparer.Ordinal); // requirement → the profile skill that now covers it
        foreach (var requirement in chosen)
        {
            // Saved without a list of versions or an aside: "Angular 4.0/7.0" becomes "Angular".
            var name = ProfileRules.CleanLine(KeywordMatch.Core(requirement)) ?? requirement;
            if (name.Length > ProfileLimits.MaxSkillName) name = name[..ProfileLimits.MaxSkillName].TrimEnd();
            if (!owned.TryGetValue(related.Canonical(name), out var existing))
            {
                if (profile.Skills.Count >= ProfileLimits.MaxSkills)
                    throw new StateConflictException("limit_reached", $"Your profile can hold at most {ProfileLimits.MaxSkills} skills. Remove one you no longer need.");
                var added = new Profiles.DataObjects.ProfileSkill
                {
                    Id = Guid.CreateVersion7(), ProfileId = profile.Id, Name = name, Position = next++, Source = SkillSources.Manual,
                    Level = SkillLevels.Intermediate, Kind = reader.FindMentions(name).Count > 0 ? SkillKinds.Technology : SkillKinds.Professional,
                };
                db.ProfileSkills.Add(added);
                profile.Skills.Add(added);
                owned[related.Canonical(name)] = existing = name;
            }
            named[requirement] = existing;
        }
        profile.UpdatedAt = UtcNow; // so the profile's version changes, as with any other edit

        var requirements = analysis.Requirements
            .Select(r => named.TryGetValue(r.Skill, out var skill) ? r with { Status = JobAnalysisRules.Have, ProfileSkill = skill } : r).ToList();
        var result = analysis with { MatchScore = JobAnalysisRules.Score(requirements), Requirements = requirements };
        var row = new PositionAnalysis
        {
            Id = Guid.CreateVersion7(), PositionId = position.Id, Method = latest.Method, Model = latest.Model,
            MatchScore = result.MatchScore, ResultJson = JsonSerializer.Serialize(result, Json), CreatedAt = UtcNow,
        };
        db.PositionAnalyses.Add(row);
        await db.SaveChangesAsync(ct);
        return ToDto(row, []);
    }

    /// <summary>
    /// Looks the position's client up on the web and stores a checked brief on the position. Only the client
    /// name and job title leave the system. There is no non-AI fallback: without a provider this is unavailable.
    /// </summary>
    /// <param name="fresh">
    /// True to search the web again. Otherwise a brief already held for this position, or for another of the
    /// person's positions with the same client, is used when it is less than <see cref="BriefLifetime"/> old.
    /// </param>
    public async Task<ClientBriefDto> ResearchClientAsync(Guid id, CancellationToken ct, bool fresh = false)
    {
        var position = await Owned.FirstOrDefaultAsync(p => p.Id == id, ct) ?? throw new NotFoundException("That job");
        if (string.IsNullOrWhiteSpace(position.ClientName))
            throw new StateConflictException("client_missing", "This position has no company name to research.");

        if (!fresh)
        {
            var since = UtcNow - BriefLifetime;
            if (position.ClientBriefJson is not null && position.ClientBriefAt >= since) return ToBriefDto(position)!;
            var name = position.ClientName;
            var other = await Owned.AsNoTracking()
                .Where(p => p.Id != id && p.ClientName == name && p.ClientBriefJson != null && p.ClientBriefAt >= since)
                .OrderByDescending(p => p.ClientBriefAt).FirstOrDefaultAsync(ct);
            if (other is not null)
            {
                position.ClientBriefJson = other.ClientBriefJson;
                position.ClientBriefModel = other.ClientBriefModel;
                position.ClientBriefAt = other.ClientBriefAt;
                position.UpdatedAt = UtcNow;
                await db.SaveChangesAsync(ct);
                return ToBriefDto(position)!;
            }
        }
        if (!researcher.IsConfigured)
            throw new AiUnavailableException("Company research needs the AI provider, which is not configured.");

        if (await aiBudget.TryUseAsync(ct) is { } refused)
            throw new AccountException(429, "ai_limit_reached", refused == Ai.Managers.AiBudget.UnconfirmedMessage
                ? "Confirm your email address to use company research: open the link we emailed you."
                : refused.Replace(", so the built-in rules were used instead", ", and company research needs it"));

        ClientBrief brief;
        try
        {
            var (text, sources) = await researcher.ResearchAsync(position.ClientName, position.Title, ct);
            brief = ClientBriefRules.Clean(text, sources);
        }
        catch (AiProviderException e)
        {
            await aiBudget.RefundAsync(e, ct);
            logger.LogWarning("Client research failed: {Reason}", e.Message);
            throw new AiUnavailableException("The company could not be researched just now. Try again in a moment.");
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

    /// <summary>
    /// How the current user's resumes relate to their jobs: the profile's base resume, each resume created by
    /// tailoring and each resume uploaded for one job. Only the user's own positions are looked at.
    /// </summary>
    public async Task<ResumeLinksDto> ResumeLinksAsync(CancellationToken ct)
    {
        var profileBase = await db.Profiles.AsNoTracking().Where(p => p.UserId == currentUser.UserId).Select(p => p.BaseResumeId).FirstOrDefaultAsync(ct);
        var positions = await Owned.AsNoTracking().Select(p => new { p.Id, p.Title, p.ClientName, p.BaseResumeId, p.CreatedAt }).ToListAsync(ct);
        var ids = positions.Select(p => p.Id).ToList();
        var results = await db.PositionTailorings.AsNoTracking().Where(t => ids.Contains(t.PositionId) && t.ResultResumeId != null)
            .Select(t => new { t.PositionId, ResumeId = t.ResultResumeId!.Value, At = t.DecidedAt ?? t.CreatedAt }).ToListAsync(ct);
        var byId = positions.ToDictionary(p => p.Id);

        var links = results.Select(r => new ResumeLinkDto(r.ResumeId, r.PositionId, byId[r.PositionId].Title, byId[r.PositionId].ClientName, "tailored", r.At))
            .Concat(positions.Where(p => p.BaseResumeId is not null && p.BaseResumeId != profileBase)
                .Select(p => new ResumeLinkDto(p.BaseResumeId!.Value, p.Id, p.Title, p.ClientName, "source", p.CreatedAt)))
            .OrderByDescending(l => l.At)
            // Times are stored in UTC; saying so lets the page show them in the person's own time zone.
            .Select(l => l with { At = DateTime.SpecifyKind(l.At, DateTimeKind.Utc) }).ToList();
        return new ResumeLinksDto(profileBase, links);
    }

    /// <summary>
    /// Which resume tailoring for this position starts from: the one uploaded for it if it still exists,
    /// otherwise the profile's base resume, otherwise none.
    /// </summary>
    public async Task<PositionBaseResumeDto?> BaseResumeAsync(Position position, CancellationToken ct)
    {
        var profileBase = await db.Profiles.AsNoTracking().Where(p => p.UserId == currentUser.UserId).Select(p => p.BaseResumeId).FirstOrDefaultAsync(ct);
        var ids = new[] { position.BaseResumeId, profileBase }.Where(id => id is not null).Select(id => id!.Value).ToList();
        if (ids.Count == 0) return null;
        var found = await db.Resumes.AsNoTracking().Where(r => ids.Contains(r.Id) && r.UserId == currentUser.UserId)
            .Select(r => new { r.Id, r.Name }).ToListAsync(ct);
        foreach (var id in ids)
            if (found.FirstOrDefault(r => r.Id == id) is { } resume)
                return new PositionBaseResumeDto(resume.Id, resume.Name, id == position.BaseResumeId);
        return null;
    }

    private static PositionDto ToDto(Position p, JobAnalysisDto? analysis) =>
        new(p.Id, p.Title, p.ClientName, p.Description, p.CreatedAt, analysis, ToBriefDto(p)) { Keywords = Keywords(p), Notes = p.Notes, ApplyUrl = p.ApplyUrl, Source = p.Source, Stage = p.Stage, PageTarget = p.PageTarget, Experiences = JobExperiences.Read(p.ExtraExperienceJson) };

    public static IReadOnlyList<string> Keywords(Position p) =>
        p.KeywordsJson is null ? [] : JsonSerializer.Deserialize<List<string>>(p.KeywordsJson, Json) ?? [];

    private static JobAnalysisDto ToDto(PositionAnalysis row, IReadOnlyList<string> warnings)
    {
        var r = JsonSerializer.Deserialize<CheckedAnalysis>(row.ResultJson, Json)
            ?? throw new InvalidOperationException("Stored analysis is empty.");
        return new JobAnalysisDto(row.Id, row.MatchScore, r.Summary, r.Requirements, r.StrengthsToLead, r.Keywords, row.Method, row.Model, row.CreatedAt, warnings);
    }
}
