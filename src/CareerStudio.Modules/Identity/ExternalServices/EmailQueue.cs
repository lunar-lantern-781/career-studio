using System.Threading.Channels;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace CareerStudio.Modules.Identity.ExternalServices;

/// <summary>
/// Where an account email waits to be sent. A request puts the email here and answers at once, so how long a send takes
/// (or whether it fails) can not show whether an address has an account.
/// </summary>
public interface IEmailQueue
{
    /// <summary>False when the queue is full: the email was not taken.</summary>
    bool TryEnqueue(EmailMessage message);

    /// <summary>Work done in the background for the same reason: how long it takes must not show in the answer. False when the queue is full.</summary>
    bool TryEnqueueWork(Func<IServiceProvider, CancellationToken, Task> work);
}

/// <summary>
/// One background sender for a bounded queue. A delivery problem is logged without the address or the text (which holds a
/// one-time link) and the email is not retried: every one can be asked for again. On a stop, what is waiting is sent
/// for a few seconds more.
/// </summary>
public sealed class EmailQueue(IServiceScopeFactory scopes, ILogger<EmailQueue> logger) : BackgroundService, IEmailQueue
{
    public const int Capacity = 200;
    private static readonly TimeSpan LastCall = TimeSpan.FromSeconds(5);
    private readonly Channel<Func<IServiceProvider, CancellationToken, Task>> _queue =
        Channel.CreateBounded<Func<IServiceProvider, CancellationToken, Task>>(new BoundedChannelOptions(Capacity) { FullMode = BoundedChannelFullMode.Wait, SingleReader = true });

    public bool TryEnqueue(EmailMessage message) =>
        TryEnqueueWork(async (sp, ct) =>
        {
            if (!await sp.GetRequiredService<IEmailSender>().SendAsync(message, ct)) logger.LogWarning("An account email could not be sent.");
        });

    public bool TryEnqueueWork(Func<IServiceProvider, CancellationToken, Task> work)
    {
        if (_queue.Writer.TryWrite(work)) return true;
        logger.LogWarning("The email queue is full; an email was not taken.");
        return false;
    }

    protected override async Task ExecuteAsync(CancellationToken stopping)
    {
        // The one in hand when a stop comes gets the same few seconds as those waiting.
        using var inHand = new CancellationTokenSource();
        using var _ = stopping.Register(() => inHand.CancelAfter(LastCall));
        var dropped = 0;
        try
        {
            while (await _queue.Reader.WaitToReadAsync(stopping))
            {
                if (!_queue.Reader.TryRead(out var work)) continue;
                if (!await RunAsync(work, inHand.Token, stopping)) dropped++;
            }
        }
        catch (OperationCanceledException) { }

        // Stopping: what is already waiting still goes, for a few seconds.
        using var grace = new CancellationTokenSource(LastCall);
        while (_queue.Reader.TryRead(out var work))
        {
            if (grace.IsCancellationRequested) { dropped++; continue; }
            if (!await RunAsync(work, grace.Token, grace.Token)) dropped++;
        }
        if (dropped > 0) logger.LogWarning("{Count} account emails were not sent before shutdown.", dropped);
    }

    /// <summary>Runs one item. True when it ran to its end; false when the stop cut it short. Nothing else ends the worker.</summary>
    private async Task<bool> RunAsync(Func<IServiceProvider, CancellationToken, Task> work, CancellationToken ct, CancellationToken stop)
    {
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            await work(scope.ServiceProvider, ct);
            return true;
        }
        catch (Exception e)
        {
            // A cancellation of the sender's own (a timeout) is a failure of that one email, like any other. Not e: its text can hold the request, which holds the address.
            if (stop.IsCancellationRequested && e is OperationCanceledException) return false;
            logger.LogWarning("An account email could not be sent ({Kind}).", e.GetType().Name);
            return true;
        }
    }
}
