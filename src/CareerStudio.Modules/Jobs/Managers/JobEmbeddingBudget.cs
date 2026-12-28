using CareerStudio.Modules.Jobs.DataObjects;
using CareerStudio.Modules.Jobs.ExternalServices;
using CareerStudio.Modules.Shared.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace CareerStudio.Modules.Jobs.Managers;

/// <summary>
/// The month's allowance of tokens for finding jobs by meaning (ADR 0056). A place is taken before a request is made,
/// like the paid searches: counted afterwards, several requests at the same moment would each see the same number
/// and all go through. The taking is one statement in the database, so it holds across requests and across processes.
/// </summary>
public sealed class JobEmbeddingBudget(CareerStudioDbContext db, IOptions<JobSemanticOptions> options, TimeProvider clock)
{
    private string Month => clock.GetUtcNow().UtcDateTime.ToString("yyyy-MM");

    /// <summary>Takes <paramref name="tokens"/> from the month's allowance; false when they do not fit. Nothing is taken then.</summary>
    public async Task<bool> ReserveAsync(long tokens, CancellationToken ct)
    {
        var limit = options.Value.MonthlyTokenLimit;
        var month = Month;
        if (tokens <= 0) return true;
        if (tokens > limit) return false;
        for (var attempt = 0; attempt < 2; attempt++)
        {
            if (await db.Set<JobEmbeddingUse>().Where(u => u.Period == month && u.Tokens + tokens <= limit)
                    .ExecuteUpdateAsync(s => s.SetProperty(u => u.Tokens, u => u.Tokens + tokens), ct) == 1) return true;
            if (await db.Set<JobEmbeddingUse>().AnyAsync(u => u.Period == month, ct)) return false;
            var first = new JobEmbeddingUse { Period = month, Tokens = tokens };
            db.Set<JobEmbeddingUse>().Add(first);
            try
            {
                await db.SaveChangesAsync(ct);
                db.Entry(first).State = EntityState.Detached;
                return true;
            }
            catch (DbUpdateException)
            {
                // The first request of the month made at the same moment by another: count on its row instead.
                db.Entry(first).State = EntityState.Detached;
            }
        }
        return false;
    }

    /// <summary>Puts right the difference between what was taken and what the service counted (a few more or fewer).</summary>
    public Task AdjustAsync(long reserved, long actual, DateTime reservedIn) => Change(actual - reserved, reservedIn);

    /// <summary>Gives back what was taken for a request that is known not to have been billed.</summary>
    public Task ReleaseAsync(long reserved, DateTime reservedIn) => Change(-reserved, reservedIn);

    private async Task Change(long delta, DateTime when)
    {
        if (delta == 0) return;
        var month = when.ToString("yyyy-MM");
        await db.Set<JobEmbeddingUse>().Where(u => u.Period == month)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.Tokens, u => u.Tokens + delta < 0 ? 0 : u.Tokens + delta), CancellationToken.None);
    }

    public async Task<long> UsedAsync(CancellationToken ct)
    {
        var month = Month;
        return await db.Set<JobEmbeddingUse>().AsNoTracking().Where(u => u.Period == month).Select(u => u.Tokens).FirstOrDefaultAsync(ct);
    }
}
