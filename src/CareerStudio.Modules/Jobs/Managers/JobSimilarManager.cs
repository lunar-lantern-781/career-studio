using System.Text.Json;
using CareerStudio.Modules.Identity.Managers;
using CareerStudio.Modules.Inbox.DataObjects;
using CareerStudio.Modules.Jobs.BusinessObjects;
using CareerStudio.Modules.Jobs.DataObjects;
using CareerStudio.Modules.Jobs.ExternalServices;
using CareerStudio.Modules.Shared;
using CareerStudio.Modules.Shared.Persistence;
using Microsoft.Data.SqlTypes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace CareerStudio.Modules.Jobs.Managers;

/// <summary>One open job offered as like another: enough for a row, and an id that opens the listing page.</summary>
public sealed record SimilarJobDto(string Id, string Title, string? Company, string? Location, bool Remote, DateTime? PostedAt, string? EmploymentType, string? Salary);

/// <param name="State"><c>found</c> (here are jobs), <c>none</c> (nothing close enough: the page offers a search) or <c>unavailable</c> (off, no key, the month's allowance used, slow or failing: the page draws nothing).</param>
public sealed record SimilarJobsDto(string State, IReadOnlyList<SimilarJobDto> Items);

public static class SimilarStates
{
    public const string Found = "found";
    public const string None = "none";
    public const string Unavailable = "unavailable";
}

/// <summary>
/// Jobs like this one (ADR 0056), for a listing or for a job the person keeps, scored as the search is (<see cref="JobMeaning"/>). An employer's
/// job already has its numbers, so asking costs nothing; a job from elsewhere is sent once (its public title and description only) and kept. A job
/// the person added from an email or typed themselves is never sent: its text may hold a recruiter's name or contact details. For those, an
/// employer's job with the same title and employer stands in for it, or else the title alone is used. Nothing else about the person is ever sent.
/// </summary>
public sealed class JobSimilarManager(CareerStudioDbContext db, ICurrentUser currentUser, JobSemanticManager semantic, JobQueryEmbedder queryEmbedder, EmbeddingGuards guards,
    IOptions<JobSemanticOptions> options, TimeProvider clock, ILogger<JobSimilarManager> logger)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private readonly JobSemanticOptions _options = options.Value;

    /// <summary>What similar jobs are looked for from. An employer's job is by its id; a listing from elsewhere by its id and its public text; else a title alone.</summary>
    private sealed record Subject(string Title, string? Company, Guid? JobId = null, string? ListingId = null, string? Description = null, bool TitleOnly = false);

    private void RequireAccount()
    {
        if (currentUser.IsGuest) throw new AccountException(403, "account_required", "Create an account to see similar jobs: it is free.");
    }

    public async Task<SimilarJobsDto> ForListingAsync(string? id, CancellationToken ct)
    {
        RequireAccount();
        var key = (id ?? "").Trim();
        if (key.Length is 0 or > 120 || key.Any(c => char.IsControl(c) || c is '"' or '\\')) throw ValidationFailedException.For("id", "That is not a listing.");
        var subject = await ListingSubjectAsync(key, ct) ?? throw new NotFoundException("That listing");
        return await RunAsync(subject, ct);
    }

    public async Task<SimilarJobsDto> ForPositionAsync(Guid id, CancellationToken ct)
    {
        RequireAccount();
        // Someone else's job is answered as if there were none.
        var position = await db.Positions.AsNoTracking().Where(p => p.Id == id && p.UserId == currentUser.UserId).Select(p => new { p.Title, p.ClientName }).FirstOrDefaultAsync(ct)
            ?? throw new NotFoundException("That job");
        var fromEmail = await db.Set<JobLead>().AnyAsync(l => l.UserId == currentUser.UserId && l.PositionId == id, ct);
        if (!fromEmail)
        {
            // Made from a listing: that listing's own public text is what counts, never what the person has since written on the job.
            var listing = await db.Set<JobListingSnapshot>().AsNoTracking().Where(s => s.UserId == currentUser.UserId && s.PositionId == id)
                .OrderByDescending(s => s.LastOpenedAt).Select(s => s.ListingId).FirstOrDefaultAsync(ct);
            if (listing is not null && await ListingSubjectAsync(listing, ct) is { } fromListing) return await RunAsync(fromListing, ct);
        }
        // From an email, or typed: none of its text is sent. An employer's job of the same title at the same employer, or else the title alone.
        var title = position.Title.Trim();
        if (position.ClientName is { Length: > 0 } client)
        {
            var same = await semantic.Eligible().AsNoTracking().Where(j => j.Title == title && j.Company == client).OrderByDescending(j => j.PostedAt).FirstOrDefaultAsync(ct);
            if (same is not null) return await RunAsync(new Subject(same.Title, same.Company, JobId: same.Id), ct);
        }
        return await RunAsync(new Subject(title, position.ClientName, TitleOnly: true), ct);
    }

    /// <summary>A listing as the person may see it: an employer's own job (public), or a listing they have opened.</summary>
    private async Task<Subject?> ListingSubjectAsync(string id, CancellationToken ct)
    {
        if (id.StartsWith("cs-", StringComparison.Ordinal) && Guid.TryParseExact(id[3..], "N", out var jobId))
        {
            var job = await semantic.Eligible().AsNoTracking().FirstOrDefaultAsync(j => j.Id == jobId, ct);
            if (job is not null) return new Subject(job.Title, job.Company, JobId: job.Id);
        }
        var stored = await db.Set<JobListingSnapshot>().AsNoTracking().Where(s => s.UserId == currentUser.UserId && s.ListingId == id).Select(s => s.ListingJson).FirstOrDefaultAsync(ct);
        if (stored is null) return null;
        JobListing? listing;
        try { listing = JsonSerializer.Deserialize<JobListing>(stored, Json); }
        catch (JsonException) { return null; }
        return listing is null ? null : new Subject(listing.Title, listing.Company, ListingId: id, Description: listing.Description);
    }

    private async Task<SimilarJobsDto> RunAsync(Subject subject, CancellationToken ct)
    {
        var unavailable = new SimilarJobsDto(SimilarStates.Unavailable, []);
        if (!semantic.Enabled) return unavailable;
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(ct);
        limit.CancelAfter(TimeSpan.FromMilliseconds(Math.Clamp(_options.SimilarTimeoutMilliseconds, 200, 30_000)));
        try
        {
            (SqlVector<float>? Title, SqlVector<float>? Whole)? vectors;
            if (subject.TitleOnly)
            {
                // Only what is the title is sent: no address, number, link or @name that came with it.
                var clean = JobEmbeddingText.Scrub(subject.Title);
                if (clean is null) return unavailable;
                var one = await queryEmbedder.EmbedAsync(clean, limit.Token, currentUser.UserId);
                vectors = one is null ? null : (new SqlVector<float>(one), null);
            }
            else vectors = subject.JobId is { } job ? await EmployerVectorsAsync(job, limit.Token) : await ListingVectorsAsync(subject, limit.Token);
            if (vectors is null) return unavailable;
            var items = await NearAsync(subject, vectors.Value.Title, vectors.Value.Whole, limit.Token);
            return new SimilarJobsDto(items.Count > 0 ? SimilarStates.Found : SimilarStates.None, items);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            return unavailable;
        }
        catch (Exception e) when (e is Microsoft.Data.SqlClient.SqlException or InvalidOperationException or DbUpdateException)
        {
            logger.LogWarning(e, "Finding similar jobs failed.");
            return unavailable;
        }
    }

    /// <summary>An employer's job has its numbers already; one not yet reached by the filler is sent once and kept as the filler would keep it.</summary>
    private async Task<(SqlVector<float>?, SqlVector<float>?)?> EmployerVectorsAsync(Guid jobId, CancellationToken ct)
    {
        // The same job asked for at the same moment is sent once: the next waits, then finds the numbers kept.
        using var turn = await guards.LockAsync("job:" + jobId.ToString("N"), ct);
        var row = await db.Set<JobEmbedding>().FirstOrDefaultAsync(e => e.JobId == jobId, ct);
        if (row is not null && row.Model == semantic.Model && row.TitleVector is not null) return (row.TitleVector, row.Vector);
        var job = await db.Set<InventoryJob>().AsNoTracking().FirstOrDefaultAsync(j => j.Id == jobId, ct);
        if (job is null) return null;
        var whole = JobEmbeddingText.Of(job.Title, job.Department, job.Description, semantic.TextChars);
        var title = JobEmbeddingText.Of(job.Title, null, "", 200);
        if (!guards.TryTake(currentUser.UserId, 2, clock.GetUtcNow().UtcDateTime, _options.DailyEmbeddingsPerPerson)) return null;
        var made = await semantic.EmbedManyAsync([whole, title], ct);
        if (made is null) return null;
        var now = clock.GetUtcNow().UtcDateTime;
        row ??= db.Set<JobEmbedding>().Add(new JobEmbedding { JobId = jobId }).Entity;
        row.Vector = new SqlVector<float>(made[0]); row.TitleVector = new SqlVector<float>(made[1]);
        row.ContentHash = JobEmbeddingText.Hash(whole, semantic.Model, semantic.Dimensions); row.TitleHash = JobEmbeddingText.Hash(title, semantic.Model, semantic.Dimensions);
        row.JobHash = job.ContentHash; row.Model = semantic.Model; row.EmbeddedAt = now;
        await SaveOrIgnoreAsync(ct);
        return (new SqlVector<float>(made[1]), new SqlVector<float>(made[0]));
    }

    /// <summary>A listing from elsewhere: its public title and description, sent once and kept, again only if that text changes.</summary>
    private async Task<(SqlVector<float>?, SqlVector<float>?)?> ListingVectorsAsync(Subject subject, CancellationToken ct)
    {
        var id = subject.ListingId!;
        using var turn = await guards.LockAsync("listing:" + id, ct);
        var whole = JobEmbeddingText.Of(subject.Title, null, subject.Description ?? "", semantic.TextChars);
        var title = JobEmbeddingText.Of(subject.Title, null, "", 200);
        var hash = JobEmbeddingText.Hash(whole, semantic.Model, semantic.Dimensions);
        var row = await db.Set<ListingEmbedding>().FirstOrDefaultAsync(e => e.ListingId == id, ct);
        if (row is not null && row.ContentHash == hash && row.Model == semantic.Model && row.TitleVector is not null) return (row.TitleVector, row.Vector);
        if (!guards.TryTake(currentUser.UserId, 2, clock.GetUtcNow().UtcDateTime, _options.DailyEmbeddingsPerPerson)) return null;
        var made = await semantic.EmbedManyAsync([whole, title], ct);
        if (made is null) return null;
        row ??= db.Set<ListingEmbedding>().Add(new ListingEmbedding { ListingId = id }).Entity;
        row.Vector = new SqlVector<float>(made[0]); row.TitleVector = new SqlVector<float>(made[1]); row.ContentHash = hash; row.Model = semantic.Model; row.EmbeddedAt = clock.GetUtcNow().UtcDateTime;
        await SaveOrIgnoreAsync(ct);
        return (new SqlVector<float>(made[1]), new SqlVector<float>(made[0]));
    }

    private async Task SaveOrIgnoreAsync(CancellationToken ct)
    {
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException)
        {
            // Asked twice at the same moment: the other call kept it, which is all that was wanted.
            db.ChangeTracker.Clear();
        }
    }

    private async Task<List<SimilarJobDto>> NearAsync(Subject subject, SqlVector<float>? title, SqlVector<float>? whole, CancellationToken ct)
    {
        var model = semantic.Model;
        var self = subject.JobId ?? Guid.Empty;
        // What the person said "not for me" to, whether or not they kept it.
        var dismissed = (await db.Set<JobListingSnapshot>().AsNoTracking().Where(s => s.UserId == currentUser.UserId && s.DismissedAt != null && s.PositionId == null && s.ListingId.StartsWith("cs-"))
            .Select(s => s.ListingId).ToListAsync(ct)).Select(i => Guid.TryParseExact(i[3..], "N", out var g) ? g : Guid.Empty).ToHashSet();
        var close = await (from s in db.Set<JobEmbedding>().Where(e => e.Model == model && e.JobId != self).Select(JobMeaning.Scored(title, whole))
                           join j in semantic.Eligible() on s.JobId equals j.Id
                           where s.Distance <= _options.SimilarMaxDistance
                           orderby s.Distance
                           select new { j.Id, j.Title, j.Company, j.Location, j.Remote, j.PostedAt, j.EmploymentType, j.Salary, j.CanonicalKey, s.Distance }).Take(60).AsNoTracking().ToListAsync(ct);
        // The same job is never offered twice (one employer, one title, one town), nor the one being read under another listing of it, nor one marked "not for me".
        var seen = new HashSet<string>(StringComparer.Ordinal) { JobKeys.Loose(subject.Company, subject.Title) };
        var distinct = new List<(string Id, string Title, string? Company, string? Location, bool Remote, DateTime? PostedAt, string? Type, string? Salary, double Distance)>();
        foreach (var j in close)
        {
            if (dismissed.Contains(j.Id)) continue;
            if (!seen.Add(JobKeys.Loose(j.Company, j.Title))) continue;
            if (j.CanonicalKey.Length > 0 && !seen.Add("c:" + j.CanonicalKey)) continue;
            distinct.Add(($"cs-{j.Id:N}", j.Title, j.Company, j.Location, j.Remote, j.PostedAt, j.EmploymentType, j.Salary, j.Distance));
        }
        return JobMeaning.Choose(distinct, d => d.Distance, _options.SimilarMaxDistance, _options.SimilarBand, Math.Clamp(_options.SimilarCount, 1, 12))
            .Select(d => new SimilarJobDto(d.Id, d.Title, d.Company, d.Location, d.Remote, d.PostedAt is { } at ? DateTime.SpecifyKind(at, DateTimeKind.Utc) : null, d.Type, d.Salary)).ToList();
    }
}
