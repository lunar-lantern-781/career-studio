using System.Collections.Concurrent;
using System.Security.Claims;
using CareerStudio.Modules.Inbox.DataObjects;
using CareerStudio.Modules.Shared;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace CareerStudio.Modules.Inbox.Managers;

/// <param name="State"><c>idle</c> (nothing started), <c>running</c>, <c>done</c> or <c>failed</c>.</param>
/// <param name="Step">While running: the step it is on (job, match, tailoring, reply, draft). After <c>done</c>, the last one.</param>
/// <param name="StepNumber">1-based position of <paramref name="Step"/> in <paramref name="Steps"/>, for a progress bar; 0 when nothing has started.</param>
/// <param name="PositionId">The job made from the email, once there is one: the page can open it while the rest runs.</param>
public sealed record PrepareStatusDto(string State, string? Step, int StepNumber, int Steps, Guid? PositionId, string? ErrorCode, string? Message, DateTime? StartedAt, DateTime? FinishedAt);

/// <summary>
/// Runs "tailor and draft the reply" for a job email in the background so the page can answer at once and ask how it is going: the work
/// takes about a minute. Progress is kept in memory (this application runs as one instance), so after a restart a run that was going
/// is lost and the status falls back to what the email itself says (prepared or not). It makes a draft in the person's Gmail and
/// never sends anything.
/// </summary>
public sealed class PrepareRunner(IServiceScopeFactory scopes, TimeProvider clock, IHostApplicationLifetime lifetime, ILogger<PrepareRunner> logger)
{
    /// <summary>Runs at the same time across all people: each is up to a minute of AI work.</summary>
    public const int MaxRunning = 4;
    private readonly object _gate = new();
    private static readonly TimeSpan Keep = TimeSpan.FromMinutes(30);
    private static readonly TimeSpan Longest = TimeSpan.FromMinutes(5);
    private sealed class Run
    {
        public string State = "running";
        public string? Step;
        public string? ErrorCode, Message;
        public DateTime StartedAt;
        public DateTime? FinishedAt;
    }
    private readonly ConcurrentDictionary<(Guid User, Guid Lead), Run> _runs = new();

    /// <summary>
    /// Starts the run, or finds the one already going for this email. One run at a time per person (another email is refused until it ends) and at most
    /// <see cref="MaxRunning"/> across everyone. The check and the registration are one step. An email that already has a prepared reply (<paramref name="preparedAt"/>,
    /// which survives a restart) is "done", not run again.
    /// </summary>
    public PrepareStatusDto Start(Guid userId, Guid leadId, Guid? positionId, DateTime? preparedAt = null)
    {
        var now = clock.GetUtcNow().UtcDateTime;
        Run run;
        lock (_gate)
        {
            foreach (var (key, old) in _runs) if (old.FinishedAt is { } at && now - at > Keep) _runs.TryRemove(key, out _);
            if (_runs.TryGetValue((userId, leadId), out var existing))
            {
                if (existing.State == "done" || (existing.State == "running" && now - existing.StartedAt < Longest)) return Describe(existing, positionId, existing.State == "done");
            }
            else if (preparedAt is not null) return Status(userId, leadId, positionId, preparedAt);
            var going = _runs.Where(r => r.Value.State == "running" && now - r.Value.StartedAt < Longest).ToList();
            if (going.Any(r => r.Key.User == userId))
                throw new StateConflictException("prepare_busy", "Another job email is being prepared. Wait for it to finish, then start this one.");
            if (going.Count >= MaxRunning)
                throw new StateConflictException("prepare_busy", "Several replies are being prepared right now. Try again in a minute.");
            run = new Run { StartedAt = now };
            _runs[(userId, leadId)] = run; // a failed run may be tried again
        }
        // Not the request's context: the run sets up its own, and must not touch the request's.
        using (ExecutionContext.SuppressFlow()) _ = Task.Run(() => ExecuteAsync(userId, leadId, run));
        return Describe(run, positionId, false);
    }

    /// <summary>Whether a finished run is remembered for this email. Ask before reading the email, then <see cref="ForgetFinished"/> can trust what was read.</summary>
    public bool Finished(Guid userId, Guid leadId) => _runs.TryGetValue((userId, leadId), out var run) && run.State == "done";

    /// <summary>
    /// Drops a finished run whose reply is gone (its job was deleted), so "done" is not said about a reply that no longer exists. Only for a run that
    /// had already finished before the email was read: one that finished in between is newer than what was read.
    /// </summary>
    public void ForgetFinished(Guid userId, Guid leadId)
    {
        lock (_gate) if (Finished(userId, leadId)) _runs.TryRemove((userId, leadId), out _);
    }

    /// <summary>
    /// How the run is going, after starting it when <paramref name="start"/> is true. <paramref name="read"/> gives the email's job and when its reply was prepared.
    /// A run can end just after the email was read: then it is over, but what was read has no job yet, so the email is read once more. "Done" always comes with its job.
    /// </summary>
    public async Task<PrepareStatusDto> CurrentAsync(Guid userId, Guid leadId, bool start, Func<Task<(Guid? PositionId, DateTime? PreparedAt)>> read)
    {
        var finished = Finished(userId, leadId); // before the email is read, so what is read is at least as new as the run
        var (positionId, preparedAt) = await read();
        if (finished && preparedAt is null) ForgetFinished(userId, leadId);
        var status = start ? Start(userId, leadId, positionId, preparedAt) : Status(userId, leadId, positionId, preparedAt);
        if (status.State is not ("done" or "failed") || status.PositionId is not null) return status;
        (positionId, preparedAt) = await read();
        return Status(userId, leadId, positionId, preparedAt);
    }

    /// <summary>How the run is going; without one in memory, whether the email has a prepared reply.</summary>
    public PrepareStatusDto Status(Guid userId, Guid leadId, Guid? positionId, DateTime? preparedAt)
    {
        if (_runs.TryGetValue((userId, leadId), out var run)) return Describe(run, positionId, false);
        return preparedAt is null ? new PrepareStatusDto("idle", null, 0, PrepareSteps.All.Count, positionId, null, null, null, null)
            : new PrepareStatusDto("done", PrepareSteps.Draft, PrepareSteps.All.Count, PrepareSteps.All.Count, positionId, null, null, null, DateTime.SpecifyKind(preparedAt.Value, DateTimeKind.Utc));
    }

    private PrepareStatusDto Describe(Run r, Guid? positionId, bool _) =>
        new(r.State, r.Step, r.Step is null ? 0 : PrepareSteps.All.ToList().IndexOf(r.Step) + 1, PrepareSteps.All.Count, positionId, r.ErrorCode, r.Message,
            DateTime.SpecifyKind(r.StartedAt, DateTimeKind.Utc), r.FinishedAt is { } f ? DateTime.SpecifyKind(f, DateTimeKind.Utc) : null);

    private sealed class Steps(Action<string> report) : IProgress<string> { public void Report(string value) => report(value); }

    private async Task ExecuteAsync(Guid userId, Guid leadId, Run run)
    {
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            // The managers ask who the caller is from the request: give this scope a request of its own that says it is this person.
            var http = new DefaultHttpContext { RequestServices = scope.ServiceProvider, User = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, userId.ToString())], "background")) };
            scope.ServiceProvider.GetRequiredService<IHttpContextAccessor>().HttpContext = http;
            // Cut off after the longest time, and when the application is stopping.
            using var limit = CancellationTokenSource.CreateLinkedTokenSource(lifetime.ApplicationStopping);
            limit.CancelAfter(Longest);
            await scope.ServiceProvider.GetRequiredService<MailPrepManager>().PrepareAsync(leadId, limit.Token, new Steps(step => run.Step = step));
            run.State = "done";
        }
        catch (AppException e)
        {
            (run.State, run.ErrorCode, run.Message) = ("failed", e.Code, e.Message);
            logger.LogWarning("Preparing a job email failed: {Code}", e.Code);
        }
        catch (Exception e)
        {
            var stopping = lifetime.ApplicationStopping.IsCancellationRequested;
            (run.State, run.ErrorCode, run.Message) = ("failed", "prepare_failed", stopping ? "Career Studio was restarting. Try again in a moment." : "The reply could not be prepared just now. Try again in a moment.");
            // Where it failed, never what the person's email said: the type, the inner type and the method are enough to find it.
            logger.LogError("Preparing a job email failed unexpectedly at step {Step}: {Type} (inner {Inner}) in {Where}{Stopping}", run.Step ?? "start", e.GetType().Name,
                e.InnerException?.GetType().Name ?? "none", e.TargetSite is { } m ? $"{m.DeclaringType?.Name}.{m.Name}" : "unknown", stopping ? ", application stopping" : "");
        }
        finally { run.FinishedAt = clock.GetUtcNow().UtcDateTime; }
    }
}
