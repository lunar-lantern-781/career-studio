using CareerStudio.Modules.Identity.Managers;
using CareerStudio.Modules.Learning.DataObjects;
using CareerStudio.Modules.Learning.ExternalServices;
using CareerStudio.Modules.Shared;
using CareerStudio.Modules.Shared.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace CareerStudio.Modules.Learning.Managers;

/// <summary>
/// Running a learner's program (ADR 0031). The program goes to a service outside the application that compiles
/// and runs it in isolation; it is never run here, and neither it nor its output is stored or logged. The
/// service is paid for by use, so each account has a daily number of runs and all accounts together a daily
/// ceiling. Accounts only: a free try may not run code.
/// </summary>
public sealed class CodeRunManager(
    CareerStudioDbContext db, ICurrentUser currentUser, ICodeRunner runner, IOptions<CodeRunnerOptions> options,
    Identity.Managers.AccountManager accounts, TimeProvider clock, ILogger<CodeRunManager> logger)
{
    public const int MaxCode = 20_000;
    public const int MaxStdin = 4_000;
    private readonly CodeRunnerOptions _options = options.Value;
    private string Today => clock.GetUtcNow().UtcDateTime.ToString("yyyy-MM-dd");
    private string Me => currentUser.UserId.ToString("N");

    public async Task<CodeRunnerStatusDto> StatusAsync(CancellationToken ct)
    {
        RequireAccount();
        return new CodeRunnerStatusDto(runner.IsConfigured, runner.IsConfigured ? runner.Languages.Order().ToList() : [], await LeftTodayAsync(ct));
    }

    public async Task<CodeRunDto> RunAsync(RunCodeRequest? request, CancellationToken ct)
    {
        RequireAccount();
        var language = (request?.Language ?? "").Trim().ToLowerInvariant();
        var code = request?.Code ?? "";
        var stdin = request?.Stdin ?? "";
        var errors = new Dictionary<string, string[]>();
        if (!runner.Languages.Contains(language, StringComparer.OrdinalIgnoreCase)) errors["language"] = ["That language cannot be run here."];
        if (string.IsNullOrWhiteSpace(code)) errors["code"] = ["There is no code to run."];
        else if (code.Length > MaxCode) errors["code"] = [$"That is more code than can be run here ({MaxCode:N0} characters at most)."];
        if (stdin.Length > MaxStdin) errors["stdin"] = [$"The input is too long. Keep it to {MaxStdin:N0} characters or fewer."];
        if (errors.Count > 0) throw new ValidationFailedException(errors);
        if (!runner.IsConfigured) throw new AiUnavailableException("Running code is not set up on this copy.");
        // An address nobody has confirmed costs nothing to make, so it does not get to spend what the runs cost.
        if (await accounts.NeedsVerificationAsync(currentUser.UserId, ct))
            throw new AccountException(403, "email_unconfirmed", "Confirm your email address to run code here: open the link we emailed you.");

        // A run costs, so its place is taken before the service is asked: the account's daily number first, then
        // everyone's. Counted afterwards, several runs sent at once would each see the same number and all go through.
        if (!await ReserveAsync(Me, _options.DailyRunsPerAccount, ct))
            throw new AccountException(429, "run_limit_reached", "You have used today's runs. They start again tomorrow.");
        if (!await ReserveAsync("all", _options.DailyRunsTotal, ct))
        {
            await ReleaseAsync(Me);
            throw new AccountException(429, "run_limit_reached", "Career Studio has used today's runs. They start again tomorrow.");
        }

        CodeRunResult result;
        try
        {
            result = await runner.RunAsync(language, code, stdin, ct);
        }
        catch (CodeRunnerException e)
        {
            // The service did not run it: the place is given back. A request the person abandons keeps its place,
            // because the service may well have run it.
            await ReleaseAsync(Me);
            await ReleaseAsync("all");
            // Our own message only: nothing of the program is logged.
            logger.LogWarning("A code run failed: {Reason}", e.Message);
            throw new AiUnavailableException("The code could not be run just now. Try again in a moment.");
        }
        return new CodeRunDto(result.Outcome, result.Stdout, result.Stderr, result.CompileOutput, result.TimeMs, await LeftTodayAsync(ct));
    }

    private void RequireAccount()
    {
        if (currentUser.IsGuest) throw new AccountException(403, "account_required", "Create an account to run code: it is free.");
    }

    private async Task<int> LeftTodayAsync(CancellationToken ct)
    {
        var (scope, day) = (Me, Today);
        var used = await db.Set<CodeRunUse>().AsNoTracking().Where(u => u.Scope == scope && u.Day == day).Select(u => u.Count).FirstOrDefaultAsync(ct);
        return Math.Max(0, _options.DailyRunsPerAccount - used);
    }

    /// <summary>Takes one place in a day's count if there is one left, in a single statement, so two requests cannot both take the last.</summary>
    private async Task<bool> ReserveAsync(string scope, int limit, CancellationToken ct)
    {
        var day = Today;
        for (var attempt = 0; attempt < 2; attempt++)
        {
            if (await db.Set<CodeRunUse>().Where(u => u.Scope == scope && u.Day == day && u.Count < limit)
                    .ExecuteUpdateAsync(s => s.SetProperty(u => u.Count, u => u.Count + 1), ct) == 1) return true;
            if (limit < 1 || await db.Set<CodeRunUse>().AnyAsync(u => u.Scope == scope && u.Day == day, ct)) return false;
            var first = new CodeRunUse { Scope = scope, Day = day, Count = 1 };
            db.Set<CodeRunUse>().Add(first);
            try
            {
                await db.SaveChangesAsync(ct);
                db.Entry(first).State = EntityState.Detached;
                return true;
            }
            catch (DbUpdateException)
            {
                // Two first runs of the day at the same moment: the other one made the row. Count on it instead.
                db.Entry(first).State = EntityState.Detached;
            }
        }
        return false;
    }

    private Task ReleaseAsync(string scope)
    {
        var day = Today;
        return db.Set<CodeRunUse>().Where(u => u.Scope == scope && u.Day == day && u.Count > 0)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.Count, u => u.Count - 1), CancellationToken.None);
    }
}
