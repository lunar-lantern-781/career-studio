using CareerStudio.Modules.Jobs.BusinessObjects;
using CareerStudio.Modules.Jobs.DataObjects;
using CareerStudio.Modules.Jobs.ExternalServices;
using CareerStudio.Modules.Shared.Persistence;
using Microsoft.Data.SqlTypes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace CareerStudio.Modules.Jobs.Managers;

public enum FillState
{
    /// <summary>Off, or no key.</summary>
    Off,
    /// <summary>Nothing left to send.</summary>
    Done,
    /// <summary>Some were sent: there may be more.</summary>
    More,
    /// <summary>The month's allowance does not cover the next batch.</summary>
    LimitReached,
    /// <summary>The service failed or was slow: try again later.</summary>
    Failed,
}

/// <param name="Sent">Jobs whose text was sent in this round.</param>
/// <param name="Unchanged">Jobs whose text was found to be as before: nothing was sent for them.</param>
/// <param name="Removed">Numbers removed because their job closed.</param>
/// <param name="Tokens">What the service counted for this round.</param>
public sealed record FillResult(FillState State, int Sent, int Unchanged, int Removed, int Tokens);

/// <summary>
/// Keeps the numbers for open jobs up to date (ADR 0056): a job is sent once, again only when its text changes or the
/// model does, and its numbers are removed when it closes. A round does a small batch; the background service repeats it.
/// </summary>
public sealed class JobSemanticManager(CareerStudioDbContext db, IJobEmbedder embedder, JobEmbeddingBudget budget, IOptions<JobSemanticOptions> options,
    IOptions<JobInventoryOptions> inventoryOptions, TimeProvider clock, ILogger<JobSemanticManager> logger)
{
    private readonly JobSemanticOptions _options = options.Value;
    private DateTime Now => clock.GetUtcNow().UtcDateTime;

    /// <summary>The open jobs of switched-on employers in the country searched: the ones a search can show, so the only ones worth sending.</summary>
    internal IQueryable<InventoryJob> Eligible()
    {
        var country = inventoryOptions.Value.Country.Trim().ToUpperInvariant();
        var jobs = db.Set<InventoryJob>().Where(j => j.Active && db.Set<Employer>().Any(e => e.Id == j.EmployerId && e.Enabled));
        return country.Length == 2 ? jobs.Where(j => j.Country == null || j.Country == country) : jobs;
    }

    /// <summary>How many eligible jobs have no numbers yet (or numbers that are not for the current model), for the owner's information.</summary>
    public Task<int> WaitingAsync(CancellationToken ct) =>
        Eligible().CountAsync(j => !db.Set<JobEmbedding>().Any(e => e.JobId == j.Id && e.Model == _options.Model), ct);

    /// <summary>
    /// A job that is closed no longer needs its numbers: they go. (Jobs that are deleted take theirs with them.) Numbers of
    /// listings from elsewhere, our own cache of public postings, go after <see cref="JobSemanticOptions.ListingKeepDays"/>
    /// days, in small batches so that no round holds the table for long.
    /// </summary>
    public async Task<int> RemoveClosedAsync(CancellationToken ct)
    {
        var removed = await db.Set<JobEmbedding>().Where(e => !db.Set<InventoryJob>().Any(j => j.Id == e.JobId && j.Active)).ExecuteDeleteAsync(ct);
        var cutoff = Now.AddDays(-Math.Max(1, _options.ListingKeepDays));
        for (var round = 0; round < 5; round++)
        {
            var old = await db.Set<ListingEmbedding>().Where(e => e.EmbeddedAt < cutoff).OrderBy(e => e.EmbeddedAt).Select(e => e.ListingId).Take(200).ToListAsync(ct);
            if (old.Count == 0) break;
            removed += await db.Set<ListingEmbedding>().Where(e => old.Contains(e.ListingId)).ExecuteDeleteAsync(ct);
        }
        return removed;
    }

    /// <summary>
    /// A few texts turned into numbers now, inside the month's allowance, for a person who asked for jobs like one (ADR 0056).
    /// Nothing when the feature is off, there is no key, the allowance is used, or the service fails or is slow.
    /// </summary>
    public async Task<IReadOnlyList<float[]>?> EmbedManyAsync(IReadOnlyList<string> texts, CancellationToken ct)
    {
        if (!_options.Enabled || !embedder.IsConfigured || _options.Dimensions != 512) return null;
        var now = Now;
        var estimate = JobEmbeddingText.EstimateTokens(texts);
        if (!await budget.ReserveAsync(estimate, ct)) return null;
        try
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(TimeSpan.FromMilliseconds(Math.Clamp(_options.QueryTimeoutMilliseconds, 100, 30_000)));
            var batch = await embedder.EmbedAsync(texts, timeout.Token);
            await budget.AdjustAsync(estimate, batch.Tokens, now);
            return batch.Vectors.Count == texts.Count && batch.Vectors.All(v => v.Length == _options.Dimensions) ? batch.Vectors : null;
        }
        catch (EmbedderException e)
        {
            if (e.NotCharged) await budget.ReleaseAsync(estimate, now);
            logger.LogWarning("The embedding service could not be used for similar jobs: {Reason}", e.Message);
            return null;
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            logger.LogWarning("The embedding service was too slow for similar jobs.");
            return null;
        }
    }

    public string Model => _options.Model;
    public bool Enabled => _options.Enabled;
    public int TextChars => _options.TextChars;
    public int Dimensions => _options.Dimensions;

    public async Task<FillResult> FillAsync(CancellationToken ct)
    {
        if (!_options.Enabled || !embedder.IsConfigured || _options.Dimensions != 512) return new FillResult(FillState.Off, 0, 0, 0, 0);
        var removed = await RemoveClosedAsync(ct);
        var size = Math.Clamp(_options.BatchSize, 1, 256);

        // Jobs with no numbers, numbers from another model, no title numbers yet, or a job that changed since they were made.
        var due = await (from j in Eligible()
                         join e in db.Set<JobEmbedding>() on j.Id equals e.JobId into have
                         from e in have.DefaultIfEmpty()
                         where e == null || e.Model != _options.Model || e.JobHash != j.ContentHash || e.TitleVector == null
                         orderby j.PostedAt descending
                         select new { j.Id, j.Title, j.Department, j.Description, j.ContentHash })
            .Take(size).ToListAsync(ct);
        if (due.Count == 0) return new FillResult(FillState.Done, 0, 0, removed, 0);

        var now = Now;
        var ids = due.Select(d => d.Id).ToList();
        var existing = await db.Set<JobEmbedding>().Where(e => ids.Contains(e.JobId)).ToDictionaryAsync(e => e.JobId, ct);
        // For each job, which of its two texts (the whole, the title alone) must be sent: only one whose text, or the model, differs from what was sent.
        var send = new List<(Guid Id, string? Whole, string? WholeHash, string? Title, string? TitleHash, string JobHash)>();
        var unchanged = 0;
        foreach (var d in due)
        {
            var whole = JobEmbeddingText.Of(d.Title, d.Department, d.Description, _options.TextChars);
            var wholeHash = JobEmbeddingText.Hash(whole, _options.Model, _options.Dimensions);
            var title = JobEmbeddingText.Of(d.Title, null, "", 200);
            var titleHash = JobEmbeddingText.Hash(title, _options.Model, _options.Dimensions);
            var have = existing.GetValueOrDefault(d.Id);
            var sameModel = have is not null && have.Model == _options.Model;
            var needWhole = !sameModel || have!.ContentHash != wholeHash;
            var needTitle = !sameModel || have!.TitleVector is null || have.TitleHash != titleHash;
            // The job changed but not what is sent: its numbers are still right. Remember that, and send nothing.
            if (!needWhole && !needTitle) { have!.JobHash = d.ContentHash; unchanged++; }
            else send.Add((d.Id, needWhole ? whole : null, wholeHash, needTitle ? title : null, titleHash, d.ContentHash));
        }
        if (send.Count == 0)
        {
            await db.SaveChangesAsync(ct);
            return new FillResult(FillState.More, 0, unchanged, removed, 0);
        }

        var texts = send.SelectMany(s => new[] { s.Whole, s.Title }).Where(t => t is not null).Select(t => t!).ToList();
        var estimate = JobEmbeddingText.EstimateTokens(texts);
        if (!await budget.ReserveAsync(estimate, ct))
        {
            if (unchanged > 0) await db.SaveChangesAsync(ct);
            return new FillResult(FillState.LimitReached, 0, unchanged, removed, 0);
        }

        EmbeddingBatch batch;
        try
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(TimeSpan.FromSeconds(Math.Clamp(_options.FillTimeoutSeconds, 5, 300)));
            batch = await embedder.EmbedAsync(texts, timeout.Token);
            if (batch.Vectors.Count != texts.Count || batch.Vectors.Any(v => v.Length != _options.Dimensions))
                throw new EmbedderException("The embedding service answered with the wrong number or size of lists.");
        }
        catch (EmbedderException e)
        {
            if (e.NotCharged) await budget.ReleaseAsync(estimate, now);
            logger.LogWarning("Sending job texts to be turned into numbers failed: {Reason}", e.Message);
            return new FillResult(FillState.Failed, 0, unchanged, removed, 0);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            // It may have been billed: what was taken stays taken.
            logger.LogWarning("Sending job texts to be turned into numbers took too long.");
            return new FillResult(FillState.Failed, 0, unchanged, removed, 0);
        }

        await budget.AdjustAsync(estimate, batch.Tokens, now);
        var next = 0;
        foreach (var item in send)
        {
            var whole = item.Whole is null ? null : batch.Vectors[next++];
            var title = item.Title is null ? null : batch.Vectors[next++];
            if (!existing.TryGetValue(item.Id, out var row) || row.Model != _options.Model)
            {
                if (row is null) db.Set<JobEmbedding>().Add(row = new JobEmbedding { JobId = item.Id });
            }
            if (whole is not null) { row.Vector = new SqlVector<float>(whole); row.ContentHash = item.WholeHash!; }
            if (title is not null) { row.TitleVector = new SqlVector<float>(title); row.TitleHash = item.TitleHash; }
            row.JobHash = item.JobHash; row.Model = _options.Model; row.EmbeddedAt = now;
        }
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException e)
        {
            // A job closed and was deleted, or another worker saved the same job first: the next round sorts it out.
            logger.LogWarning(e, "Saving job numbers failed; the next round tries again.");
            db.ChangeTracker.Clear();
            return new FillResult(FillState.Failed, 0, unchanged, removed, batch.Tokens);
        }
        return new FillResult(FillState.More, send.Count, unchanged, removed, batch.Tokens);
    }
}
