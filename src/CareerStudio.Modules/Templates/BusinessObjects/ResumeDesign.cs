using System.Text.RegularExpressions;
using CareerStudio.Modules.Resumes.BusinessObjects;
using CareerStudio.Modules.Shared;

namespace CareerStudio.Modules.Templates.BusinessObjects;

/// <summary>
/// Presentation settings (DesignJson) — the template contract from spec p.6.
/// Changing design never changes career content.
/// </summary>
public sealed class ResumeDesign
{
    public string TemplateId { get; set; } = "";
    public int TemplateVersion { get; set; } = 1;
    public string PaperSize { get; set; } = DesignRules.PaperLetter;
    public string FontFamily { get; set; } = "Arial";
    public double BodyPt { get; set; } = 9;
    public double HeadingPt { get; set; } = 10;
    public double MarginsIn { get; set; } = 0.6;
    public double LineSpacing { get; set; } = 1.0;
    public double ParagraphSpacingPt { get; set; } = 2;
    public List<string> SectionOrder { get; set; } = [];
    public string AccentColor { get; set; } = "#000000";
    /// <summary>1, 2 or null (flexible).</summary>
    public int? PageTarget { get; set; } = 2;

    public ResumeDesign Clone() => new()
    {
        TemplateId = TemplateId,
        TemplateVersion = TemplateVersion,
        PaperSize = PaperSize,
        FontFamily = FontFamily,
        BodyPt = BodyPt,
        HeadingPt = HeadingPt,
        MarginsIn = MarginsIn,
        LineSpacing = LineSpacing,
        ParagraphSpacingPt = ParagraphSpacingPt,
        SectionOrder = [.. SectionOrder],
        AccentColor = AccentColor,
        PageTarget = PageTarget,
    };
}

public static partial class DesignRules
{
    public const string PaperLetter = "letter";
    public const string PaperA4 = "a4";

    /// <summary>Allowlist of fonts the renderer can lay out (spec p.6).</summary>
    public static readonly IReadOnlyList<string> Fonts = ["Arial", "Calibri"];
    public static readonly IReadOnlyList<string> PaperSizes = [PaperLetter, PaperA4];

    public const double BodyPtMin = 9, BodyPtMax = 12;
    public const double HeadingPtMin = 10, HeadingPtMax = 14;
    public const double MarginsInMin = 0.5, MarginsInMax = 1.0;
    public const double LineSpacingMin = 1.0, LineSpacingMax = 1.3;
    public const double ParagraphSpacingPtMin = 0, ParagraphSpacingPtMax = 12;

    [GeneratedRegex("^#[0-9A-Fa-f]{6}$")]
    private static partial Regex ColorPattern();

    [GeneratedRegex("^[a-z0-9-]{1,50}$")]
    private static partial Regex TemplateKeyPattern();

    /// <summary>
    /// Canonicalises a design: snaps numeric values to their step (half-points, 0.05 in/line) and
    /// reconciles <see cref="ResumeDesign.SectionOrder"/> with the sections actually present.
    /// Out-of-range values are left for <see cref="Validate"/> to reject — never silently clamped.
    /// </summary>
    public static ResumeDesign Normalize(ResumeDesign? input, ResumeContent content)
    {
        var d = (input ?? new ResumeDesign()).Clone();
        d.TemplateId = (d.TemplateId ?? "").Trim();
        d.PaperSize = (d.PaperSize ?? "").Trim().ToLowerInvariant();
        d.FontFamily = (d.FontFamily ?? "").Trim();
        d.AccentColor = (d.AccentColor ?? "").Trim().ToUpperInvariant();
        d.BodyPt = Snap(d.BodyPt, 0.5);
        d.HeadingPt = Snap(d.HeadingPt, 0.5);
        d.MarginsIn = Snap(d.MarginsIn, 0.05);
        d.LineSpacing = Snap(d.LineSpacing, 0.05);
        d.ParagraphSpacingPt = Snap(d.ParagraphSpacingPt, 0.5);
        d.SectionOrder = ReconcileOrder(d.SectionOrder, content);
        return d;
    }

    public static ValidationErrors Validate(ResumeDesign d)
    {
        var errors = new ValidationErrors();

        if (!TemplateKeyPattern().IsMatch(d.TemplateId)) errors.Add("design.templateId", "Choose a template, a paper size (Letter or A4) and an accent colour from the pickers, then save again.");
        if (d.TemplateVersion < 1) errors.Add("design.templateVersion", "Template version must be 1 or greater.");
        if (!PaperSizes.Contains(d.PaperSize)) errors.Add("design.paperSize", "Choose a template, a paper size (Letter or A4) and an accent colour from the pickers, then save again.");
        if (!Fonts.Contains(d.FontFamily)) errors.Add("design.fontFamily", $"Font must be one of: {string.Join(", ", Fonts)}.");
        Range(errors, "design.bodyPt", d.BodyPt, BodyPtMin, BodyPtMax, "pt");
        Range(errors, "design.headingPt", d.HeadingPt, HeadingPtMin, HeadingPtMax, "pt");
        Range(errors, "design.marginsIn", d.MarginsIn, MarginsInMin, MarginsInMax, "in");
        Range(errors, "design.lineSpacing", d.LineSpacing, LineSpacingMin, LineSpacingMax, "");
        Range(errors, "design.paragraphSpacingPt", d.ParagraphSpacingPt, ParagraphSpacingPtMin, ParagraphSpacingPtMax, "pt");
        if (!ColorPattern().IsMatch(d.AccentColor)) errors.Add("design.accentColor", "Choose a template, a paper size (Letter or A4) and an accent colour from the pickers, then save again.");
        if (d.PageTarget is not (null or 1 or 2)) errors.Add("design.pageTarget", "Page target must be 1, 2 or flexible.");

        return errors;
    }

    /// <summary>Sections in presentation order: design order first, anything unlisted after it.</summary>
    public static IReadOnlyList<ResumeSection> OrderedSections(ResumeContent content, ResumeDesign design)
    {
        var byId = content.Sections.ToDictionary(s => s.Id, StringComparer.Ordinal);
        return ReconcileOrder(design.SectionOrder, content).Select(id => byId[id]).ToList();
    }

    private static List<string> ReconcileOrder(List<string>? order, ResumeContent content)
    {
        var present = content.Sections.Select(s => s.Id).ToHashSet(StringComparer.Ordinal);
        var result = new List<string>(present.Count);
        var used = new HashSet<string>(StringComparer.Ordinal);
        foreach (var id in order ?? [])
            if (id is not null && present.Contains(id) && used.Add(id)) result.Add(id);
        foreach (var s in content.Sections)
            if (used.Add(s.Id)) result.Add(s.Id);
        return result;
    }

    private static double Snap(double value, double step) =>
        double.IsFinite(value) ? Math.Round(Math.Round(value / step) * step, 2) : value;

    private static void Range(ValidationErrors errors, string path, double value, double min, double max, string unit)
    {
        if (!double.IsFinite(value) || value < min || value > max)
            errors.Add(path, $"Must be between {min:0.##} and {max:0.##}{(unit.Length > 0 ? " " + unit : "")}.");
    }
}
