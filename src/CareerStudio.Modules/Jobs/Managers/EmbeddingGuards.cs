using System.Collections.Concurrent;

namespace CareerStudio.Modules.Jobs.Managers;

/// <summary>
/// Two guards on paid embedding calls, kept in memory of this process (one instance; a second instance has its own, and the
/// month's allowance, which is in the database, still holds for all). One: the same text asked for at the same moment is
/// sent once, because the second caller waits and then finds what the first kept. Two: a person has a modest number of new
/// embeddings a day, after which a search is answered by words (no error shown).
/// </summary>
public sealed class EmbeddingGuards
{
    private sealed class Gate { public readonly SemaphoreSlim Lock = new(1, 1); public int Users; }

    private readonly ConcurrentDictionary<string, Gate> _gates = new(StringComparer.Ordinal);
    private readonly object _count = new();
    private readonly Dictionary<Guid, (DateOnly Day, int Taken)> _taken = [];

    /// <summary>Waits for a turn on one key. A caller that stops waiting (its own cancellation) leaves the others untouched.</summary>
    public async Task<IDisposable> LockAsync(string key, CancellationToken ct)
    {
        Gate gate;
        lock (_gates)
        {
            gate = _gates.GetOrAdd(key, _ => new Gate());
            gate.Users++;
        }
        try { await gate.Lock.WaitAsync(ct); }
        catch
        {
            Leave(key, gate);
            throw;
        }
        return new Turn(() => { gate.Lock.Release(); Leave(key, gate); });
    }

    private void Leave(string key, Gate gate)
    {
        lock (_gates)
        {
            if (--gate.Users == 0) _gates.TryRemove(key, out _);
        }
    }

    private sealed class Turn(Action done) : IDisposable
    {
        private int _done;
        public void Dispose() { if (Interlocked.Exchange(ref _done, 1) == 0) done(); }
    }

    /// <summary>Takes <paramref name="n"/> of the person's embeddings for the day; false when that would pass <paramref name="perDay"/>.</summary>
    public bool TryTake(Guid person, int n, DateTime now, int perDay)
    {
        if (perDay <= 0) return true;
        var day = DateOnly.FromDateTime(now);
        lock (_count)
        {
            if (_taken.Count > 20_000) foreach (var old in _taken.Where(t => t.Value.Day != day).Select(t => t.Key).ToList()) _taken.Remove(old);
            var (was, taken) = _taken.GetValueOrDefault(person);
            if (was != day) taken = 0;
            if (taken + n > perDay) return false;
            _taken[person] = (day, taken + n);
            return true;
        }
    }
}
