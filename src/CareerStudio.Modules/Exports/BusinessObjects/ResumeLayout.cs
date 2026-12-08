using CareerStudio.Modules.Resumes.BusinessObjects;
using CareerStudio.Modules.Templates.BusinessObjects;

namespace CareerStudio.Modules.Exports.BusinessObjects;

public enum BlockKind
{
    /// <summary>The person's name at the top.</summary>
    Name,
    /// <summary>Contact details on one line under the name.</summary>
    Contact,
    SectionHeading,
    /// <summary>The heading of one entry (a job, a degree); may carry dates in <see cref="Block.Right"/>.</summary>
    EntryHeading,
    /// <summary>A smaller line under an entry heading (client, location).</summary>
    Detail,
    Paragraph,
    Bullet,
}

/// <param name="Right">Text set against the right margin on the same line (dates).</param>
/// <param name="Lead">A bold label at the start of the text, e.g. the name of a skills group.</param>
public sealed record Block(BlockKind Kind, string Text, string? Right = null, string? Lead = null);

/// <summary>
/// Turns resume content into a flat list of blocks in reading order. Both writers (Word and PDF) render this
/// list, so the two files always say the same thing in the same order: one column, top to bottom, which is
/// what applicant tracking systems read reliably. Hidden and empty sections are left out.
/// </summary>
public static class ResumeLayout
{
    private const string Separator = " | ";

    public static IReadOnlyList<Block> Build(ResumeContent content, ResumeDesign design)
    {
        var blocks = new List<Block>();
        var c = content.Contact;
        if (Has(c.FullName)) blocks.Add(new Block(BlockKind.Name, c.FullName.Trim()));
        var contact = Join(Separator, c.Email, c.Phone, c.Location, c.Linkedin, c.Portfolio);
        if (contact.Length > 0) blocks.Add(new Block(BlockKind.Contact, contact));

        foreach (var section in DesignRules.OrderedSections(content, design))
        {
            if (!section.Visible) continue;
            var body = new List<Block>();
            foreach (var entry in section.Entries.Where(e => !e.IsBlank())) AddEntry(body, section.Type, entry);
            if (body.Count == 0) continue;
            blocks.Add(new Block(BlockKind.SectionHeading, Has(section.Title) ? section.Title.Trim() : SectionTypes.All[section.Type].DefaultTitle));
            blocks.AddRange(body);
        }
        return blocks;
    }

    private static void AddEntry(List<Block> blocks, string type, ResumeEntry e)
    {
        string F(string key) => e.Field(key).Trim();
        var bullets = e.Bullets.Select(b => b.Text.Trim()).Where(t => t.Length > 0).ToList();

        switch (type)
        {
            case SectionTypes.Experience:
                Heading(blocks, Join(", ", F(SectionTypes.Fields.Title), F(SectionTypes.Fields.Employer)), DateRange(e));
                Detail(blocks, Join(Separator, Has(F(SectionTypes.Fields.Client)) ? $"Client: {F(SectionTypes.Fields.Client)}" : "", F(SectionTypes.Fields.Location)));
                break;
            case SectionTypes.Education:
                Heading(blocks, Join(", ", Join(" in ", F(SectionTypes.Fields.Degree), F(SectionTypes.Fields.FieldOfStudy)), F(SectionTypes.Fields.Institution)),
                    YearMonth.Display(F(SectionTypes.Fields.Graduation)));
                Detail(blocks, F(SectionTypes.Fields.Honors));
                break;
            case SectionTypes.Certifications:
                Heading(blocks, Join(", ", F(SectionTypes.Fields.Name), F(SectionTypes.Fields.Issuer)), YearMonth.Display(F(SectionTypes.Fields.Earned)));
                Detail(blocks, Join(Separator, F(SectionTypes.Fields.Status),
                    Has(YearMonth.Display(F(SectionTypes.Fields.Expires))) ? $"Expires {YearMonth.Display(F(SectionTypes.Fields.Expires))}" : "",
                    F(SectionTypes.Fields.CredentialUrl)));
                break;
            case SectionTypes.Projects:
                Heading(blocks, F(SectionTypes.Fields.Name), DateRange(e));
                Paragraphs(blocks, F(SectionTypes.Fields.Description));
                if (Has(F(SectionTypes.Fields.Technologies))) blocks.Add(new Block(BlockKind.Paragraph, F(SectionTypes.Fields.Technologies), Lead: "Technologies:"));
                break;
            case SectionTypes.Skills:
                // One line per group, comma separated: the form keyword scanners handle best.
                if (bullets.Count > 0)
                    blocks.Add(new Block(BlockKind.Paragraph, string.Join(", ", bullets), Lead: Has(F(SectionTypes.Fields.Name)) ? F(SectionTypes.Fields.Name) + ":" : null));
                return;
            default: // summary, custom
                Paragraphs(blocks, F(SectionTypes.Fields.Text));
                break;
        }
        foreach (var bullet in bullets) blocks.Add(new Block(BlockKind.Bullet, bullet));
    }

    private static void Heading(List<Block> blocks, string text, string right)
    {
        if (text.Length > 0 || right.Length > 0) blocks.Add(new Block(BlockKind.EntryHeading, text, right.Length > 0 ? right : null));
    }

    private static void Detail(List<Block> blocks, string text)
    {
        if (text.Length > 0) blocks.Add(new Block(BlockKind.Detail, text));
    }

    private static void Paragraphs(List<Block> blocks, string text)
    {
        foreach (var line in text.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            blocks.Add(new Block(BlockKind.Paragraph, line));
    }

    /// <summary>"Mar 2022 – Present", "Jun 2016 – Feb 2022", or "" when nothing is known.</summary>
    public static string DateRange(ResumeEntry e)
    {
        var start = YearMonth.Display(e.Field(SectionTypes.Fields.Start));
        var end = e.Field(SectionTypes.Fields.Current) == "true" ? "Present" : YearMonth.Display(e.Field(SectionTypes.Fields.End));
        return Join(" – ", start, end);
    }

    private static bool Has(string? value) => !string.IsNullOrWhiteSpace(value);

    private static string Join(string separator, params string?[] parts) =>
        string.Join(separator, parts.Where(Has).Select(p => p!.Trim()));
}
