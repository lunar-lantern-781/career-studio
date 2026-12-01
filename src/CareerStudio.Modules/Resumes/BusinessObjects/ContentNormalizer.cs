namespace CareerStudio.Modules.Resumes.BusinessObjects;

/// <summary>
/// Produces the canonical form of a content document before validation and storage:
/// nulls removed, text sanitised, defaults applied. Never truncates — over-long values are
/// rejected by <see cref="ContentValidator"/> so nothing is lost silently.
/// </summary>
public static class ContentNormalizer
{
    public static ResumeContent Normalize(ResumeContent? input)
    {
        input ??= new ResumeContent();
        var contact = input.Contact ?? new ContactInfo();

        return new ResumeContent
        {
            SchemaVersion = input.SchemaVersion,
            Contact = new ContactInfo
            {
                FullName = TextSanitizer.SingleLine(contact.FullName),
                Email = TextSanitizer.SingleLine(contact.Email),
                Phone = TextSanitizer.SingleLine(contact.Phone),
                Location = TextSanitizer.SingleLine(contact.Location),
                Linkedin = TextSanitizer.SingleLine(contact.Linkedin),
                Portfolio = TextSanitizer.SingleLine(contact.Portfolio),
            },
            Sections = (input.Sections ?? []).Where(s => s is not null).Select(NormalizeSection).ToList(),
        };
    }

    private static ResumeSection NormalizeSection(ResumeSection s)
    {
        var type = (s.Type ?? "").Trim();
        var title = TextSanitizer.SingleLine(s.Title);
        if (title.Length == 0 && SectionTypes.All.TryGetValue(type, out var def)) title = def.DefaultTitle;

        return new ResumeSection
        {
            Id = (s.Id ?? "").Trim(),
            Type = type,
            Title = title,
            Visible = s.Visible,
            Entries = (s.Entries ?? []).Where(e => e is not null).Select(NormalizeEntry).ToList(),
        };
    }

    private static ResumeEntry NormalizeEntry(ResumeEntry e)
    {
        var fields = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var (key, value) in e.Fields ?? [])
        {
            var clean = SectionTypes.MultilineFields.Contains(key)
                ? TextSanitizer.MultiLine(value)
                : TextSanitizer.SingleLine(value);
            if (key == SectionTypes.Fields.Current) clean = clean == "true" ? "true" : "";
            if (clean.Length > 0) fields[key] = clean; // empty values are not stored
        }

        // A current role has no end month (spec p.5).
        if (fields.ContainsKey(SectionTypes.Fields.Current)) fields.Remove(SectionTypes.Fields.End);

        return new ResumeEntry
        {
            Id = (e.Id ?? "").Trim(),
            Fields = fields,
            Bullets = (e.Bullets ?? []).Where(b => b is not null)
                .Select(b => new ResumeBullet { Id = (b.Id ?? "").Trim(), Text = TextSanitizer.SingleLine(b.Text) })
                .ToList(),
        };
    }
}
