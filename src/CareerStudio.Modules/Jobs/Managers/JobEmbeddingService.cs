using CareerStudio.Modules.Jobs.ExternalServices;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace CareerStudio.Modules.Jobs.Managers;

/// <summary>
/// Fills in the numbers for open jobs in small batches, away from any request (ADR 0056). Does nothing unless
/// <c>JobSemantic:Enabled</c> is on and a key is set. Slows down when there is nothing to do, after a failure, and
/// when the month's allowance is used; a search is never held up by it.
/// </summary>
public sealed class JobEmbeddingService(IServiceScopeFactory scopes, IOptions<JobSemanticOptions> options, ILogger<JobEmbeddingService> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stopping)
    {
        var settings = options.Value;
        if (!settings.Enabled || !settings.Schedule) return;
        // Let the app finish starting before the first round.
        try { await Task.Delay(TimeSpan.FromSeconds(5), stopping); } catch (OperationCanceledException) { return; }
        while (!stopping.IsCancellationRequested)
        {
            TimeSpan wait;
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                var result = await scope.ServiceProvider.GetRequiredService<JobSemanticManager>().FillAsync(stopping);
                if (result.Sent > 0) logger.LogInformation("Job meaning numbers: {Sent} sent, {Unchanged} unchanged, {Removed} removed, {Tokens} tokens.", result.Sent, result.Unchanged, result.Removed, result.Tokens);
                wait = result.State switch
                {
                    FillState.More => TimeSpan.FromMilliseconds(Math.Clamp(settings.PauseMilliseconds, 0, 60_000)),
                    FillState.LimitReached => TimeSpan.FromMinutes(Math.Clamp(settings.LimitWaitMinutes, 1, 1440)),
                    FillState.Failed => TimeSpan.FromSeconds(Math.Clamp(settings.BackoffSeconds, 1, 3600)),
                    _ => TimeSpan.FromSeconds(Math.Clamp(settings.IdleSeconds, 1, 3600)),
                };
            }
            catch (OperationCanceledException) { return; }
            catch (Exception e)
            {
                // Whatever went wrong, the app and its searches go on; try again later.
                logger.LogError(e, "Filling job meaning numbers failed unexpectedly.");
                wait = TimeSpan.FromSeconds(Math.Clamp(settings.BackoffSeconds, 1, 3600));
            }
            try { await Task.Delay(wait, stopping); } catch (OperationCanceledException) { return; }
        }
    }
}
