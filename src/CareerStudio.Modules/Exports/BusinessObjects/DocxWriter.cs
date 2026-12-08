using CareerStudio.Modules.Templates.BusinessObjects;
using DocumentFormat.OpenXml;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Wordprocessing;

namespace CareerStudio.Modules.Exports.BusinessObjects;

/// <summary>
/// Writes a resume as a Word document made only of ordinary paragraphs: real heading styles, a real bulleted
/// list, and dates set with a right tab stop. No tables, text boxes, columns, headers or images, because
/// those are what applicant tracking systems most often misread.
/// </summary>
public static class DocxWriter
{
    public const string ContentType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

    private const string NameStyle = "Title";
    private const string SectionStyle = "Heading1";
    private const string EntryStyle = "Heading2";
    private const string BulletStyle = "ListBullet";
    private const int BulletNumberingId = 1;

    public static byte[] Write(IReadOnlyList<Block> blocks, ResumeDesign design, string title, int? pages = null) =>
        Write(PageFit.Fit(blocks, design, pages), design, title);

    public static byte[] Write(Fitted fit, ResumeDesign design, string title)
    {
        using var stream = new MemoryStream();
        using (var doc = WordprocessingDocument.Create(stream, WordprocessingDocumentType.Document))
        {
            doc.PackageProperties.Title = title;
            var main = doc.AddMainDocumentPart();
            main.AddNewPart<StyleDefinitionsPart>().Styles = Styles(design, fit.Spec);
            main.AddNewPart<NumberingDefinitionsPart>().Numbering = Numbering();
            // Marks the file as a current-format document, so Word does not open it in "Compatibility Mode".
            main.AddNewPart<DocumentSettingsPart>().Settings = new Settings(new Compatibility(new CompatibilitySetting
            {
                Name = CompatSettingNameValues.CompatibilityMode, Uri = "http://schemas.microsoft.com/office/word", Val = "15",
            }));

            var (width, height) = design.PaperSize == DesignRules.PaperA4 ? (11906u, 16838u) : (12240u, 15840u);
            var margin = (int)Math.Round(fit.Spec.MarginPt * 20);
            var textWidth = (int)width - 2 * margin;

            var body = new Body();
            BlockKind? previous = null;
            foreach (var block in fit.Blocks)
            {
                body.Append(Paragraph(block, fit.Spec.Before(block.Block.Kind, previous), textWidth));
                previous = block.Block.Kind;
            }
            body.Append(new SectionProperties(
                new PageSize { Width = width, Height = height },
                new PageMargin { Top = margin, Bottom = margin, Left = (uint)margin, Right = (uint)margin, Header = 0, Footer = 0, Gutter = 0 }));
            main.Document = new Document(body);
        }
        return stream.ToArray();
    }

    /// <summary>
    /// One paragraph, with the exact space above it and the exact line height the page fit worked out, so Word
    /// breaks the pages where the fit expects. Every paragraph of a kind is set the same way, which is what
    /// keeps headings, dates and bullet points lined up down the page.
    /// </summary>
    private static Paragraph Paragraph(FitBlock fitted, double before, int textWidth)
    {
        var block = fitted.Block;
        var properties = new ParagraphProperties();
        var p = new Paragraph(properties);
        var style = block.Kind switch
        {
            BlockKind.Name => NameStyle,
            BlockKind.SectionHeading => SectionStyle,
            BlockKind.EntryHeading => EntryStyle,
            BlockKind.Bullet => BulletStyle,
            _ => null,
        };
        // The order of these elements is fixed by the file format.
        if (style is not null) properties.Append(new ParagraphStyleId { Val = style });
        if (block.Kind == BlockKind.Detail) properties.Append(new KeepNext(), new KeepLines());
        if (block.Kind == BlockKind.EntryHeading && block.Right is not null)
            properties.Append(new Tabs(new TabStop { Val = TabStopValues.Right, Position = textWidth }));
        properties.Append(new SpacingBetweenLines
        {
            Before = Twips(before), After = "0", Line = Twips(fitted.LineHeight), LineRule = LineSpacingRuleValues.Exact,
        });
        // Running text is set flush with both margins, so the right-hand edge is straight. The last line of a
        // paragraph, and anything that fits on one line, stays as it is.
        if (PageFit.Justified(block.Kind)) properties.Append(new Justification { Val = JustificationValues.Both });

        if (block.Lead is not null) p.Append(Run(block.Lead + " ", bold: true));
        if (block.Text.Length > 0) p.Append(Run(block.Text, bold: false));
        if (block.Right is not null)
        {
            // Not bold, so the dates read as secondary to the title. When they do not fit beside it they start a new line.
            var tab = new Run(new RunProperties(new Bold { Val = false }));
            if (fitted.RightOnOwnRow && block.Text.Length > 0) tab.Append(new Break());
            tab.Append(new TabChar());
            p.Append(tab);
            p.Append(Run(block.Right, bold: false, plain: true));
        }
        return p;
    }

    private static string Twips(double points) => ((int)Math.Round(points * 20, MidpointRounding.AwayFromZero)).ToString();

    private static Run Run(string text, bool bold, bool plain = false)
    {
        var properties = new RunProperties();
        if (bold) properties.Append(new Bold());
        if (plain) properties.Append(new Bold { Val = false });
        return new Run(properties, new Text(text) { Space = SpaceProcessingModeValues.Preserve });
    }

    private static Styles Styles(ResumeDesign d, FitSpec spec)
    {
        static string HalfPoints(double pt) => ((int)Math.Round(pt * 2)).ToString();
        var color = d.AccentColor.TrimStart('#');

        var styles = new Styles(new DocDefaults(
            new RunPropertiesDefault(new RunPropertiesBaseStyle(
                new RunFonts { Ascii = d.FontFamily, HighAnsi = d.FontFamily, ComplexScript = d.FontFamily, EastAsia = d.FontFamily },
                new FontSize { Val = HalfPoints(spec.BodyPt) },
                new FontSizeComplexScript { Val = HalfPoints(spec.BodyPt) },
                new Languages { Val = "en-US" })),
            // Lines are never moved between pages to avoid a single line at the top or foot of one: the page fit
            // has already decided where each page ends.
            new ParagraphPropertiesDefault(new ParagraphPropertiesBaseStyle(
                new WidowControl { Val = false },
                new SpacingBetweenLines { Before = "0", After = "0", Line = Twips(spec.LineHeight(BlockKind.Paragraph)), LineRule = LineSpacingRuleValues.Exact }))));

        styles.Append(new Style(new StyleName { Val = "Normal" }, new PrimaryStyle()) { Type = StyleValues.Paragraph, StyleId = "Normal", Default = true });

        styles.Append(new Style(
            new StyleName { Val = "Title" }, new BasedOn { Val = "Normal" }, new NextParagraphStyle { Val = "Normal" }, new PrimaryStyle(),
            new StyleRunProperties(new Bold(), new FontSize { Val = HalfPoints(spec.NamePt) }, new FontSizeComplexScript { Val = HalfPoints(spec.NamePt) }))
            { Type = StyleValues.Paragraph, StyleId = NameStyle });

        styles.Append(new Style(
            new StyleName { Val = "heading 1" }, new BasedOn { Val = "Normal" }, new NextParagraphStyle { Val = "Normal" }, new PrimaryStyle(),
            new StyleParagraphProperties(
                new KeepNext(),
                new KeepLines(),
                new ParagraphBorders(new BottomBorder { Val = BorderValues.Single, Size = 6, Space = 1, Color = color }),
                new OutlineLevel { Val = 0 }),
            new StyleRunProperties(new Bold(), new Caps(), new Color { Val = color }, new FontSize { Val = HalfPoints(spec.HeadingPt) }, new FontSizeComplexScript { Val = HalfPoints(spec.HeadingPt) }))
            { Type = StyleValues.Paragraph, StyleId = SectionStyle });

        styles.Append(new Style(
            new StyleName { Val = "heading 2" }, new BasedOn { Val = "Normal" }, new NextParagraphStyle { Val = "Normal" }, new PrimaryStyle(),
            new StyleParagraphProperties(new KeepNext(), new KeepLines(), new OutlineLevel { Val = 1 }),
            new StyleRunProperties(new Bold()))
            { Type = StyleValues.Paragraph, StyleId = EntryStyle });

        styles.Append(new Style(
            new StyleName { Val = "List Bullet" }, new BasedOn { Val = "Normal" }, new PrimaryStyle(),
            new StyleParagraphProperties(
                new NumberingProperties(new NumberingLevelReference { Val = 0 }, new NumberingId { Val = BulletNumberingId })))
            { Type = StyleValues.Paragraph, StyleId = BulletStyle });

        return styles;
    }

    private static Numbering Numbering() => new(
        new AbstractNum(
            new MultiLevelType { Val = MultiLevelValues.SingleLevel },
            new Level(
                new StartNumberingValue { Val = 1 },
                new NumberingFormat { Val = NumberFormatValues.Bullet },
                new LevelText { Val = "•" },
                new LevelJustification { Val = LevelJustificationValues.Left },
                new PreviousParagraphProperties(new Tabs(new TabStop { Val = TabStopValues.Left, Position = 360 }), new Indentation { Left = "360", Hanging = "216" }))
            { LevelIndex = 0 })
        { AbstractNumberId = 0 },
        new NumberingInstance(new AbstractNumId { Val = 0 }) { NumberID = BulletNumberingId });
}
