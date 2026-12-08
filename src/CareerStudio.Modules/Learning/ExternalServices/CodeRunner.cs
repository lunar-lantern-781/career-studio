using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace CareerStudio.Modules.Learning.ExternalServices;

/// <summary>What happened when a program was compiled and run. Text only; nothing here is trusted or executed by us.</summary>
/// <param name="Outcome">One of <see cref="RunOutcomes"/>.</param>
/// <param name="CompileOutput">What the compiler said, when it refused the program (or warned).</param>
public sealed record CodeRunResult(string Outcome, string Stdout, string Stderr, string CompileOutput, int? TimeMs);

public static class RunOutcomes
{
    public const string Ok = "ok";
    public const string CompileError = "compile_error";
    public const string RuntimeError = "runtime_error";
    public const string TimedOut = "timed_out";
}

public interface ICodeRunner
{
    bool IsConfigured { get; }
    /// <summary>The languages that can be run, by the names the application uses for them.</summary>
    IReadOnlyCollection<string> Languages { get; }
    Task<CodeRunResult> RunAsync(string language, string code, string? stdin, CancellationToken ct);
}

public sealed class CodeRunnerLanguage
{
    /// <summary>Which of the service's hosts runs this language: "Main" or "Extra".</summary>
    public string Service { get; set; } = "Main";
    /// <summary>The service's own number for the language and version.</summary>
    public int Id { get; set; }
}

public sealed class CodeRunnerOptions
{
    /// <summary>
    /// The key for the code-running service. A secret: user-secrets or a vault, never a settings file. For a
    /// Judge0 you host yourself it is that server's authentication token (AUTHN_TOKEN in its judge0.conf).
    /// </summary>
    public string? ApiKey { get; set; }
    /// <summary>
    /// Where Judge0 CE is: most languages. Your own server (for example http://192.168.1.20:2358), or
    /// https://judge0-ce.p.rapidapi.com to rent it through RapidAPI.
    /// </summary>
    public string MainUrl { get; set; } = "";
    /// <summary>
    /// Where Judge0 Extra CE is: it has C# on a current .NET, which the main one does not. Your own server, or
    /// https://judge0-extra-ce.p.rapidapi.com. Empty: the same place as <see cref="MainUrl"/>.
    /// </summary>
    public string ExtraUrl { get; set; } = "";
    /// <summary>
    /// The languages offered, each with the service and number that runs it. The numbers are the service's
    /// own and change when it adds versions, so they are settings.
    /// </summary>
    public Dictionary<string, CodeRunnerLanguage> Languages { get; set; } = new(StringComparer.OrdinalIgnoreCase)
    {
        ["csharp"] = new() { Service = "Extra", Id = 30 },      // C# (.NET Core SDK 8.0.302)
        ["java"] = new() { Service = "Main", Id = 91 },         // Java (JDK 17.0.6)
        ["python"] = new() { Service = "Main", Id = 113 },      // Python (3.14.0)
        ["javascript"] = new() { Service = "Main", Id = 102 },  // JavaScript (Node.js 22.08.0)
        ["typescript"] = new() { Service = "Main", Id = 101 },  // TypeScript (5.6.2)
        ["go"] = new() { Service = "Main", Id = 107 },          // Go (1.23.5)
        ["cpp"] = new() { Service = "Main", Id = 105 },         // C++ (GCC 14.1.0)
        ["sql"] = new() { Service = "Main", Id = 82 },          // SQL (SQLite 3.27.2)
    };
    /// <summary>Seconds of processor time a program may use.</summary>
    public double CpuSeconds { get; set; } = 5;
    /// <summary>Memory a program may use, in kilobytes.</summary>
    public int MemoryKb { get; set; } = 256_000;
    /// <summary>Runs one account may make in a day.</summary>
    public int DailyRunsPerAccount { get; set; } = 150;
    /// <summary>Runs all accounts together may make in a day: a ceiling on what the service can cost.</summary>
    public int DailyRunsTotal { get; set; } = 1500;
}

public sealed class CodeRunnerException(string message, Exception? inner = null) : Exception(message, inner);

/// <summary>
/// Compiles and runs a learner's program on Judge0, a hosted service that runs each submission in an isolated
/// sandbox of its own, with limits on time and memory (ADR 0031). The program never runs on this
/// application's servers. What comes back is text. The key, the program and its output are not logged.
/// </summary>
public sealed class Judge0Runner(HttpClient http, IOptions<CodeRunnerOptions> options, ILogger<Judge0Runner> logger) : ICodeRunner
{
    public const int MaxOutput = 20_000;
    private readonly CodeRunnerOptions _options = options.Value;

    // The hosting script stores "not-configured" in the vault when there is no key yet.
    public bool IsConfigured => !string.IsNullOrWhiteSpace(_options.ApiKey) && _options.ApiKey.Trim() != "not-configured"
        && Uri.TryCreate(_options.MainUrl, UriKind.Absolute, out var url) && url.Scheme is "http" or "https";
    public IReadOnlyCollection<string> Languages => _options.Languages.Keys;

    /// <summary>The request the service is sent. Text goes as base64 so that any character survives the journey.</summary>
    public static JsonObject RequestBody(int languageId, string code, string? stdin, CodeRunnerOptions options) => new()
    {
        ["language_id"] = languageId,
        ["source_code"] = Convert.ToBase64String(Encoding.UTF8.GetBytes(code)),
        ["stdin"] = Convert.ToBase64String(Encoding.UTF8.GetBytes(stdin ?? "")),
        ["cpu_time_limit"] = options.CpuSeconds,
        ["wall_time_limit"] = options.CpuSeconds * 2,
        ["memory_limit"] = options.MemoryKb,
        // The service lets a program use the network unless told otherwise. A learner's program has no need to.
        ["enable_network"] = false,
    };

    /// <summary>
    /// The request for one run. A Judge0 of one's own is given its token in X-Auth-Token; RapidAPI wants its
    /// own two headers. wait=true: the answer comes back with the result, so there is nothing to poll.
    /// </summary>
    public static HttpRequestMessage BuildRequest(string baseUrl, string key, JsonObject body)
    {
        var address = new Uri(baseUrl.TrimEnd('/') + "/submissions?base64_encoded=true&wait=true&fields=stdout,stderr,compile_output,message,status,time");
        var request = new HttpRequestMessage(HttpMethod.Post, address);
        if (address.Host.EndsWith(".rapidapi.com", StringComparison.OrdinalIgnoreCase))
        {
            request.Headers.TryAddWithoutValidation("X-RapidAPI-Key", key);
            request.Headers.TryAddWithoutValidation("X-RapidAPI-Host", address.Host);
        }
        else request.Headers.TryAddWithoutValidation("X-Auth-Token", key);
        request.Content = new StringContent(body.ToJsonString(), Encoding.UTF8, "application/json");
        return request;
    }

    public async Task<CodeRunResult> RunAsync(string language, string code, string? stdin, CancellationToken ct)
    {
        if (!IsConfigured) throw new CodeRunnerException("No code-running service is configured.");
        if (!_options.Languages.TryGetValue(language, out var target)) throw new CodeRunnerException("That language cannot be run.");
        var extra = string.Equals(target.Service, "Extra", StringComparison.OrdinalIgnoreCase) && Uri.TryCreate(_options.ExtraUrl, UriKind.Absolute, out _);
        using var request = BuildRequest(extra ? _options.ExtraUrl : _options.MainUrl, _options.ApiKey!.Trim(), RequestBody(target.Id, code, stdin, _options));

        try
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(TimeSpan.FromSeconds(Math.Clamp(_options.CpuSeconds * 2 + 30, 20, 90)));
            using var response = await http.SendAsync(request, timeout.Token);
            if (!response.IsSuccessStatusCode)
            {
                logger.LogWarning("The code-running service answered {Status}", (int)response.StatusCode);
                throw new CodeRunnerException((int)response.StatusCode is 429 or 503
                    ? "The code-running service is too busy or has no runs left for now."
                    : $"The code-running service answered {(int)response.StatusCode}.");
            }
            await using var body = await response.Content.ReadAsStreamAsync(timeout.Token);
            using var document = await JsonDocument.ParseAsync(body, cancellationToken: timeout.Token);
            return Parse(document.RootElement);
        }
        catch (Exception e) when (e is HttpRequestException or JsonException or OperationCanceledException && !ct.IsCancellationRequested)
        {
            logger.LogWarning("The code-running service could not be read: {Reason}", e.GetType().Name);
            throw new CodeRunnerException("The code-running service could not be reached.", e);
        }
    }

    /// <summary>
    /// Reads the service's answer. Its status numbers: 3 ran to the end, 4 ran but an expected output did not
    /// match (not used here), 5 out of time, 6 did not compile, 7 to 12 stopped with an error, 13 and 14 the
    /// service itself failed.
    /// </summary>
    public static CodeRunResult Parse(JsonElement root)
    {
        if (root.ValueKind != JsonValueKind.Object) throw new CodeRunnerException("The code-running service gave an answer that could not be read.");
        var status = root.TryGetProperty("status", out var s) && s.ValueKind == JsonValueKind.Object && s.TryGetProperty("id", out var id) && id.TryGetInt32(out var n) ? n : 0;
        var (stdout, stderr, compile, message) = (Text(root, "stdout"), Text(root, "stderr"), Text(root, "compile_output"), Text(root, "message"));
        // The time comes as "0.042" from some versions and as a number from others.
        int? time = !root.TryGetProperty("time", out var t) ? null
            : t.ValueKind == JsonValueKind.Number && t.TryGetDouble(out var number) ? (int)Math.Round(number * 1000)
            : t.ValueKind == JsonValueKind.String && double.TryParse(t.GetString(), System.Globalization.CultureInfo.InvariantCulture, out var seconds) ? (int)Math.Round(seconds * 1000)
            : null;
        var outcome = status switch
        {
            3 or 4 => RunOutcomes.Ok,
            5 => RunOutcomes.TimedOut,
            6 => RunOutcomes.CompileError,
            >= 7 and <= 12 => RunOutcomes.RuntimeError,
            _ => throw new CodeRunnerException("The code-running service could not run the program."),
        };
        // A program that stopped with an error may say why only in the service's own message.
        if (outcome == RunOutcomes.RuntimeError && stderr.Length == 0) stderr = message;
        return new CodeRunResult(outcome, stdout, stderr, compile, time);
    }

    /// <summary>A field of the answer as text: decoded from base64, without control characters, and cut to a sensible length.</summary>
    private static string Text(JsonElement root, string name)
    {
        if (!root.TryGetProperty(name, out var value) || value.ValueKind != JsonValueKind.String) return "";
        string text;
        try { text = Encoding.UTF8.GetString(Convert.FromBase64String(value.GetString()!.Replace("\n", "").Replace("\r", ""))); }
        catch (FormatException) { text = value.GetString()!; }
        text = new string(text.Replace("\r\n", "\n").Where(c => c is '\n' or '\t' || !char.IsControl(c)).ToArray());
        return text.Length <= MaxOutput ? text : text[..MaxOutput] + "\n… (cut: too much output)";
    }
}
