using System.Data.Common;
using CareerStudio.Modules.Ai.DataObjects;
using CareerStudio.Modules.Identity.Managers;
using CareerStudio.Modules.Shared.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

using CareerStudio.Modules.Ai.ExternalServices;
namespace CareerStudio.Modules.Ai.Managers;

public sealed class AiBudgetOptions
{
    /// <summary>AI runs one account may make in a day (UTC). Zero or less means no limit.</summary>
    public int DailyRunsPerAccount { get; set; } = 50;
    /// <summary>AI runs all accounts together may make in a day (UTC). Zero or less means no limit.</summary>
    public int DailyRunsTotal { get; set; } = 500;
}

public sealed record AiBudgetDto(int? Limit, int Used, int? Remaining, DateTime ResetsAt);

/// <summary>
/// The AI features run on one key that the owner pays for, so each account has a daily number of AI runs and
/// the whole app has a daily total (ADR 0024). A run is one piece of work the person asked for: reading a
/// resume, analysing a job, researching a client, tailoring, writing a reply. When the limit is reached the
/// work is still done, by the built-in rules, and the person is told.
/// Counting never saves anything else: it writes with its own statements, not through the shared unit of work.
/// </summary>
public sealed class AiBudget(CareerStudioDbContext db, ICurrentUser currentUser, AccountManager accounts, IOptions<GuestOptions> guestOptions, IOptions<AiBudgetOptions> options, TimeProvider clock, ILogger<AiBudget> logger)
{
    /// <summary>When the day's limit starts again, said as time left rather than as a time zone the person has to convert.</summary>
    public static string ResetsIn(DateTimeOffset now)
    {
        var left = now.UtcDateTime.Date.AddDays(1) - now.UtcDateTime;
        var hours = Math.Max(1, (int)Math.Ceiling(left.TotalHours));
        return hours == 1 ? "in about 1 hour" : $"in about {hours} hours";
    }

    private string AccountLimitMessage => $"Today's AI limit for your account is used up, so the built-in rules were used instead. The limit starts again {ResetsIn(clock.GetUtcNow())}.";
    public const string UnconfirmedMessage = "Confirm your email address to use the AI features: open the link we emailed you. Until then the built-in rules are used instead.";
    public const string GuestLimitMessage = "Your free try has used its AI allowance, so the built-in rules were used instead. Create an account to carry on: it is free.";
    public const string GuestsTotalMessage = "Today's free tries have used their AI allowance, so the built-in rules were used instead. Create an account to use the AI features.";
    private string TotalLimitMessage => $"Career Studio's AI limit for today is used up, so the built-in rules were used instead. It starts again {ResetsIn(clock.GetUtcNow())}.";

    private readonly AiBudgetOptions _options = options.Value;
    private DateOnly Today => DateOnly.FromDateTime(clock.GetUtcNow().UtcDateTime);

    /// <summary>Counts one run if the limits allow it. Returns null when allowed, or the sentence to show when not.</summary>
    public async Task<string?> TryUseAsync(CancellationToken ct)
    {
        var (user, day) = (currentUser.UserId, Today);
        // An address nobody has confirmed costs nothing to make, so it does not get to spend the owner's AI budget.
        if (currentUser.IsGuest)
        {
            // A free try has a small allowance of its own, and all free tries together a daily one.
            var guests = guestOptions.Value;
            // A free try lasts a day, which can cross midnight: what it used on the day before counts too.
            var before = await db.Set<AiDailyUse>().Where(u => u.UserId == user && u.Day != day).SumAsync(u => u.Runs, ct);
            if (before >= guests.AiRunsPerGuest) return GuestLimitMessage;
            var guestIds = db.Users.Where(u => u.AuthProviderId.StartsWith("guest:")).Select(u => u.Id);
            if (await db.Set<AiDailyUse>().Where(u => u.Day == day && guestIds.Contains(u.UserId)).SumAsync(u => u.Runs, ct) >= guests.DailyAiRuns) return GuestsTotalMessage;
            // The free try's own number is taken in one statement, like an account's: runs sent together cannot all pass.
            return await CountAsync(user, day, ct, guests.AiRunsPerGuest - before) is null ? null : GuestLimitMessage;
        }
        if (await accounts.NeedsVerificationAsync(user, ct)) return UnconfirmedMessage;
        return await CountAsync(user, day, ct);
    }

    /// <summary>
    /// Counts one run for an account that is not the caller: work done for someone while they are away, such as
    /// reading an email that arrived for them. The same limits apply: a confirmed address, the account's daily
    /// number and everyone's daily total. Returns whether the run may go ahead.
    /// </summary>
    public async Task<bool> TryUseForAsync(Guid user, CancellationToken ct) =>
        !await accounts.NeedsVerificationAsync(user, ct) && await CountAsync(user, Today, ct) is null;

    /// <summary>Gives back a run counted with <see cref="TryUseForAsync"/>, when the provider did not charge for the failure.</summary>
    public Task RefundForAsync(Guid user, AiProviderException failure)
    {
        if (!failure.NotCharged) return Task.CompletedTask;
        var day = Today;
        return db.Set<AiDailyUse>().Where(u => u.UserId == user && u.Day == day && u.Runs > 0)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.Runs, u => u.Runs - 1), CancellationToken.None);
    }

    /// <param name="atMost">A lower number of runs for the day than an account's, for a free try.</param>
    private async Task<string?> CountAsync(Guid user, DateOnly day, CancellationToken ct, int? atMost = null)
    {
        if (_options.DailyRunsTotal > 0 && await db.Set<AiDailyUse>().Where(u => u.Day == day).SumAsync(u => u.Runs, ct) >= _options.DailyRunsTotal)
        {
            logger.LogWarning("The total AI limit for {Day} is used up", day);
            return TotalLimitMessage;
        }

        var limit = _options.DailyRunsPerAccount > 0 ? _options.DailyRunsPerAccount : int.MaxValue;
        if (atMost is { } fewer) limit = Math.Min(limit, fewer);
        if (limit < 1) return AccountLimitMessage;
        for (var attempt = 0; attempt < 2; attempt++)
        {
            if (await db.Set<AiDailyUse>().Where(u => u.UserId == user && u.Day == day && u.Runs < limit)
                    .ExecuteUpdateAsync(s => s.SetProperty(u => u.Runs, u => u.Runs + 1), ct) == 1)
                return null;
            if (await db.Set<AiDailyUse>().AnyAsync(u => u.UserId == user && u.Day == day, ct)) return AccountLimitMessage;
            try
            {
                await db.Database.ExecuteSqlInterpolatedAsync($"INSERT INTO AiDailyUse (UserId, Day, Runs) VALUES ({user}, {day}, 1)", ct);
                return null;
            }
            catch (DbException)
            {
                // Two first runs of the day at the same moment: the other one made the row. Count on it instead.
            }
        }
        return AccountLimitMessage;
    }

    /// <summary>For the usual case: adds the sentence to the warnings when the run is not allowed.</summary>
    public async Task<bool> AllowAsync(List<string> warnings, CancellationToken ct)
    {
        if (await TryUseAsync(ct) is not { } refused) return true;
        warnings.Add(refused);
        return false;
    }

    /// <summary>
    /// Gives a run back after a failure, but only one the provider did not charge for (see
    /// <see cref="AiProviderException.NotCharged"/>): an outage does not use up someone's day, and a request
    /// made to fail does not become a free one.
    /// </summary>
    public Task RefundAsync(AiProviderException failure, CancellationToken ct) => failure.NotCharged ? RefundAsync(ct) : Task.CompletedTask;

    /// <summary>Gives a run back. For a failure of the provider use the overload that looks at what failed.</summary>
    public async Task RefundAsync(CancellationToken ct)
    {
        var (user, day) = (currentUser.UserId, Today);
        await db.Set<AiDailyUse>().Where(u => u.UserId == user && u.Day == day && u.Runs > 0)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.Runs, u => u.Runs - 1), CancellationToken.None);
    }

    public async Task<AiBudgetDto> GetAsync(CancellationToken ct)
    {
        var (user, day) = (currentUser.UserId, Today);
        var used = currentUser.IsGuest
            ? await db.Set<AiDailyUse>().Where(u => u.UserId == user).SumAsync(u => u.Runs, ct)
            : await db.Set<AiDailyUse>().Where(u => u.UserId == user && u.Day == day).Select(u => u.Runs).FirstOrDefaultAsync(ct);
        int? limit = currentUser.IsGuest ? guestOptions.Value.AiRunsPerGuest : _options.DailyRunsPerAccount > 0 ? _options.DailyRunsPerAccount : null;
        return new AiBudgetDto(limit, used, limit is { } l ? Math.Max(0, l - used) : null,
            DateTime.SpecifyKind(day.AddDays(1).ToDateTime(TimeOnly.MinValue), DateTimeKind.Utc));
    }
}
