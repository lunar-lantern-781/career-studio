using System.Text.Json;
using CareerStudio.Modules.Ai.ExternalServices;
using CareerStudio.Modules.Identity.Managers;
using CareerStudio.Modules.Jobs.BusinessObjects;
using CareerStudio.Modules.Jobs.DataObjects;
using CareerStudio.Modules.Resumes.BusinessObjects;
using CareerStudio.Modules.Resumes.DataObjects;
using CareerStudio.Modules.Resumes.Managers;
using CareerStudio.Modules.Shared;
using CareerStudio.Modules.Shared.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace CareerStudio.Modules.Jobs.Managers;

/// <summary>
/// Replies to recruiters: the person's standing answers, and a reply written for one position. Everything is
/// scoped to the current user. Nothing is sent anywhere by this class: it only writes text for the person to send.
/// </summary>
public sealed class ReplyManager(ICareerStudioDb db, ICurrentUser currentUser, IAgentModel model, Ai.Managers.AiBudget aiBudget, ResumeManager resumes, TimeProvider clock, ILogger<ReplyManager> logger)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private sealed record StoredReply(string Subject, string Body, string? To, IReadOnlyList<string> ToFill, IReadOnlyList<string> Warnings, string Method, string? Model, DateTime CreatedAt);

    public async Task<ReplyDetails> GetDetailsAsync(CancellationToken ct) =>
        await db.Profiles.AsNoTracking().Where(p => p.UserId == currentUser.UserId)
            .Select(p => new ReplyDetails(p.WorkAuthorization, p.Availability, p.LocationPreference)).FirstOrDefaultAsync(ct) ?? ReplyDetails.None;

    public async Task<ReplyDetails> SaveDetailsAsync(ReplyDetails details, CancellationToken ct)
    {
        var clean = new ReplyDetails(Clean(details.WorkAuthorization, "workAuthorization"), Clean(details.Availability, "availability"), Clean(details.Location, "location"));
        var profile = await db.Profiles.FirstOrDefaultAsync(p => p.UserId == currentUser.UserId, ct);
        if (profile is null)
        {
            var now = clock.GetUtcNow().UtcDateTime;
            profile = new Profiles.DataObjects.Profile { Id = Guid.CreateVersion7(), UserId = currentUser.UserId, CreatedAt = now, UpdatedAt = now };
            db.Profiles.Add(profile);
        }
        (profile.WorkAuthorization, profile.Availability, profile.LocationPreference) = (clean.WorkAuthorization, clean.Availability, clean.Location);
        await db.SaveChangesAsync(ct);
        return clean;
    }

    private static string? Clean(string? value, string field)
    {
        var text = TextSanitizer.SingleLine(value);
        if (text.Length > ReplyDetails.MaxLength) throw ValidationFailedException.For(field, $"Keep this to {ReplyDetails.MaxLength} characters. It is now {text.Length}.");
        return text.Length == 0 ? null : text;
    }

    /// <summary>The recruiter's email and the stored reply for a position, with the resume to attach as it stands now.</summary>
    public async Task<PositionReplyDto> GetAsync(Guid positionId, CancellationToken ct)
    {
        var position = await db.Positions.AsNoTracking().FirstOrDefaultAsync(p => p.Id == positionId && p.UserId == currentUser.UserId, ct) ?? throw new NotFoundException("That job");
        var stored = position.ReplyJson is null ? null : JsonSerializer.Deserialize<StoredReply>(position.ReplyJson, Json);
        var source = await PositionSourceEmail.LoadAsync(db, currentUser.UserId, positionId, ct);
        var (sentState, earlierSends) = await PositionSourceEmail.SentAsync(db, currentUser.UserId, positionId, stored?.CreatedAt, ct);
        var sentAt = position.ReplySentAt is { } sent ? DateTime.SpecifyKind(sent, DateTimeKind.Utc) : (DateTime?)null;
        if (stored is null) return new PositionReplyDto(position.RecruiterEmail, null) { SourceEmail = source, SentAt = sentAt, ReplySent = sentState, EarlierSends = earlierSends };
        var resume = await ResumeForAsync(position, ct);
        return new PositionReplyDto(position.RecruiterEmail, new ReplyDto(stored.Subject, stored.Body, stored.To, stored.ToFill, stored.Warnings, stored.Method, stored.Model,
            DateTime.SpecifyKind(stored.CreatedAt, DateTimeKind.Utc), resume?.Id, resume?.Name)) { SourceEmail = source, SentAt = sentAt, ReplySent = sentState, EarlierSends = earlierSends };
    }

    /// <summary>
    /// "You said you sent it": the person says they sent the stored reply (or takes that back). Only their word is kept, with the
    /// date they give (now if none); nothing is sent from here. There must be a stored reply to say it of.
    /// </summary>
    public async Task<PositionReplyDto> SetSentAsync(Guid positionId, SetReplySentRequest? request, CancellationToken ct)
    {
        if (request?.Sent is null) throw ValidationFailedException.For("sent", "Say whether you sent it.");
        var position = await db.Positions.FirstOrDefaultAsync(p => p.Id == positionId && p.UserId == currentUser.UserId, ct) ?? throw new NotFoundException("That job");
        if (position.ReplyJson is null) throw new StateConflictException("no_reply", "There is no reply for this job yet. Write one first.");
        var now = clock.GetUtcNow().UtcDateTime;
        if (request.Sent == true)
        {
            var on = request.On is { } given ? (given.Kind == DateTimeKind.Unspecified ? DateTime.SpecifyKind(given, DateTimeKind.Utc) : given.ToUniversalTime()) : now;
            if (on > now.AddDays(1) || on < now.AddYears(-2)) throw ValidationFailedException.For("on", "Give the day you sent it: within the last two years, and not a day that has not come yet.");
            position.ReplySentAt = on;
        }
        else position.ReplySentAt = null;
        await db.SaveChangesAsync(ct);
        return await GetAsync(positionId, ct);
    }

    /// <summary>Writes a reply for the position and keeps it (with the recruiter's email, if one was given) in place of any earlier one.</summary>
    public async Task<ReplyDto> WriteAsync(Guid positionId, WriteReplyRequest request, CancellationToken ct)
    {
        var position = await db.Positions.FirstOrDefaultAsync(p => p.Id == positionId && p.UserId == currentUser.UserId, ct) ?? throw new NotFoundException("That job");
        var recruiterEmail = TextSanitizer.MultiLine(request.RecruiterEmail).Trim();
        if (recruiterEmail.Length > ReplyAgent.MaxRecruiterEmail)
            throw ValidationFailedException.For("recruiterEmail", $"The email is too long. Paste at most {ReplyAgent.MaxRecruiterEmail:N0} characters: the part with their questions is enough.");
        var pasted = recruiterEmail.Length == 0 ? null : recruiterEmail;

        var profile = await db.Profiles.AsNoTracking().Include(p => p.Skills).FirstOrDefaultAsync(p => p.UserId == currentUser.UserId, ct);
        var resume = await ResumeForAsync(position, ct);
        var contact = resume?.Content.Contact;
        var analysis = await db.PositionAnalyses.AsNoTracking().Where(a => a.PositionId == positionId).OrderByDescending(a => a.CreatedAt).Select(a => a.ResultJson).FirstOrDefaultAsync(ct);
        var covered = analysis is null ? [] : (JsonSerializer.Deserialize<CheckedAnalysis>(analysis, Json)?.Requirements ?? [])
            .Where(r => r.Status == "have").Select(r => r.Skill).Take(20).ToList();

        var facts = new ReplyFacts(
            profile?.CurrentTitle,
            resume?.Content.Sections.Where(s => s.Type == SectionTypes.Summary).SelectMany(s => s.Entries).Select(e => e.Field(SectionTypes.Fields.Text)).FirstOrDefault(t => t.Length > 0),
            resume is null ? [] : resume.Content.Sections.Where(s => s.Type == SectionTypes.Experience).SelectMany(s => s.Entries).Take(8).Select(Line).Where(l => l.Length > 0).ToList(),
            covered,
            (profile?.Skills ?? []).OrderByDescending(s => s.IsTopStrength).ThenBy(s => s.Position).Take(12).Select(s => s.Name).ToList(),
            new ReplyDetails(profile?.WorkAuthorization, profile?.Availability, profile?.LocationPreference),
            resume is not null)
        {
            // What they did at their latest positions, so the reply can show the fit and not only claim it.
            Work = WorkOf(resume),
        };

        var warnings = new List<string>();
        var method = PositionManager.MethodBasic;
        string? modelName = null;
        RawReply? raw = null;
        if (model.IsConfigured && await aiBudget.AllowAsync(warnings, ct))
        {
            try
            {
                raw = await ReplyAgent.RunAsync(model, facts, position.Title, position.ClientName, position.Description, pasted, ct);
                method = PositionManager.MethodAi;
                modelName = model.ModelFor(AiTasks.Reply);
            }
            catch (AiProviderException e)
            {
                await aiBudget.RefundAsync(e, ct);
                // Our own message only: nothing from the email, the job or the person is logged.
                logger.LogWarning("Reply agent failed, using the basic reply instead: {Reason}", e.Message);
                warnings.Add("The AI agent was not available, so this is a general note. It does not answer the recruiter's questions one by one.");
            }
        }
        raw ??= ReplyRules.Basic(position.Title, position.ClientName, facts, pasted);
        raw = ReplyRules.WithWorkAuthorization(raw, facts.Details.WorkAuthorization);

        var finished = ReplyRules.Finish(raw, position.Title, contact?.FullName is { Length: > 0 } name ? name : profile?.FullName, contact?.Phone, contact?.Email,
            [pasted, position.Description, position.Title, ReplyAgent.CandidateJson(facts)]);
        warnings.AddRange(finished.Warnings);
        var to = ReplyRules.Recipient(pasted, [contact?.Email]);
        var now = clock.GetUtcNow().UtcDateTime;

        position.RecruiterEmail = pasted;
        position.ReplyJson = JsonSerializer.Serialize(new StoredReply(finished.Subject, finished.Body, to, finished.ToFill, warnings, method, modelName, now), Json);
        await db.SaveChangesAsync(ct);
        return new ReplyDto(finished.Subject, finished.Body, to, finished.ToFill, warnings, method, modelName, DateTime.SpecifyKind(now, DateTimeKind.Utc), resume?.Id, resume?.Name);
    }

    /// <summary>
    /// The facts a message about a job may be written from (ADR 0051): the same as a reply's, from the resume that goes
    /// with the job (or, with no job, the profile's base resume), with the person's own name and contact details for
    /// the signature. Only the current user's.
    /// </summary>
    public async Task<(ReplyFacts Facts, ResumeDto? Resume, string? FullName, string? Phone, string? Email)> FactsAsync(Position? position, CancellationToken ct)
    {
        var profile = await db.Profiles.AsNoTracking().Include(p => p.Skills).FirstOrDefaultAsync(p => p.UserId == currentUser.UserId, ct);
        ResumeDto? resume = null;
        if (position is not null) resume = await ResumeForAsync(position, ct);
        else if (profile?.BaseResumeId is { } baseId)
        {
            try { resume = (await resumes.GetAsync(baseId, ct)).Value; }
            catch (NotFoundException) { }
        }
        var covered = new List<string>();
        if (position is not null)
        {
            var analysis = await db.PositionAnalyses.AsNoTracking().Where(a => a.PositionId == position.Id).OrderByDescending(a => a.CreatedAt).Select(a => a.ResultJson).FirstOrDefaultAsync(ct);
            if (analysis is not null) covered = (JsonSerializer.Deserialize<CheckedAnalysis>(analysis, Json)?.Requirements ?? []).Where(r => r.Status == "have").Select(r => r.Skill).Take(20).ToList();
        }
        var facts = new ReplyFacts(
            profile?.CurrentTitle,
            resume?.Content.Sections.Where(s => s.Type == SectionTypes.Summary).SelectMany(s => s.Entries).Select(e => e.Field(SectionTypes.Fields.Text)).FirstOrDefault(t => t.Length > 0),
            resume is null ? [] : resume.Content.Sections.Where(s => s.Type == SectionTypes.Experience).SelectMany(s => s.Entries).Take(8).Select(Line).Where(l => l.Length > 0).ToList(),
            covered,
            (profile?.Skills ?? []).OrderByDescending(s => s.IsTopStrength).ThenBy(s => s.Position).Take(12).Select(s => s.Name).ToList(),
            new ReplyDetails(profile?.WorkAuthorization, profile?.Availability, profile?.LocationPreference),
            resume is not null)
        { Work = WorkOf(resume) };
        var contact = resume?.Content.Contact;
        return (facts, resume, contact?.FullName is { Length: > 0 } name ? name : profile?.FullName, contact?.Phone, contact?.Email);
    }

    /// <summary>What the person did at their latest positions, in the words of the resume that goes with this position.</summary>
    public async Task<IReadOnlyList<ReplyWork>> WorkForAsync(Position position, CancellationToken ct) => WorkOf(await ResumeForAsync(position, ct));

    private static IReadOnlyList<ReplyWork> WorkOf(ResumeDto? resume) => resume is null ? []
        : resume.Content.Sections.Where(s => s.Type == SectionTypes.Experience).SelectMany(s => s.Entries).Take(WorkPositions)
            .Select(e => new ReplyWork(Line(e), e.Bullets.Select(b => b.Text.Trim()).Where(t => t.Length > 0 && !TailoringRules.IsTechLine(t))
                .Take(WorkPoints).Select(t => t.Length <= WorkPointChars ? t : t[..WorkPointChars] + "…").ToList()))
            .Where(w => w.Position.Length > 0 && w.Points.Count > 0).ToList();

    /// <summary>How much of the resume's work a reply is given: enough to choose from, little enough to stay cheap.</summary>
    private const int WorkPositions = 3;
    private const int WorkPoints = 6;
    private const int WorkPointChars = 320;

    private static string Line(ResumeEntry e)
    {
        var who = string.Join(", ", new[] { e.Field(SectionTypes.Fields.Title), e.Field(SectionTypes.Fields.Employer) }.Where(v => v.Length > 0));
        var end = e.Field(SectionTypes.Fields.Current) == "true" ? "now" : e.Field(SectionTypes.Fields.End);
        var when = string.Join(" to ", new[] { e.Field(SectionTypes.Fields.Start), end }.Where(v => v.Length > 0));
        return when.Length > 0 && who.Length > 0 ? $"{who} ({when})" : who;
    }

    /// <summary>
    /// The resume that goes with a reply: the newest one tailored for the position that still exists, else the one
    /// uploaded for it, else the profile's base resume. Loaded through <see cref="ResumeManager"/>, so it is the owner's.
    /// </summary>
    private async Task<ResumeDto?> ResumeForAsync(Position position, CancellationToken ct)
    {
        var tailored = await db.PositionTailorings.AsNoTracking().Where(t => t.PositionId == position.Id && t.ResultResumeId != null)
            .OrderByDescending(t => t.DecidedAt ?? t.CreatedAt).Select(t => t.ResultResumeId).ToListAsync(ct);
        var profileBase = await db.Profiles.AsNoTracking().Where(p => p.UserId == currentUser.UserId).Select(p => p.BaseResumeId).FirstOrDefaultAsync(ct);
        foreach (var id in tailored.Append(position.BaseResumeId).Append(profileBase))
        {
            if (id is null) continue;
            try { return (await resumes.GetAsync(id.Value, ct)).Value; }
            catch (NotFoundException) { }
        }
        return null;
    }
}
