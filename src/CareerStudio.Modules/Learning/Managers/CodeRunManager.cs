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
    TimeProvider clock, ILogger<CodeRunManager> logger)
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
        if (stdin.Length > MaxStdin) errors["stdin"] = ["That is more input than can be given."];
        if (errors.Count > 0) throw new ValidationFailedException(errors);
        if (!runner.IsConfigured) throw new AiUnavailableException("Running code is not set up on this copy.");

        // A run costs: the account's daily number first, then everyone's.
        var mine = await UseAsync(Me, ct);
        if (mine.Count >= _options.DailyRunsPerAccount)
            throw new AccountException(429, "run_limit_reached", "You have used today's runs. They start again tomorrow.");
        var all = await UseAsync("all", ct);
        if (all.Count >= _options.DailyRunsTotal)
            throw new AccountException(429, "run_limit_reached", "Career Studio has used today's runs. They start again tomorrow.");

        CodeRunResult result;
        try
        {
            result = await runner.RunAsync(language, code, stdin, ct);
        }
        catch (CodeRunnerException e)
        {
            // Our own message only: nothing of the program is logged.
            logger.LogWarning("A code run failed: {Reason}", e.Message);
            throw new AiUnavailableException("The code could not be run just now. Try again in a moment.");
        }

        mine.Count++;
        all.Count++;
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            // Two runs at once creating the same day's counter: the count is off by one, which does not matter.
        }
        return new CodeRunDto(result.Outcome, result.Stdout, result.Stderr, result.CompileOutput, result.TimeMs, Math.Max(0, _options.DailyRunsPerAccount - mine.Count));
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

    private async Task<CodeRunUse> UseAsync(string scope, CancellationToken ct)
    {
        var day = Today;
        var use = await db.Set<CodeRunUse>().FirstOrDefaultAsync(u => u.Scope == scope && u.Day == day, ct);
        if (use is null) db.Set<CodeRunUse>().Add(use = new CodeRunUse { Scope = scope, Day = day });
        return use;
    }
}
