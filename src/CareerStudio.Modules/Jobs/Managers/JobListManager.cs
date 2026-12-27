using CareerStudio.Modules.Identity.Managers;
using CareerStudio.Modules.Inbox.DataObjects;
using CareerStudio.Modules.Jobs.BusinessObjects;
using CareerStudio.Modules.Jobs.DataObjects;
using CareerStudio.Modules.Jobs.ExternalServices;
using CareerStudio.Modules.Shared;
using CareerStudio.Modules.Shared.Persistence;
using Microsoft.EntityFrameworkCore;

namespace CareerStudio.Modules.Jobs.Managers;

/// <summary>One row of the Jobs list. <c>Kind</c> says which record it is, so the page knows how to open it and what a stage change or a delete means for it.</summary>
/// <param name="Kind"><c>position</c> (a job the person has: stage, delete and the job page apply), <c>lead</c> (a job email not yet added) or <c>listing</c> (a search result the person opened and has not kept).</param>
/// <param name="Source"><c>search</c>, <c>email</c> or <c>pasted</c>.</param>
/// <param name="SourceLabel">For email, who sent it; for search, where it was found when known.</param>
/// <param name="Stage">saved, applied, interviewing, offer or closed for a position; null for a lead or a listing.</param>
/// <param name="Pipeline">The stage as the track shows it (a saved job with a tailored resume is tailored); null for a lead or a listing.</param>
/// <param name="IsNew">True for a job email not yet added or dismissed: the red dot.</param>
/// <param name="KindOfJob"><c>direct</c>, <c>vendor</c> or <c>government</c>, worked out from the employer's own words (a best guess); null when it cannot be told.</param>
public sealed record JobRowDto(string Key, string Kind, Guid? PositionId, Guid? LeadId, string? ListingId, string Title, string? Company, string? Location, string Source,
    string? SourceLabel, string? Stage, string? Pipeline, bool IsNew, bool Dismissed, string? KindOfJob, DateTime At, bool HasTailored, bool HasReply);

public sealed record JobListCountsDto(int All, int Search, int Email, int Saved, int Closed);

public sealed record JobListDto(IReadOnlyList<JobRowDto> Items, int Total, int Page, int PageSize, bool HasMore, JobListCountsDto Counts);

/// <summary>SQL Server's JSON_VALUE: one short value out of a stored JSON text, read where it is stored.</summary>
public static class JsonText
{
    public static string? Value(string? json, string path) => throw new NotSupportedException("Only for use in a query.");

    /// <summary>SQL Server's ISJSON: 1 when the text is valid JSON. JSON_VALUE on text that is not fails the whole query, so only rows that pass are read.</summary>
    public static int IsJson(string? json) => throw new NotSupportedException("Only for use in a query.");
}

/// <summary>
/// The one list of the person's jobs: their jobs from every source, the job emails they have not added yet and the search results they
/// opened and have not kept. Read-only: a stage change or a delete on a row goes through the same endpoints as on the job page.
/// Only the caller's own records are read. The three kinds of record are put together, filtered, counted, ordered and paged in SQL, and
/// only the few short columns a row shows are read: never the listing's full text, and never every row to find a page of them.
/// </summary>
public sealed class JobListManager(ICareerStudioDb db, ICurrentUser currentUser)
{
    public const int DefaultPageSize = 50;
    public const int MaxPageSize = 100;
    public static readonly IReadOnlyList<string> Filters = ["all", "search", "email", "saved", "closed"];
    public static readonly IReadOnlyList<string> Kinds = [JobCategories.Direct, JobCategories.Vendor, JobCategories.Government];

    /// <summary>One row as the database gives it: the columns the page shows and the few words that decide what kind of job it is.</summary>
    private sealed class Slot
    {
        public string Kind { get; set; } = "";
        public Guid? PositionId { get; set; }
        public Guid? LeadId { get; set; }
        public string? ListingId { get; set; }
        public string Title { get; set; } = "";
        public string? Company { get; set; }
        public string? Location { get; set; }
        public string Source { get; set; } = "";
        public string? Label { get; set; }
        public string? Stage { get; set; }
        public bool Tailored { get; set; }
        public bool HasReply { get; set; }
        public bool IsNew { get; set; }
        public bool Dismissed { get; set; }
        public DateTime At { get; set; }
        // What the kind of job (direct, vendor, government) is worked out from.
        public string? KCompany { get; set; }
        public string? KSource { get; set; }
        public string? KApply { get; set; }
        public string? KEmployment { get; set; }
        public string? KSources0 { get; set; }
        public string? KSources1 { get; set; }
        public string? KSources2 { get; set; }
        public string? KSources3 { get; set; }
    }

    private IQueryable<Slot> Slots(Guid me)
    {
        // A stored listing that is not valid JSON (damaged) is left out, not allowed to fail the list; a value over 4000 characters reads as missing (JSON_VALUE's limit), and a missing title shows as "Untitled job".
        var snaps = db.Set<JobListingSnapshot>().Where(s => s.UserId == me && JsonText.IsJson(s.ListingJson) == 1);
        var leads = db.Set<JobLead>().Where(l => l.UserId == me);

        // Jobs the person has. A deleted job is simply not here. Each column that comes from the job's email or the search result it was made from
        // is its own small subquery on the newest of them, so the database can still filter, count, order and page the whole union.
        var positions = db.Positions.Where(p => p.UserId == me).Select(p => new Slot
        {
            Kind = "position", PositionId = p.Id,
            LeadId = leads.Where(l => l.PositionId == p.Id).OrderByDescending(l => l.ReceivedAt).Select(l => (Guid?)l.Id).FirstOrDefault(),
            ListingId = snaps.Where(s => s.PositionId == p.Id).OrderByDescending(s => s.LastOpenedAt).Select(s => s.ListingId).FirstOrDefault(),
            Title = p.Title,
            Company = p.ClientName ?? snaps.Where(s => s.PositionId == p.Id).OrderByDescending(s => s.LastOpenedAt).Select(s => JsonText.Value(s.ListingJson, "$.company")).FirstOrDefault(),
            Location = snaps.Where(s => s.PositionId == p.Id).OrderByDescending(s => s.LastOpenedAt).Select(s => JsonText.Value(s.ListingJson, "$.location")).FirstOrDefault()
                ?? leads.Where(l => l.PositionId == p.Id).OrderByDescending(l => l.ReceivedAt).Select(l => l.Location).FirstOrDefault(),
            Source = leads.Any(l => l.PositionId == p.Id) ? "email" : (snaps.Any(s => s.PositionId == p.Id) || p.ApplyUrl != null) ? "search" : "pasted",
            Label = leads.Any(l => l.PositionId == p.Id)
                ? leads.Where(l => l.PositionId == p.Id).OrderByDescending(l => l.ReceivedAt).Select(l => l.FromName == "" ? l.FromAddress : l.FromName).FirstOrDefault()
                : (snaps.Any(s => s.PositionId == p.Id) || p.ApplyUrl != null)
                    ? (snaps.Where(s => s.PositionId == p.Id).OrderByDescending(s => s.LastOpenedAt).Select(s => JsonText.Value(s.ListingJson, "$.source")).FirstOrDefault() ?? p.Source)
                    : null,
            Stage = p.Stage,
            Tailored = db.PositionTailorings.Any(t => t.PositionId == p.Id && t.ResultResumeId != null && db.Resumes.Any(r => r.Id == t.ResultResumeId && r.UserId == me)),
            HasReply = p.ReplyJson != null, IsNew = false, Dismissed = false, At = p.CreatedAt,
            KCompany = snaps.Any(s => s.PositionId == p.Id)
                ? snaps.Where(s => s.PositionId == p.Id).OrderByDescending(s => s.LastOpenedAt).Select(s => JsonText.Value(s.ListingJson, "$.company")).FirstOrDefault()
                : (p.ClientName ?? leads.Where(l => l.PositionId == p.Id).OrderByDescending(l => l.ReceivedAt).Select(l => l.Company ?? l.FromName).FirstOrDefault()),
            KSource = snaps.Any(s => s.PositionId == p.Id) ? snaps.Where(s => s.PositionId == p.Id).OrderByDescending(s => s.LastOpenedAt).Select(s => JsonText.Value(s.ListingJson, "$.source")).FirstOrDefault() : p.Source,
            KApply = snaps.Any(s => s.PositionId == p.Id) ? snaps.Where(s => s.PositionId == p.Id).OrderByDescending(s => s.LastOpenedAt).Select(s => JsonText.Value(s.ListingJson, "$.applyUrl")).FirstOrDefault() : p.ApplyUrl,
            KEmployment = snaps.Where(s => s.PositionId == p.Id).OrderByDescending(s => s.LastOpenedAt).Select(s => JsonText.Value(s.ListingJson, "$.employmentType")).FirstOrDefault(),
            KSources0 = snaps.Where(s => s.PositionId == p.Id).OrderByDescending(s => s.LastOpenedAt).Select(s => JsonText.Value(s.ListingJson, "$.sources[0]")).FirstOrDefault(),
            KSources1 = snaps.Where(s => s.PositionId == p.Id).OrderByDescending(s => s.LastOpenedAt).Select(s => JsonText.Value(s.ListingJson, "$.sources[1]")).FirstOrDefault(),
            KSources2 = snaps.Where(s => s.PositionId == p.Id).OrderByDescending(s => s.LastOpenedAt).Select(s => JsonText.Value(s.ListingJson, "$.sources[2]")).FirstOrDefault(),
            KSources3 = snaps.Where(s => s.PositionId == p.Id).OrderByDescending(s => s.LastOpenedAt).Select(s => JsonText.Value(s.ListingJson, "$.sources[3]")).FirstOrDefault(),
        });

        // Job emails not yet added (or dismissed).
        var emails = leads.Where(l => l.Status != LeadStatus.Added).Select(l => new Slot
        {
            Kind = "lead", PositionId = null, LeadId = l.Id, ListingId = null, Title = l.Title, Company = l.Company, Location = l.Location, Source = "email",
            Label = l.FromName == "" ? l.FromAddress : l.FromName, Stage = null, Tailored = false, HasReply = false, IsNew = l.Status == LeadStatus.New, Dismissed = l.Status == LeadStatus.Dismissed,
            At = l.ReceivedAt, KCompany = l.Company ?? l.FromName, KSource = null, KApply = null, KEmployment = null, KSources0 = null, KSources1 = null, KSources2 = null, KSources3 = null,
        });

        // Search results the person opened and did not keep. One that became a job is that job's row; if that job was deleted it is gone, not "opened" again.
        var opened = snaps.Where(s => s.PositionId == null).Select(s => new Slot
        {
            Kind = "listing", PositionId = null, LeadId = null, ListingId = s.ListingId, Title = JsonText.Value(s.ListingJson, "$.title") ?? "Untitled job",
            Company = JsonText.Value(s.ListingJson, "$.company"), Location = JsonText.Value(s.ListingJson, "$.location"), Source = "search",
            Label = JsonText.Value(s.ListingJson, "$.source"), Stage = null, Tailored = false, HasReply = false, IsNew = false, Dismissed = s.DismissedAt != null, At = s.LastOpenedAt,
            KCompany = JsonText.Value(s.ListingJson, "$.company"), KSource = JsonText.Value(s.ListingJson, "$.source"), KApply = JsonText.Value(s.ListingJson, "$.applyUrl"),
            KEmployment = JsonText.Value(s.ListingJson, "$.employmentType"), KSources0 = JsonText.Value(s.ListingJson, "$.sources[0]"),
            KSources1 = JsonText.Value(s.ListingJson, "$.sources[1]"), KSources2 = JsonText.Value(s.ListingJson, "$.sources[2]"), KSources3 = JsonText.Value(s.ListingJson, "$.sources[3]"),
        });

        return positions.Concat(emails).Concat(opened);
    }

    private static IQueryable<Slot> Matching(IQueryable<Slot> rows, string filter) => filter switch
    {
        "search" => rows.Where(r => r.Source == "search"),
        "email" => rows.Where(r => r.Source == "email"),
        "saved" => rows.Where(r => r.Kind == "position" && r.Stage == PositionStages.Saved),
        "closed" => rows.Where(r => r.Kind == "position" && r.Stage == PositionStages.Closed),
        _ => rows,
    };

    public async Task<JobListDto> ListAsync(string? filter, string? kindOfJob, bool dismissed, int? page, int? pageSize, CancellationToken ct)
    {
        if (currentUser.IsGuest) throw new AccountException(403, "account_required", "Create an account to see all your jobs in one list: it is free.");
        var f = string.IsNullOrWhiteSpace(filter) ? "all" : filter.Trim().ToLowerInvariant();
        if (!Filters.Contains(f)) throw ValidationFailedException.For("filter", "Choose all, search, email, saved or closed.");
        var kind = string.IsNullOrWhiteSpace(kindOfJob) ? null : kindOfJob.Trim().ToLowerInvariant();
        if (kind is not null && !Kinds.Contains(kind)) throw ValidationFailedException.For("kind", "Choose direct, vendor or government.");
        var size = Math.Clamp(pageSize ?? DefaultPageSize, 1, MaxPageSize);
        var number = Math.Max(page ?? 1, 1);
        var me = currentUser.UserId;

        // The counts are for what the person would see under each filter, before the kind chip: one query.
        var visible = Slots(me).Where(r => r.Dismissed == dismissed);
        var counts = await visible.GroupBy(_ => 1).Select(g => new
        {
            All = g.Count(), Search = g.Count(r => r.Source == "search"), Email = g.Count(r => r.Source == "email"),
            Saved = g.Count(r => r.Kind == "position" && r.Stage == PositionStages.Saved), Closed = g.Count(r => r.Kind == "position" && r.Stage == PositionStages.Closed),
        }).FirstOrDefaultAsync(ct);
        var shown = new JobListCountsDto(counts?.All ?? 0, counts?.Search ?? 0, counts?.Email ?? 0, counts?.Saved ?? 0, counts?.Closed ?? 0);

        // New first, then newest; a fixed tie-break so a page never repeats or skips a row.
        var chosen = Matching(visible, f).OrderByDescending(r => r.IsNew).ThenByDescending(r => r.At).ThenBy(r => r.Kind).ThenBy(r => r.PositionId).ThenBy(r => r.LeadId).ThenBy(r => r.ListingId);
        List<Slot> items;
        int total;
        if (kind is null)
        {
            total = f switch { "search" => shown.Search, "email" => shown.Email, "saved" => shown.Saved, "closed" => shown.Closed, _ => shown.All };
            items = await chosen.Skip((number - 1) * size).Take(size).ToListAsync(ct);
        }
        else
        {
            // The kind of job is worked out from the employer's words, which the database cannot read: the short columns of the rows under this filter are looked at here.
            var narrow = (await chosen.ToListAsync(ct)).Where(r => KindOf(r) == kind).ToList();
            total = narrow.Count;
            items = narrow.Skip((number - 1) * size).Take(size).ToList();
        }
        var rows = items.Select(r => new JobRowDto(
            r.Kind + ":" + (r.Kind == "position" ? r.PositionId : r.Kind == "lead" ? r.LeadId : (object?)r.ListingId), r.Kind, r.PositionId, r.Kind == "listing" ? null : r.LeadId, r.ListingId, r.Title, r.Company, r.Location, r.Source, r.Label,
            r.Stage, r.Kind == "position" ? PositionStages.Pipeline(r.Stage!, r.Tailored) : null, r.IsNew, r.Dismissed, KindOf(r), DateTime.SpecifyKind(r.At, DateTimeKind.Utc), r.Tailored, r.HasReply)).ToList();
        return new JobListDto(rows, total, number, size, number * size < total, shown);
    }

    private static string? KindOf(Slot r)
    {
        string?[] sources = [r.KSources0, r.KSources1, r.KSources2, r.KSources3];
        var listing = new JobListing("", r.Title, r.KCompany, null, false, null, r.KSource, r.KApply, "", r.KEmployment, null, sources.Where(x => !string.IsNullOrEmpty(x)).Select(x => x!).ToList());
        return JobCategories.For(listing).FirstOrDefault(c => Kinds.Contains(c));
    }
}
