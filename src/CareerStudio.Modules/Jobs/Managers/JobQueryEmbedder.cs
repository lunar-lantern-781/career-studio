using System.Collections.Concurrent;
using CareerStudio.Modules.Jobs.BusinessObjects;
using CareerStudio.Modules.Jobs.ExternalServices;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace CareerStudio.Modules.Jobs.Managers;

/// <summary>
/// Turns what someone searched for into numbers, once: the same words are answered from memory for a while (ADR 0056).
/// It never fails a search: with the feature off, no key, no allowance left, a slow or failing service, the answer is
/// nothing and the search goes on by words. It keeps its own count in its own scope, so it can run beside a search's queries.
/// </summary>
public sealed class JobQueryEmbedder(IJobEmbedder embedder, EmbeddingGuards guards, IServiceScopeFactory scopes, IOptions<JobSemanticOptions> options, TimeProvider clock, ILogger<JobQueryEmbedder> logger)
{
    private const int MaxKept = 2000;
    private readonly ConcurrentDictionary<string, (float[] Vector, DateTime At)> _kept = new(StringComparer.Ordinal);

    public bool Available => options.Value.Enabled && embedder.IsConfigured;

    public async Task<float[]?> EmbedAsync(string words, CancellationToken ct, Guid? person = null)
    {
        var settings = options.Value;
        if (!Available || settings.Dimensions != 512) return null;
        var text = JobEmbeddingText.Query(words);
        if (text.Length < 2) return null;
        var key = JobEmbeddingText.Hash(text, settings.Model, settings.Dimensions);
        var now = clock.GetUtcNow().UtcDateTime;
        if (_kept.TryGetValue(key, out var hit) && hit.At > now.AddMinutes(-Math.Max(1, settings.QueryCacheMinutes))) return hit.Vector;

        // The same words asked at the same moment are sent once: the next one waits, then finds the numbers kept.
        using var turn = await guards.LockAsync("q:" + key, ct);
        now = clock.GetUtcNow().UtcDateTime;
        if (_kept.TryGetValue(key, out hit) && hit.At > now.AddMinutes(-Math.Max(1, settings.QueryCacheMinutes))) return hit.Vector;
        if (person is { } who && !guards.TryTake(who, 1, now, settings.DailyEmbeddingsPerPerson)) return null;

        var tokens = JobEmbeddingText.EstimateTokens([text]);
        bool reserved;
        await using (var scope = scopes.CreateAsyncScope())
        {
            try { reserved = await scope.ServiceProvider.GetRequiredService<JobEmbeddingBudget>().ReserveAsync(tokens, ct); }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                logger.LogWarning(e, "Counting the tokens for a search failed; the search goes on by words.");
                return null;
            }
        }
        if (!reserved) return null;

        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromMilliseconds(Math.Clamp(settings.QueryTimeoutMilliseconds, 100, 30_000)));
        long actual = tokens;
        float[]? vector = null;
        var billed = true;
        try
        {
            var batch = await embedder.EmbedAsync([text], timeout.Token);
            actual = batch.Tokens;
            vector = batch.Vectors is { Count: 1 } && batch.Vectors[0] is { } v && v.Length == settings.Dimensions ? v : null;
        }
        catch (EmbedderException e)
        {
            billed = !e.NotCharged;
            logger.LogWarning("The embedding service could not be used for a search: {Reason}", e.Message);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            // Anything else (an answer of an unexpected shape): the search goes on by words, and what was reserved stays counted.
            logger.LogWarning(e, "The embedding service gave an answer that could not be used; the search goes on by words.");
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            logger.LogWarning("The embedding service was too slow for a search; the search goes on by words.");
        }
        finally
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                var budget = scope.ServiceProvider.GetRequiredService<JobEmbeddingBudget>();
                if (!billed) await budget.ReleaseAsync(tokens, now);
                else if (vector is not null) await budget.AdjustAsync(tokens, actual, now);
            }
            catch (Exception e) when (e is not OperationCanceledException) { logger.LogWarning(e, "Settling the tokens for a search failed."); }
        }
        if (vector is null) return null;
        if (_kept.Count >= MaxKept) _kept.Clear();
        _kept[key] = (vector, now);
        return vector;
    }
}
