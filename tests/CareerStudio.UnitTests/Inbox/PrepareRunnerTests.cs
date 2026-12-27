using CareerStudio.Modules.Inbox.Managers;
using CareerStudio.Modules.Shared;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;

namespace CareerStudio.UnitTests.Inbox;

public class PrepareRunnerTests
{
    private sealed class Clock : TimeProvider { public override DateTimeOffset GetUtcNow() => new(2026, 12, 23, 12, 0, 0, TimeSpan.Zero); }

    private sealed class Lifetime : IHostApplicationLifetime
    {
        public CancellationTokenSource Stopping { get; } = new();
        public CancellationToken ApplicationStarted => CancellationToken.None;
        public CancellationToken ApplicationStopping => Stopping.Token;
        public CancellationToken ApplicationStopped => CancellationToken.None;
        public void StopApplication() => Stopping.Cancel();
    }

    /// <summary>A scope factory whose scopes cannot be made until released: a run that has started stays "running", and then fails fast.</summary>
    private sealed class HeldScopes : IServiceScopeFactory
    {
        public ManualResetEventSlim Release { get; } = new(false);
        public int Opened;
        public IServiceScope CreateScope()
        {
            Interlocked.Increment(ref Opened);
            Release.Wait(TimeSpan.FromSeconds(20));
            throw new InvalidOperationException("no services in this test");
        }
    }

    private static (PrepareRunner Runner, HeldScopes Scopes, Lifetime Lifetime) Make()
    {
        var scopes = new HeldScopes();
        var lifetime = new Lifetime();
        return (new PrepareRunner(scopes, new Clock(), lifetime, NullLogger<PrepareRunner>.Instance), scopes, lifetime);
    }

    [Fact]
    public void Starting_several_emails_for_one_person_at_once_lets_exactly_one_run()
    {
        var (runner, scopes, _) = Make();
        var user = Guid.NewGuid();
        var results = new System.Collections.Concurrent.ConcurrentBag<string>();
        using var barrier = new Barrier(12);
        Parallel.For(0, 12, new ParallelOptions { MaxDegreeOfParallelism = 12 }, _ =>
        {
            barrier.SignalAndWait();
            try { runner.Start(user, Guid.NewGuid(), null); results.Add("started"); }
            catch (StateConflictException e) { results.Add(e.Code); }
        });
        scopes.Release.Set();
        Assert.Equal(1, results.Count(r => r == "started"));
        Assert.Equal(11, results.Count(r => r == "prepare_busy"));
    }

    [Fact]
    public void Across_everyone_only_a_few_runs_go_at_the_same_time()
    {
        var (runner, scopes, _) = Make();
        var outcomes = Enumerable.Range(0, PrepareRunner.MaxRunning + 2).Select(_ =>
        {
            try { runner.Start(Guid.NewGuid(), Guid.NewGuid(), null); return "started"; }
            catch (StateConflictException e) { return e.Code; }
        }).ToList();
        scopes.Release.Set();
        Assert.Equal(PrepareRunner.MaxRunning, outcomes.Count(o => o == "started"));
        Assert.Equal(2, outcomes.Count(o => o == "prepare_busy"));
    }

    [Fact]
    public void An_email_that_already_has_a_prepared_reply_is_done_even_after_a_restart_and_no_run_starts()
    {
        var (runner, scopes, _) = Make();
        var prepared = new DateTime(2026, 12, 22, 9, 0, 0, DateTimeKind.Utc);
        var status = runner.Start(Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), prepared);
        Assert.Equal(("done", prepared), (status.State, status.FinishedAt));
        Assert.Equal(0, scopes.Opened);
    }

    [Fact]
    public void A_run_that_ends_while_the_application_is_stopping_says_so_and_is_failed_not_stuck()
    {
        var (runner, scopes, lifetime) = Make();
        var (user, lead) = (Guid.NewGuid(), Guid.NewGuid());
        runner.Start(user, lead, null);
        lifetime.Stopping.Cancel();
        scopes.Release.Set();
        PrepareStatusDto status = runner.Status(user, lead, null, null);
        for (var i = 0; i < 200 && status.State == "running"; i++) { Thread.Sleep(25); status = runner.Status(user, lead, null, null); }
        Assert.Equal(("failed", "prepare_failed"), (status.State, status.ErrorCode));
        Assert.Contains("restarting", status.Message);
    }
}
