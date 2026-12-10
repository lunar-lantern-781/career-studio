using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using CareerStudio.Modules.Profiles.ExternalServices;
using Microsoft.Extensions.Options;

namespace CareerStudio.Modules.Ai.ExternalServices;

/// <summary>
/// OpenAI's Responses API over plain HTTP (POST /v1/responses), following the function-calling and
/// structured-outputs guides. Requests are stateless: <c>store</c> is false, so OpenAI does not keep the
/// conversation, and prior output (including encrypted reasoning items) is replayed by the caller.
/// The key, the request and the provider's error bodies are never logged.
/// </summary>
public sealed class OpenAiResponsesModel(HttpClient http, IOptions<OpenAiOptions> options, BusinessObjects.AiUsageLog? usage = null) : IAgentModel
{
    private const int MaxOutputTokens = 8_000;
    private readonly OpenAiOptions _options = options.Value;

    public bool IsConfigured => !string.IsNullOrWhiteSpace(_options.ApiKey);
    public string ModelName => _options.Model;
    public string ModelFor(string? task) => _options.ModelFor(task);

    public async Task<AgentTurn> CreateAsync(AgentRequest request, CancellationToken ct)
    {
        if (!IsConfigured) throw new AiProviderException("No AI provider is configured.") { NotCharged = true };

        var body = new JsonObject
        {
            ["model"] = _options.ModelFor(request.Task),
            ["instructions"] = request.Instructions,
            ["input"] = new JsonArray(request.Input.Select(i => i.DeepClone()).ToArray()),
            ["tools"] = new JsonArray(request.Tools.Select(t => (JsonNode)new JsonObject
            {
                ["type"] = "function",
                ["name"] = t.Name,
                ["description"] = t.Description,
                ["parameters"] = t.Parameters.DeepClone(),
                ["strict"] = true,
            }).ToArray()),
            ["text"] = new JsonObject
            {
                ["format"] = new JsonObject
                {
                    ["type"] = "json_schema",
                    ["name"] = request.OutputName,
                    ["schema"] = request.OutputSchema.DeepClone(),
                    ["strict"] = true,
                },
            },
            ["store"] = false,
            ["include"] = new JsonArray("reasoning.encrypted_content"),
            // Reviewing every point of a long resume, or writing a whole lesson, is a long answer; other work stays within the smaller limit.
            ["max_output_tokens"] = request.Task is AiTasks.Tailoring or AiTasks.LessonWriting ? MaxOutputTokens * 3 : MaxOutputTokens,
        };
        if (_options.TierFor(request.Task) is { } tier) body["service_tier"] = tier;

        using var message = new HttpRequestMessage(HttpMethod.Post, new Uri(new Uri(_options.BaseUrl), "responses"));
        message.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _options.ApiKey);
        message.Content = JsonContent.Create(body);

        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(Math.Clamp(_options.TimeoutSeconds, 5, 300)));

        try
        {
            var started = System.Diagnostics.Stopwatch.StartNew();
            using var response = await http.SendAsync(message, timeout.Token);
            if (!response.IsSuccessStatusCode)
                throw new AiProviderException($"The AI provider answered {(int)response.StatusCode}.") { NotCharged = true };

            var reply = await response.Content.ReadFromJsonAsync<JsonObject>(timeout.Token)
                ?? throw new AiProviderException("The AI provider returned no answer.");
            usage?.Record(request.Task ?? "other", _options.ModelFor(request.Task), started.Elapsed, reply);
            return Read(reply);
        }
        catch (AiProviderException) { throw; }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            throw new AiProviderException("The AI provider took too long to answer.");
        }
        catch (Exception e) when (e is HttpRequestException or JsonException or InvalidOperationException or FormatException)
        {
            throw new AiProviderException("The AI provider could not be reached or its answer could not be read.", e) { NotCharged = e is HttpRequestException };
        }
    }

    private static AgentTurn Read(JsonObject reply)
    {
        var status = Text(reply["status"]);
        if (status is "failed" or "cancelled")
            throw new AiProviderException("The AI provider could not complete the request.");
        if (status == "incomplete")
            throw new AiProviderException("The AI provider's answer was cut short.");

        var items = new List<JsonNode>();
        var calls = new List<AgentToolCall>();
        var text = new StringBuilder();
        string? refusal = null;

        foreach (var item in reply["output"] as JsonArray ?? [])
        {
            if (item is not JsonObject obj) continue;
            items.Add(obj.DeepClone());
            switch (Text(obj["type"]))
            {
                case "function_call":
                    var callId = Text(obj["call_id"]);
                    var name = Text(obj["name"]);
                    if (callId is null || name is null) throw new AiProviderException("The AI provider returned a malformed tool call.");
                    calls.Add(new AgentToolCall(callId, name, Text(obj["arguments"]) ?? "{}"));
                    break;
                case "message":
                    foreach (var part in obj["content"] as JsonArray ?? [])
                    {
                        if (Text(part?["type"]) == "output_text") text.Append(Text(part!["text"]));
                        else if (Text(part?["type"]) == "refusal") refusal = Text(part!["refusal"]) ?? "declined";
                    }
                    break;
            }
        }

        return new AgentTurn(items, calls, text.Length > 0 ? text.ToString() : null, refusal);
    }

    private static string? Text(JsonNode? node) => node is JsonValue v && v.TryGetValue<string>(out var s) ? s : null;
}
