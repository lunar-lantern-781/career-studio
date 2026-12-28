using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using CareerStudio.Modules.Profiles.ExternalServices;
using Microsoft.Extensions.Options;

namespace CareerStudio.Modules.Jobs.ExternalServices;

/// <summary>
/// Settings for finding jobs by meaning (ADR 0056). Off unless a deployment switches it on, and then only with an
/// OpenAI key: with either missing, searches are answered by words alone.
/// </summary>
public sealed class JobSemanticOptions
{
    public const string Section = "JobSemantic";

    public bool Enabled { get; set; }
    /// <summary>Whether the background filling runs. Tests turn it off and ask for a round when they want one.</summary>
    public bool Schedule { get; set; } = true;
    public string Model { get; set; } = "text-embedding-3-small";
    /// <summary>How many numbers describe one text. The table's column is made for 512; another size needs a migration.</summary>
    public int Dimensions { get; set; } = 512;
    /// <summary>US dollars per million tokens, from OpenAI's price list: used to turn the monthly limit into tokens.</summary>
    public decimal PricePerMillionTokensUsd { get; set; } = 0.02m;
    /// <summary>The most this may cost in a calendar month. Past it nothing new is sent; searches go on by words.</summary>
    public decimal MonthlyBudgetUsd { get; set; } = 1m;
    /// <summary>Jobs sent to the service in one request.</summary>
    public int BatchSize { get; set; } = 64;
    /// <summary>How long a filling request may take.</summary>
    public int FillTimeoutSeconds { get; set; } = 60;
    /// <summary>How long a search waits for its words to be turned into numbers before it answers by words alone.</summary>
    public int QueryTimeoutMilliseconds { get; set; } = 2000;
    /// <summary>A job's text is its title, department and description, cut to this many characters.</summary>
    public int TextChars { get; set; } = 4000;
    /// <summary>How far in meaning a job may be from the search and still be added: cosine distance, 0 is the same and 1 is unrelated.</summary>
    public double MaxDistance { get; set; } = 0.47;
    /// <summary>A job may be added only if it is within this of the best one found by meaning: a job much farther than the best is not like what was asked for.</summary>
    /// <summary>Where the words found nothing and nothing is within <see cref="MaxDistance"/>: up to <see cref="FallbackCount"/> within this distance.</summary>
    public double FallbackDistance { get; set; } = 0.50;

    /// <summary>Days the numbers of a listing from elsewhere (our own cache of public postings) are kept.</summary>
    /// <summary>New embeddings one person may cause in a day (searches and jobs like this one); after that a search is answered by words.</summary>
    public int DailyEmbeddingsPerPerson { get; set; } = 200;

    public int ListingKeepDays { get; set; } = 90;

    public int FallbackCount { get; set; } = 3;

    public double Band { get; set; } = 0.05;
    /// <summary>
    /// How close a job must be to the one being read to be offered as like it: cosine distance between two jobs' numbers. Two jobs are
    /// both long texts, so they sit closer than a few search words do to a job, and this is lower than <see cref="MaxDistance"/>.
    /// </summary>
    public double SimilarMaxDistance { get; set; } = 0.30;
    /// <summary>As <see cref="Band"/>, for jobs like one.</summary>
    public double SimilarBand { get; set; } = 0.12;
    /// <summary>How many similar jobs are offered, at most.</summary>
    public int SimilarCount { get; set; } = 6;
    /// <summary>The longest the list of similar jobs takes, whatever it waits on; past it the page is told it is not available.</summary>
    public int SimilarTimeoutMilliseconds { get; set; } = 3000;
    /// <summary>The most jobs found only by meaning that one search adds.</summary>
    public int MaxExtraResults { get; set; } = 10;
    /// <summary>How long the numbers for a set of search words are kept.</summary>
    public int QueryCacheMinutes { get; set; } = 1440;
    /// <summary>
    /// The pause between two fillings when there is more to do, and the wait when there is nothing. The service limits tokens a
    /// minute: a batch is about 50,000 tokens, so three seconds keeps well below a million a minute.
    /// </summary>
    public int PauseMilliseconds { get; set; } = 3000;
    public int IdleSeconds { get; set; } = 120;
    /// <summary>The wait after a failure, and after the month's limit was reached.</summary>
    public int BackoffSeconds { get; set; } = 300;
    public int LimitWaitMinutes { get; set; } = 60;

    /// <summary>The month's limit in tokens.</summary>
    public long MonthlyTokenLimit => PricePerMillionTokensUsd <= 0 ? 0 : (long)(MonthlyBudgetUsd / PricePerMillionTokensUsd * 1_000_000m);
}

/// <param name="Tokens">What the service says it counted, which is what it charges for.</param>
public sealed record EmbeddingBatch(IReadOnlyList<float[]> Vectors, int Tokens);

/// <summary>The service could not be used. <see cref="NotCharged"/> is true when it is known that nothing was billed.</summary>
public sealed class EmbedderException(string message, Exception? inner = null) : Exception(message, inner)
{
    public bool NotCharged { get; init; }
}

/// <summary>Turns texts into lists of numbers that are close when the texts mean alike. A port: the adapter is OpenAI's, tests use a stand-in.</summary>
public interface IJobEmbedder
{
    /// <summary>False when there is no key: the feature is then off.</summary>
    bool IsConfigured { get; }
    /// <exception cref="EmbedderException">The service refused, was unreachable, or answered something unreadable.</exception>
    Task<EmbeddingBatch> EmbedAsync(IReadOnlyList<string> texts, CancellationToken ct);
}

/// <summary>
/// OpenAI's embeddings endpoint over plain HTTP. Only the texts are sent: no account, no name, no profile. The key,
/// the texts and the service's error bodies are never logged. A text is data to be turned into numbers; the service
/// does not act on it.
/// </summary>
public sealed class OpenAiJobEmbedder(HttpClient http, IOptions<OpenAiOptions> openAi, IOptions<JobSemanticOptions> options) : IJobEmbedder
{
    public bool IsConfigured => !string.IsNullOrWhiteSpace(openAi.Value.ApiKey);

    public async Task<EmbeddingBatch> EmbedAsync(IReadOnlyList<string> texts, CancellationToken ct)
    {
        if (!IsConfigured) throw new EmbedderException("No key is set.") { NotCharged = true };
        if (texts.Count == 0) return new EmbeddingBatch([], 0);
        var settings = options.Value;
        var body = new JsonObject
        {
            ["model"] = settings.Model,
            ["input"] = new JsonArray(texts.Select(t => (JsonNode)JsonValue.Create(t)!).ToArray()),
            ["dimensions"] = settings.Dimensions,
            ["encoding_format"] = "float",
        };
        using var message = new HttpRequestMessage(HttpMethod.Post, new Uri(new Uri(openAi.Value.BaseUrl), "embeddings"));
        message.Headers.Authorization = new AuthenticationHeaderValue("Bearer", openAi.Value.ApiKey);
        message.Content = JsonContent.Create(body);
        try
        {
            using var response = await http.SendAsync(message, ct);
            if (!response.IsSuccessStatusCode) throw new EmbedderException($"The embedding service answered {(int)response.StatusCode}.") { NotCharged = true };
            var reply = await response.Content.ReadFromJsonAsync<JsonObject>(ct) ?? throw new EmbedderException("The embedding service returned no answer.");
            var data = reply["data"] as JsonArray ?? throw new EmbedderException("The embedding service's answer could not be read.");
            // Each answer names the text it is for; put them back in the order the texts were sent.
            var vectors = new float[texts.Count][];
            foreach (var item in data)
            {
                var index = item?["index"]?.GetValue<int>() ?? -1;
                if (index < 0 || index >= vectors.Length) throw new EmbedderException("The embedding service's answer could not be read.");
                vectors[index] = (item!["embedding"] as JsonArray ?? throw new EmbedderException("The embedding service's answer could not be read."))
                    .Select(n => n!.GetValue<float>()).ToArray();
            }
            if (vectors.Any(v => v is null)) throw new EmbedderException("The embedding service's answer was incomplete.");
            // An answer that does not say what it cost is counted at the estimate, never as free.
            var used = reply["usage"]?["total_tokens"]?.GetValue<int>() ?? reply["usage"]?["prompt_tokens"]?.GetValue<int>() ?? 0;
            return new EmbeddingBatch(vectors, used > 0 ? used : BusinessObjects.JobEmbeddingText.EstimateTokens(texts));
        }
        catch (EmbedderException) { throw; }
        catch (OperationCanceledException) { throw; }
        catch (Exception e)
        {
            // Failing before the request went out (no address, no connection, no secure link) costs nothing. Anything
            // else, such as a cut while the answer was read, or an answer of an unexpected shape, may have been billed: it stays counted.
            var notSent = e is HttpRequestException { HttpRequestError: HttpRequestError.NameResolutionError or HttpRequestError.ConnectionError or HttpRequestError.SecureConnectionError or HttpRequestError.ProxyTunnelError };
            throw new EmbedderException("The embedding service could not be reached or its answer could not be read.", e) { NotCharged = notSent };
        }
    }
}
