namespace CareerStudio.Modules.Resumes.BusinessObjects;

/// <summary>
/// Structured resume content (ContentJson). Wording only — layout lives in <see cref="Templates.BusinessObjects.ResumeDesign"/>.
/// Sections, entries and bullets carry stable client-generated IDs so later features
/// (reordering, change review, AI change objects) can address them precisely.
/// </summary>
public sealed class ResumeContent
{
    public const int CurrentSchemaVersion = 1;

    public int SchemaVersion { get; set; } = CurrentSchemaVersion;
    public ContactInfo Contact { get; set; } = new();
    public List<ResumeSection> Sections { get; set; } = [];
}

public sealed class ContactInfo
{
    public string FullName { get; set; } = "";
    public string Email { get; set; } = "";
    public string Phone { get; set; } = "";
    public string Location { get; set; } = "";
    public string Linkedin { get; set; } = "";
    public string Portfolio { get; set; } = "";
}

public sealed class ResumeSection
{
    public string Id { get; set; } = "";
    public string Type { get; set; } = "";
    public string Title { get; set; } = "";
    public bool Visible { get; set; } = true;
    public List<ResumeEntry> Entries { get; set; } = [];
}

public sealed class ResumeEntry
{
    public string Id { get; set; } = "";
    public Dictionary<string, string> Fields { get; set; } = [];
    public List<ResumeBullet> Bullets { get; set; } = [];

    public string Field(string key) => Fields.TryGetValue(key, out var v) ? v ?? "" : "";

    /// <summary>True when the entry has no user-entered text at all.</summary>
    public bool IsBlank() =>
        Fields.All(f => f.Key == SectionTypes.Fields.Current || string.IsNullOrWhiteSpace(f.Value))
        && Bullets.All(b => string.IsNullOrWhiteSpace(b.Text));
}

public sealed class ResumeBullet
{
    public string Id { get; set; } = "";
    public string Text { get; set; } = "";
}
