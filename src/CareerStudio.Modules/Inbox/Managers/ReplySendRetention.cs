using CareerStudio.Modules.Inbox.DataObjects;
using CareerStudio.Modules.Shared.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace CareerStudio.Modules.Inbox.Managers;

/// <summary>
/// How long a record of sending a reply is kept: <see cref="ReplySendAudit.RetentionMonths"/> months from the send. Also removed here:
/// the blanked records that "Delete everything kept about my email" leaves for the limit window (once that window has passed), and audit rows
/// of a user that no longer exists. The body of a reply is never in any of them.
/// </summary>
public sealed class ReplySendRetention(CareerStudioDbContext db, TimeProvider clock, ILogger<ReplySendRetention> logger)
{
    public async Task<(int Sends, int Audit)> CleanAsync(CancellationToken ct)
    {
        var now = clock.GetUtcNow().UtcDateTime;
        var old = now.AddMonths(-ReplySendAudit.RetentionMonths);
        var window = now.AddHours(-ReplySendAudit.AnonymisedKeepHours);
        var sends = await db.Set<ReplySend>().Where(s => s.CreatedAt < old || (s.Anonymised && s.CreatedAt < window)).ExecuteDeleteAsync(ct);
        var audit = await db.Set<ReplySendAudit>().Where(a => a.At < old || !db.Users.Any(u => u.Id == a.UserId)).ExecuteDeleteAsync(ct);
        if (sends + audit > 0) logger.LogInformation("Send records removed after their time: {Sends} records, {Audit} audit rows.", sends, audit);
        return (sends, audit);
    }
}

/// <summary>Runs <see cref="ReplySendRetention"/> and the removal of old free tries every hour, so a blanked record is gone at most an hour after its 24 hours are up. Off when <c>Mail:CleanupSchedule</c> is false (tests call it directly).</summary>
public sealed class ReplySendCleanupService(IServiceScopeFactory scopes, IOptions<MailOptions> options, TimeProvider clock, ILogger<ReplySendCleanupService> logger) : BackgroundService
{
    public static readonly TimeSpan Interval = TimeSpan.FromHours(1);

    /// <summary>One round of the hourly cleanup.</summary>
    public static async Task RunOnceAsync(IServiceScopeFactory scopes, CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<ReplySendRetention>().CleanAsync(ct);
        // A free try's data is removed after its day by the same rules as when someone starts a free try or signs up: here it is also done on the clock.
        await scope.ServiceProvider.GetRequiredService<Identity.Managers.AccountManager>().RemoveOldGuestsAsync(ct);
    }

    protected override async Task ExecuteAsync(CancellationToken stopping)
    {
        if (!options.Value.CleanupSchedule) return;
        try { await Task.Delay(TimeSpan.FromMinutes(2), clock, stopping); } catch (OperationCanceledException) { return; }
        using var timer = new PeriodicTimer(Interval, clock);
        do
        {
            try { await RunOnceAsync(scopes, stopping); }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                logger.LogError("The hourly cleanup could not finish this time: {Type}.", e.GetType().Name);
            }
        } while (await timer.WaitForNextTickAsync(stopping).ConfigureAwait(false));
    }
}
