using System.Text.Json;
using System.Text.Json.Nodes;
using CareerStudio.Modules.Templates.BusinessObjects;

namespace CareerStudio.Modules.Resumes.BusinessObjects;

/// <summary>
/// (De)serialisation of stored ContentJson / DesignJson. Older content schema versions are
/// upgraded on read; stored revisions are never rewritten (spec p.9).
/// </summary>
public static class ContentJson
{
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web)
    {
        WriteIndented = false,
    };

    public static string Serialize(ResumeContent content) => JsonSerializer.Serialize(content, Options);
    public static string Serialize(ResumeDesign design) => JsonSerializer.Serialize(design, Options);

    public static ResumeContent DeserializeContent(string json)
    {
        var node = JsonNode.Parse(json) as JsonObject ?? throw new JsonException("Content must be a JSON object.");
        var version = node["schemaVersion"]?.GetValue<int>() ?? 1;
        node = Upgrade(node, version);
        return node.Deserialize<ResumeContent>(Options) ?? new ResumeContent();
    }

    public static ResumeDesign DeserializeDesign(string json) =>
        JsonSerializer.Deserialize<ResumeDesign>(json, Options) ?? new ResumeDesign();

    /// <summary>
    /// Upgrade chain for stored content. Add a step per schema bump, e.g.
    /// <c>if (version == 1) { …transform…; version = 2; }</c>
    /// </summary>
    private static JsonObject Upgrade(JsonObject node, int version)
    {
        if (version > ResumeContent.CurrentSchemaVersion)
            throw new JsonException($"Content schema version {version} is newer than this application supports.");

        node["schemaVersion"] = ResumeContent.CurrentSchemaVersion;
        return node;
    }
}
