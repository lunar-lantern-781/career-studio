using CareerStudio.Modules.Identity.Managers;
using CareerStudio.Modules.Inbox.DataObjects;
using CareerStudio.Modules.Jobs.DataObjects;
using CareerStudio.Modules.Network.DataObjects;
using CareerStudio.Modules.Shared;
using CareerStudio.Modules.Shared.Persistence;
using Microsoft.EntityFrameworkCore;

namespace CareerStudio.Modules.Jobs.Managers;

/// <summary>
/// What Today shows in numbers, counted from what the person's account really holds and with the definitions the start page
/// has always used for "Needs you": nothing is guessed, and nothing here is stored.
/// </summary>
public sealed class TodayManager(ICareerStudioDb db, ICurrentUser currentUser, JobSearchManager search, TimeProvider clock)
{
    public async Task<TodayDto> GetAsync(DateTime? endOfDay, CancellationToken ct)
    {
        if (currentUser.IsGuest) throw new AccountException(403, "account_required", "Create an account to see what needs you: it is free.");
        var me = currentUser.UserId;
        var now = clock.GetUtcNow().UtcDateTime;
        // "Today" ends where the person's own day ends: the page says when. Without it, the end of the day in UTC.
        var limit = endOfDay is { } given ? (given.Kind == DateTimeKind.Unspecified ? DateTime.SpecifyKind(given, DateTimeKind.Utc) : given.ToUniversalTime()) : now.Date.AddDays(1).AddTicks(-1);
        if (limit < now.AddDays(-1) || limit > now.AddDays(2)) limit = now.Date.AddDays(1).AddTicks(-1);

        var jobs = await db.Positions.AsNoTracking().Where(p => p.UserId == me)
            .Select(p => new { p.Id, p.Stage, HasReply = p.ReplyJson != null, Tailored = db.PositionTailorings.Any(t => t.PositionId == p.Id && t.ResultResumeId != null && db.Resumes.Any(r => r.Id == t.ResultResumeId && r.UserId == me)) })
            .ToListAsync(ct);
        var interviews = jobs.Count(j => j.Stage == PositionStages.Interviewing);
        var toTailor = jobs.Count(j => j.Stage == PositionStages.Saved && !j.Tailored);
        var followUps = await db.Set<ContactReminder>().AsNoTracking().CountAsync(r => r.UserId == me && r.DoneAt == null && r.DueAt <= limit, ct);

        // A job made from an email whose reply has not been written yet. One already counted as waiting for its resume is not counted twice.
        var fromEmail = (await db.Set<JobLead>().AsNoTracking().Where(l => l.UserId == me && l.Status == LeadStatus.Added && l.PositionId != null).Select(l => l.PositionId!.Value).ToListAsync(ct)).ToHashSet();
        var replies = jobs.Count(j => fromEmail.Contains(j.Id) && !j.HasReply && j.Stage is PositionStages.Saved or PositionStages.Applied && j.Tailored);

        var newEmails = await db.Set<JobLead>().AsNoTracking().CountAsync(l => l.UserId == me && l.Status == LeadStatus.New, ct);
        var latest = await search.LatestAsync(ct);
        var newListings = latest.Items.Count;
        return new TodayDto(
            new NeedsYouDto(interviews + followUps + toTailor + replies, interviews, followUps, toTailor, replies),
            new NewJobsDto(newListings + newEmails, newListings, newEmails));
    }
}

/// <summary>The things that need the person today. <c>Total</c> is what the bar's count shows.</summary>
/// <param name="Interviews">Jobs at the interview stage.</param>
/// <param name="FollowUps">Reminders to follow up that are due by the end of today and not done.</param>
/// <param name="ToTailor">Saved jobs with no tailored resume yet.</param>
/// <param name="RepliesToWrite">Jobs made from an email, with a tailored resume, whose reply has not been written.</param>
public sealed record NeedsYouDto(int Total, int Interviews, int FollowUps, int ToTailor, int RepliesToWrite);

/// <param name="Listings">The newest kept listings for the person's opening search that they have not dismissed (at most five, as the page shows).</param>
/// <param name="Emails">Job requirements found in their email and not yet added or dismissed.</param>
public sealed record NewJobsDto(int Total, int Listings, int Emails);

/// <summary>Today in numbers. The bar counts <c>NeedsYou.Total</c> only; new jobs are shown on the page but not counted.</summary>
public sealed record TodayDto(NeedsYouDto NeedsYou, NewJobsDto NewJobs);
