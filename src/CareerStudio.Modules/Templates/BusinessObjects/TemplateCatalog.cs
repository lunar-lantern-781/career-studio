namespace CareerStudio.Modules.Templates.BusinessObjects;

/// <summary>
/// Built-in template definitions, seeded into the Templates table. Both are single-column,
/// ATS-friendly layouts with no photo, icons, text boxes or header content (spec p.2).
/// </summary>
public static class TemplateCatalog
{
    public const string CompactAts = "compact-ats";
    public const string ClassicAts = "classic-ats";
    public const string DefaultKey = CompactAts;

    public sealed record Definition(string Key, int Version, string Name, ResumeDesign Defaults);

    public static readonly IReadOnlyList<Definition> BuiltIn =
    [
        new(CompactAts, 1, "Compact ATS", new ResumeDesign
        {
            TemplateId = CompactAts, TemplateVersion = 1, PaperSize = DesignRules.PaperLetter, FontFamily = "Arial",
            BodyPt = 9, HeadingPt = 10, MarginsIn = 0.6, LineSpacing = 1.0, ParagraphSpacingPt = 2,
            AccentColor = "#000000", PageTarget = 2,
        }),
        new(ClassicAts, 1, "Classic ATS", new ResumeDesign
        {
            TemplateId = ClassicAts, TemplateVersion = 1, PaperSize = DesignRules.PaperLetter, FontFamily = "Calibri",
            BodyPt = 11, HeadingPt = 13, MarginsIn = 0.75, LineSpacing = 1.15, ParagraphSpacingPt = 4,
            AccentColor = "#1F3A5F", PageTarget = 2,
        }),
    ];
}
