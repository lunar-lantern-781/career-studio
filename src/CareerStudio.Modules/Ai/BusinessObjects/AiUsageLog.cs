using System.Text.Json;
using System.Text.Json.Nodes;

namespace CareerStudio.Modules.Ai.BusinessObjects;

/// <param name="InputTokens">All input tokens, cached ones included.</param>
/// <param name="OutputTokens">All output tokens, reasoning ones included.</param>
/// <param name="Cost">An estimate in US dollars from the list prices held here; null for a model that is not in the list.</param>
public sealed record AiCall(
    DateTime At, string Task, string Model, double Seconds, int InputTokens, int CachedTokens, int OutputTokens, int ReasoningTokens, string? Tier, double? Cost);

/// <summary>
/// A temporary record of every call made to the AI provider: which kind of work, which model, how long it took
/// and how many tokens it used. It exists so that models can be compared on the same job. It holds no prompts,
/// answers or personal data. The latest calls are kept in memory and appended to a file under <c>artifacts/</c>
/// (not committed) so they survive a restart. This is a single-user, local tool: calls are not kept per user.
/// </summary>
public sealed class AiUsageLog
{
    private const int Kept = 500;
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private readonly List<AiCall> _calls = [];
    private readonly Lock _gate = new();
    private readonly string? _file;

    /// <summary>US dollars per million tokens (input, cached input, output), from OpenAI's price list on 2026-12-01.</summary>
    private static readonly Dictionary<string, (double Input, double Cached, double Output)> Prices = new(StringComparer.OrdinalIgnoreCase)
    {
        ["gpt-5.6-luna"] = (0.20, 0.02, 1.20), ["gpt-5.6-terra"] = (2.00, 0.20, 12.00), ["gpt-5.6-sol"] = (5.00, 0.50, 30.00),
        ["gpt-5.4"] = (2.50, 0.25, 15.00), ["gpt-5.4-mini"] = (0.75, 0.075, 4.50), ["gpt-5.5"] = (5.00, 0.50, 30.00),
        ["gpt-6-luna"] = (0.10, 0.01, 0.50), ["gpt-6.2-astra"] = (8.00, 0.40, 40.00),
    };

    /// <summary>The file is under <c>artifacts/</c> unless CAREERSTUDIO_AI_USAGE_FILE names another (used to keep test runs apart).</summary>
    public AiUsageLog() : this(Environment.GetEnvironmentVariable("CAREERSTUDIO_AI_USAGE_FILE") is { Length: > 0 } named
        ? named : Path.Combine(Directory.GetCurrentDirectory(), "artifacts", "ai-usage.jsonl")) { }

    public AiUsageLog(string? file)
    {
        _file = file;
        try
        {
            if (file is not null && File.Exists(file))
                foreach (var line in File.ReadLines(file).TakeLast(Kept))
                    if (JsonSerializer.Deserialize<AiCall>(line, Json) is { } call) _calls.Add(call);
        }
        catch (Exception e) when (e is IOException or JsonException or UnauthorizedAccessException) { }
    }

    /// <summary>Records one call from the provider's own usage figures (the Responses and chat completions APIs name them differently).</summary>
    public void Record(string task, string model, TimeSpan elapsed, JsonObject? reply)
    {
        var usage = reply?["usage"] as JsonObject;
        int Number(params string[] path)
        {
            JsonNode? node = usage;
            foreach (var key in path) node = (node as JsonObject)?[key];
            return node is JsonValue value && value.TryGetValue<int>(out var n) ? n : 0;
        }
        var input = Math.Max(Number("input_tokens"), Number("prompt_tokens"));
        var output = Math.Max(Number("output_tokens"), Number("completion_tokens"));
        var cached = Math.Max(Number("input_tokens_details", "cached_tokens"), Number("prompt_tokens_details", "cached_tokens"));
        var reasoning = Math.Max(Number("output_tokens_details", "reasoning_tokens"), Number("completion_tokens_details", "reasoning_tokens"));
        var tier = reply?["service_tier"] is JsonValue t && t.TryGetValue<string>(out var name) ? name : null;

        double? cost = null;
        if (Prices.TryGetValue(model, out var price))
        {
            cost = ((input - cached) * price.Input + cached * price.Cached + output * price.Output) / 1_000_000;
            if (tier == "priority") cost *= 2; // the fast tier is listed at twice the standard rate
        }
        var call = new AiCall(DateTime.UtcNow, task, model, Math.Round(elapsed.TotalSeconds, 1), input, cached, output, reasoning, tier, cost is null ? null : Math.Round(cost.Value, 5));
        lock (_gate)
        {
            _calls.Add(call);
            if (_calls.Count > Kept) _calls.RemoveRange(0, _calls.Count - Kept);
            try
            {
                if (_file is not null)
                {
                    Directory.CreateDirectory(Path.GetDirectoryName(_file)!);
                    File.AppendAllText(_file, JsonSerializer.Serialize(call, Json) + "\n");
                }
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        }
    }

    /// <summary>The latest calls, newest first.</summary>
    public IReadOnlyList<AiCall> Recent(int count = 100)
    {
        lock (_gate) return _calls.AsEnumerable().Reverse().Take(count).ToList();
    }

    public sealed record Total(string Task, string Model, int Calls, double AverageSeconds, int InputTokens, int OutputTokens, double? Cost);

    /// <summary>Everything kept, added up by kind of work and model.</summary>
    public IReadOnlyList<Total> Totals()
    {
        lock (_gate)
            return _calls.GroupBy(c => (c.Task, c.Model)).OrderBy(g => g.Key.Task).ThenBy(g => g.Key.Model)
                .Select(g => new Total(g.Key.Task, g.Key.Model, g.Count(), Math.Round(g.Average(c => c.Seconds), 1), g.Sum(c => c.InputTokens), g.Sum(c => c.OutputTokens),
                    g.All(c => c.Cost is not null) ? Math.Round(g.Sum(c => c.Cost!.Value), 4) : null))
                .ToList();
    }
}
