using System.Text.RegularExpressions;
using CareerStudio.Modules.Jobs.ExternalServices;

namespace CareerStudio.IntegrationTests;

/// <summary>
/// Stands in for OpenAI's embeddings: reaches nothing. A text becomes a list of 512 numbers from the words in
/// <see cref="Concepts"/> it holds (each word names one position), so a test says which words "mean alike" by giving them the same position.
/// A text with none of them points somewhere of its own, which is far from all the rest. Records every text it was given.
/// </summary>
public sealed partial class FakeJobEmbedder : IJobEmbedder
{
    public bool IsConfigured { get; set; } = true;
    /// <summary>Word (lower case) to the position it adds to. Words alike in meaning share one.</summary>
    public Dictionary<string, int> Concepts { get; } = new(StringComparer.Ordinal);
    public bool Fail { get; set; }
    /// <summary>When failing: whether the service is known not to have billed.</summary>
    public bool FailNotCharged { get; set; } = true;
    /// <summary>Waits this long (until cancelled) before answering.</summary>
    public TimeSpan Delay { get; set; }
    /// <summary>The tokens counted for each text sent.</summary>
    public int TokensPerText { get; set; } = 100;
    private readonly List<string> _sent = [];
    private int _calls;

    public int Calls => Volatile.Read(ref _calls);
    public IReadOnlyList<string> Sent { get { lock (_sent) return [.. _sent]; } }

    public void Reset()
    {
        lock (_sent) _sent.Clear();
        Interlocked.Exchange(ref _calls, 0);
        Fail = false; FailNotCharged = true; Delay = TimeSpan.Zero; IsConfigured = true;
    }

    public async Task<EmbeddingBatch> EmbedAsync(IReadOnlyList<string> texts, CancellationToken ct)
    {
        Interlocked.Increment(ref _calls);
        lock (_sent) _sent.AddRange(texts);
        if (Delay > TimeSpan.Zero) await Task.Delay(Delay, ct);
        if (Fail) throw new EmbedderException("The embedding service answered 500.") { NotCharged = FailNotCharged };
        return new EmbeddingBatch(texts.Select(VectorOf).ToList(), texts.Count * TokensPerText);
    }

    public float[] VectorOf(string text)
    {
        var v = new float[512];
        foreach (Match m in Words().Matches(text.ToLowerInvariant()))
            if (Concepts.TryGetValue(m.Value, out var at)) v[at] += 1;
        var length = Math.Sqrt(v.Sum(x => (double)x * x));
        if (length == 0)
        {
            // Nothing it knows: a direction of its own for this text, which is far from every other, as unrelated texts are.
            var random = new Random(text.Aggregate(17, (h, c) => unchecked(h * 31 + c)));
            for (var i = 0; i < v.Length; i++) v[i] = (float)random.NextDouble() - 0.5f;
            length = Math.Sqrt(v.Sum(x => (double)x * x));
        }
        for (var i = 0; i < v.Length; i++) v[i] = (float)(v[i] / length);
        return v;
    }

    [GeneratedRegex("[a-z0-9]+(?:-[a-z0-9]+)*")]
    private static partial Regex Words();
}
