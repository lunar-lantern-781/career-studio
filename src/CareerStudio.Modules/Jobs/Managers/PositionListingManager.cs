using CareerStudio.Modules.Identity.Managers;
using CareerStudio.Modules.Jobs.BusinessObjects;
using CareerStudio.Modules.Jobs.DataObjects;
using CareerStudio.Modules.Shared;
using CareerStudio.Modules.Shared.Persistence;
using Microsoft.EntityFrameworkCore;

namespace CareerStudio.Modules.Jobs.Managers;

/// <summary>
/// "Tailor my resume for this listing" in one step: the job is made from the listing (or the one already made for that
/// posting is used) and a tailoring proposal is started. The job is never lost: if the proposal cannot be made, the job
/// stands and the answer says why.
/// </summary>
public sealed class PositionListingManager(ICareerStudioDb db, ICurrentUser currentUser, PositionManager positions, TailoringManager tailoring)
{
    private static readonly SemaphoreSlim[] Gates = Enumerable.Range(0, 64).Select(_ => new SemaphoreSlim(1, 1)).ToArray();

    public async Task<ListingTailorDto> TailorAsync(CreatePositionRequest? request, CancellationToken ct)
    {
        if (request is null) throw ValidationFailedException.For("body", "Send the listing's details.");
        // The same posting twice is the same job. Without an address there is nothing to tell them apart by.
        // The same posting written two ways (case of the host, a trailing slash) is one address once it is made plain; a bad one is refused here as in a job.
        var (url, urlError) = Shared.WebAddresses.Normalize(request.ApplyUrl, "The posting's address", max: PositionLimits.MaxApplyUrl, requireScheme: true);
        if (urlError is not null) throw ValidationFailedException.For("applyUrl", urlError);
        if (url is not null) request = request with { ApplyUrl = url };
        PositionDto position;
        var created = false;
        // Finding the job and making it are one step, held by a lock on this person and posting, so a double click (or two tabs)
        // cannot make two. The lock is released before the proposal, which may take an AI call and never runs inside a transaction.
        await using (var tx = await db.Database.BeginTransactionAsync(ct))
        {
            if (url is not null) await LockAsync(url, ct);
            var existing = url is null ? null : await db.Positions.AsNoTracking()
                .Where(p => p.UserId == currentUser.UserId && p.ApplyUrl == url).OrderBy(p => p.CreatedAt).Select(p => (Guid?)p.Id).FirstOrDefaultAsync(ct);
            created = existing is null;
            position = existing is { } id ? await positions.GetAsync(id, ct) : await positions.CreateAsync(request, ct);
            await tx.CommitAsync(ct);
        }

        TailoringDto? proposal = null;
        ErrorDto? error = null;
        // One at a time per job (this application runs as one instance), so the callers that lost the race for a new job find the
        // proposal the winner made instead of each starting an AI run of their own.
        var gate = Gates[(uint)position.Id.GetHashCode() % Gates.Length];
        await gate.WaitAsync(ct);
        try
        {
            // A job that already has a proposal (waiting, or applied) gets that one back: no new AI run is started for it.
            proposal = await tailoring.LatestAsync(position.Id, ct) ?? await tailoring.ProposeAsync(position.Id, ct);
        }
        catch (AppException e)
        {
            error = new ErrorDto(e.Code, e.Message);
        }
        finally { gate.Release(); }
        return new ListingTailorDto(position.Id, created, position, proposal, error);
    }

    /// <summary>Waits for the one lock held for this person and posting (until the transaction ends).</summary>
    private async Task LockAsync(string url, CancellationToken ct)
    {
        var resource = $"listing:{currentUser.UserId:N}:{Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(url)))}";
        var result = new Microsoft.Data.SqlClient.SqlParameter("@result", System.Data.SqlDbType.Int) { Direction = System.Data.ParameterDirection.Output };
        await db.Database.ExecuteSqlRawAsync("EXEC @result = sp_getapplock @Resource = @resource, @LockMode = 'Exclusive', @LockOwner = 'Transaction', @LockTimeout = 20000",
            [result, new Microsoft.Data.SqlClient.SqlParameter("@resource", resource)], ct);
        if (result.Value is int code && code < 0)
            throw new StateConflictException("busy", "This listing is being prepared already. Try again in a moment.");
    }
}

public sealed record ErrorDto(string Code, string Message);

/// <param name="Created">False when the job already existed for this posting.</param>
/// <param name="Tailoring">The proposal (or the one still waiting); null when it could not be made, with <c>TailoringError</c> saying why. The job stands either way.</param>
public sealed record ListingTailorDto(Guid PositionId, bool Created, PositionDto Position, TailoringDto? Tailoring, ErrorDto? TailoringError);
