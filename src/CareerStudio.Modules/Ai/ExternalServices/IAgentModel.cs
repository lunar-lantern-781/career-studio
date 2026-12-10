using System.Text.Json.Nodes;

namespace CareerStudio.Modules.Ai.ExternalServices;

/// <summary>
/// One request/response exchange with a model that can ask for tools. The agent loop
/// (<see cref="BusinessObjects.AgentRunner"/>) is ours; this is only the provider call, so another
/// provider can be swapped in without touching the loop or any tool.
/// </summary>
public interface IAgentModel
{
    /// <summary>False when no provider key is configured.</summary>
    bool IsConfigured { get; }

    /// <summary>The model name requests are sent to (recorded with results for provenance).</summary>
    string ModelName { get; }

    /// <summary>The model a kind of work is sent to, when different kinds use different models.</summary>
    string ModelFor(string? task) => ModelName;

    Task<AgentTurn> CreateAsync(AgentRequest request, CancellationToken ct);
}

/// <param name="Input">Conversation items in the provider's wire format (messages, prior output, tool results).</param>
/// <param name="OutputSchema">JSON Schema the final answer must follow.</param>
public sealed record AgentRequest(
    string Instructions,
    IReadOnlyList<JsonNode> Input,
    IReadOnlyList<AgentToolDefinition> Tools,
    string OutputName,
    JsonNode OutputSchema)
{
    /// <summary>The kind of work (see <c>AiTasks</c>), which may decide the model.</summary>
    public string? Task { get; init; }
}

/// <summary>The kinds of AI work, each of which can be given its own model in configuration.</summary>
public static class AiTasks
{
    public const string Extraction = "extraction";
    public const string Analysis = "analysis";
    public const string Research = "research";
    public const string Tailoring = "tailoring";
    public const string Reply = "reply";
    public const string LessonWriting = "lesson_writing";
    public const string InterviewPrep = "interview_prep";
}

public sealed record AgentToolDefinition(string Name, string Description, JsonNode Parameters);

/// <param name="OutputItems">Everything the model returned, to be replayed unchanged on the next turn.</param>
public sealed record AgentTurn(IReadOnlyList<JsonNode> OutputItems, IReadOnlyList<AgentToolCall> ToolCalls, string? Text, string? Refusal);

public sealed record AgentToolCall(string CallId, string Name, string ArgumentsJson);

/// <summary>The provider failed or answered unusably. The message is ours and safe to log and show.</summary>
public sealed class AiProviderException(string message, Exception? inner = null) : Exception(message, inner)
{
    /// <summary>
    /// True only when the provider did no work it charges for: it was not configured, could not be reached, or
    /// turned the request away. A refusal, an answer cut short, an unusable answer and a request that ran out of
    /// time have all been paid for, so they count against the allowance like any other run. Otherwise input built
    /// to make the AI fail would be a way to use it without limit.
    /// </summary>
    public bool NotCharged { get; init; }
}
