using System.Security.Cryptography;
using System.Text.Json;
using CareerStudio.Modules.Exports.Managers;
using CareerStudio.Modules.Identity.Managers;
using CareerStudio.Modules.Inbox.BusinessObjects;
using CareerStudio.Modules.Inbox.DataObjects;
using CareerStudio.Modules.Inbox.ExternalServices;
using CareerStudio.Modules.Jobs.BusinessObjects;
using CareerStudio.Modules.Jobs.DataObjects;
using CareerStudio.Modules.Jobs.Managers;
using CareerStudio.Modules.Shared;
using CareerStudio.Modules.Shared.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace CareerStudio.Modules.Inbox.Managers;

/// <summary>The steps of preparing a reply, in order, as they are reported while it runs.</summary>
public static class PrepareSteps
{
    public const string Job = "job";
    public const string Match = "match";
    public const string Tailoring = "tailoring";
    public const string Reply = "reply";
    public const string Draft = "draft";
    public static readonly IReadOnlyList<string> All = [Job, Match, Tailoring, Reply, Draft];
}

/// <summary>
/// Preparing a reply to a job requirement found in email (ADR 0039, addendum): the requirement becomes one of
/// the person's jobs, their resume is tailored to it, a reply is written, and the reply is left in their own
/// Gmail as a draft, in the recruiter's conversation, with the resume attached.
///
/// Two things are never done here. Nothing is sent: a draft waits for the person, who sends it themselves in
/// Gmail. And nothing new is said about the person: the tailoring uses only the changes that reword, reorder or
/// trim what their resume already says; a new point or a skill outside their profile is left for them to answer.
/// Every step that already has a result is not done again, so asking twice costs nothing more.
/// </summary>
public sealed class MailPrepManager(
    CareerStudioDbContext db, ICurrentUser currentUser, MailIntake intake, MailManager mail, PositionManager positions, TailoringManager tailoring, ReplyManager replies,
    DownloadManager downloads, IGmailClient gmail, TokenVault vault, TimeProvider clock, ILogger<MailPrepManager> logger)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static IReadOnlyList<string> Notes(string? json)
    {
        if (json is null) return [];
        try { return JsonSerializer.Deserialize<List<string>>(json, Json) ?? []; }
        catch (JsonException) { return []; }
    }

    /// <summary>The changes that may be used without asking: everything that says nothing new about the person.</summary>
    public static List<string> SafeChanges(IReadOnlyList<TailoringChangeDto> changes) =>
        changes.Where(c => c.Type is not (ChangeTypes.AddBullet or ChangeTypes.SuggestSkill) && !(c.Type == ChangeTypes.RemoveBullet && c.ForNewPoints)).Select(c => c.Id).ToList();

    public async Task<JobLeadDto> PrepareAsync(Guid leadId, CancellationToken ct, IProgress<string>? progress = null)
    {
        if (currentUser.IsGuest) throw new AccountException(403, "account_required", "Create an account to have replies prepared for you: it is free.");
        var notes = new List<string>();

        progress?.Report(PrepareSteps.Job);
        // 1. It becomes one of the person's jobs (or already is).
        var positionId = (await mail.AddAsync(leadId, ct)).PositionId!.Value;

        progress?.Report(PrepareSteps.Match);
        // 2. How the job compares with the profile, so the reply can say where the fit is. Not having it is not fatal.
        var position = await positions.GetAsync(positionId, ct);
        if (position.Analysis is null)
        {
            try { await positions.AnalyzeAsync(positionId, ct); }
            catch (AppException e) { logger.LogInformation("A requirement was prepared without a match: {Code}", e.Code); }
        }

        progress?.Report(PrepareSteps.Tailoring);
        // 3. The resume, tailored with the changes that need no answer. The rest waits for the person.
        var latest = await tailoring.LatestAsync(positionId, ct);
        if (latest?.TailoredResume is null)
        {
            try
            {
                var proposal = latest is { Status: TailoringStatus.Proposed } ? latest : await tailoring.ProposeAsync(positionId, ct);
                var safe = SafeChanges(proposal.Changes);
                var waiting = proposal.Changes.Count(c => c.Type is ChangeTypes.AddBullet or ChangeTypes.SuggestSkill);
                if (safe.Count > 0)
                {
                    await tailoring.ApplyAsync(positionId, proposal.Id, new ApplyTailoringRequest(safe), ct);
                    if (waiting > 0)
                        notes.Add($"{waiting} suggested {(waiting == 1 ? "addition was" : "additions were")} left out of the resume because {(waiting == 1 ? "it says" : "they say")} something your resume does not say today. Answer {(waiting == 1 ? "it" : "them")} on the job's Tailor tab if you want {(waiting == 1 ? "it" : "them")} in.");
                }
                else notes.Add("Your resume was not changed for this job: nothing could be reworded without your answer. The resume attached is the one you uploaded.");
            }
            catch (AppException e) when (e.Code == "base_resume_missing")
            {
                throw new AccountException(409, "base_resume_missing", "Upload your resume on your profile first: a reply is prepared with your resume attached.");
            }
            catch (AppException e)
            {
                logger.LogWarning("A resume could not be tailored while preparing a reply: {Code}", e.Code);
                notes.Add("Your resume could not be tailored for this job just now. The resume attached is the one you uploaded.");
            }
        }

        progress?.Report(PrepareSteps.Reply);
        // 4. The reply, written from the recruiter's email and the person's own facts.
        var lead = await db.Set<JobLead>().FirstAsync(l => l.Id == leadId && l.UserId == currentUser.UserId, ct);
        var theirEmail = lead.Description.Length > ReplyAgent.MaxRecruiterEmail ? lead.Description[..ReplyAgent.MaxRecruiterEmail] : lead.Description;
        var reply = await replies.WriteAsync(positionId, new WriteReplyRequest(theirEmail), ct);
        if (reply.ToFill.Count > 0) notes.Add($"Fill in before sending: {string.Join("; ", reply.ToFill)}. These are marked in [square brackets] in the reply.");
        notes.AddRange(reply.Warnings);

        progress?.Report(PrepareSteps.Draft);
        // 5. The draft, in the person's own Gmail. If it cannot be made, the reply is still on the job's Reply tab.
        var settings = await intake.SettingsAsync(currentUser.UserId, ct);
        lead.DraftId = null;
        if (settings.GmailToken is null || !settings.GmailCanDraft)
            notes.Add(settings.GmailToken is null ? "Gmail is not connected, so no draft was made. The reply is on the job's Reply tab." : "Gmail is connected for reading only, so no draft was made. Connect Gmail again and allow drafts; the reply is on the job's Reply tab.");
        else
        {
            var own = new[] { settings.GmailAddress, await db.Users.AsNoTracking().Where(u => u.Id == currentUser.UserId).Select(u => u.Email).FirstOrDefaultAsync(ct) };
            // Who it goes to: where they asked replies to go, else who sent it, else an address found in their email. Never the person themselves.
            var to = new[] { lead.ReplyTo, lead.FromAddress, reply.To }.Select(DraftMime.Address).FirstOrDefault(a => a is not null && !own.Contains(a, StringComparer.OrdinalIgnoreCase));
            if (to is null) notes.Add("No draft was made: the recruiter's address could not be found in the email. The reply is on the job's Reply tab.");
            else
            {
                try
                {
                    DraftAttachment? attachment = null;
                    if (reply.ResumeId is { } resumeId)
                    {
                        var file = await downloads.DownloadAsync(resumeId, DownloadFormats.Word, ct);
                        attachment = new DraftAttachment(file.FileName, file.ContentType, file.Bytes);
                    }
                    else notes.Add("No resume is attached: none was found for this job.");
                    // In their conversation the subject is theirs, so mail programs keep the two together.
                    var subject = lead.Source == "gmail" && lead.Subject.Length > 0 ? (lead.Subject.StartsWith("re:", StringComparison.OrdinalIgnoreCase) ? lead.Subject : "Re: " + lead.Subject) : reply.Subject;
                    lead.DraftId = await gmail.CreateDraftAsync(vault.Open(settings.GmailToken), new DraftEmail(to, subject, reply.Body, lead.GmailThreadId, lead.MessageIdHeader, attachment), ct);
                }
                catch (GmailException e)
                {
                    if (e.Reconnect) (settings.GmailProblem, settings.GmailCanDraft) = ("Google no longer accepts the connection. Connect Gmail again.", false);
                    notes.Add("The draft could not be put in Gmail just now. The reply is on the job's Reply tab.");
                }
                catch (CryptographicException)
                {
                    settings.GmailProblem = "The connection can no longer be read. Connect Gmail again.";
                    notes.Add("The draft could not be put in Gmail: connect Gmail again. The reply is on the job's Reply tab.");
                }
            }
        }

        (lead.PreparedAt, lead.PrepNotesJson) = (clock.GetUtcNow().UtcDateTime, JsonSerializer.Serialize(notes.Distinct().Take(8).ToList(), Json));
        await db.SaveChangesAsync(ct);
        return await mail.LeadAsync(leadId, ct);
    }
}
