using CareerStudio.Modules.Resumes.BusinessObjects;

namespace CareerStudio.UnitTests.Resumes;

/// <summary>Fictional content builders for tests. No real personal data.</summary>
internal static class TestContent
{
    private static int _next;
    public static string Id(string prefix = "id") => $"{prefix}_{Interlocked.Increment(ref _next)}";

    public static ResumeSection Section(string type, params ResumeEntry[] entries) => new()
    {
        Id = Id("sec"),
        Type = type,
        Title = SectionTypes.All.TryGetValue(type, out var def) ? def.DefaultTitle : type,
        Entries = [.. entries],
    };

    public static ResumeEntry Entry(params (string Key, string Value)[] fields) => new()
    {
        Id = Id("ent"),
        Fields = fields.ToDictionary(f => f.Key, f => f.Value),
    };

    public static ResumeEntry WithBullets(this ResumeEntry entry, params string[] bullets)
    {
        entry.Bullets = bullets.Select(t => new ResumeBullet { Id = Id("b"), Text = t }).ToList();
        return entry;
    }

    public static ResumeEntry Role(string title, string employer, string start, string? end, bool current = false)
    {
        var fields = new List<(string, string)> { ("title", title), ("employer", employer), ("start", start) };
        if (end is not null) fields.Add(("end", end));
        if (current) fields.Add(("current", "true"));
        return Entry([.. fields]);
    }

    public static ResumeContent Doc(params ResumeSection[] sections) => new()
    {
        Contact = new ContactInfo { FullName = "Avery Example", Email = "avery@example.com" },
        Sections = [.. sections],
    };
}
