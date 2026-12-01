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

    public static byte[] Write(IReadOnlyList<Block> blocks, ResumeDesign design, string title)
    {
        using var stream = new MemoryStream();
        using (var doc = WordprocessingDocument.Create(stream, WordprocessingDocumentType.Document))
        {
            doc.PackageProperties.Title = title;
            var main = doc.AddMainDocumentPart();
            main.AddNewPart<StyleDefinitionsPart>().Styles = Styles(design);
            main.AddNewPart<NumberingDefinitionsPart>().Numbering = Numbering();
            // Marks the file as a current-format document, so Word does not open it in "Compatibility Mode".
            main.AddNewPart<DocumentSettingsPart>().Settings = new Settings(new Compatibility(new CompatibilitySetting
            {
                Name = CompatSettingNameValues.CompatibilityMode, Uri = "http://schemas.microsoft.com/office/word", Val = "15",
            }));

            var (width, height) = design.PaperSize == DesignRules.PaperA4 ? (11906u, 16838u) : (12240u, 15840u);
            var margin = (int)Math.Round(design.MarginsIn * 1440);
            var textWidth = (int)width - 2 * margin;

            var body = new Body();
            foreach (var block in blocks) body.Append(Paragraph(block, textWidth));
            body.Append(new SectionProperties(
                new PageSize { Width = width, Height = height },
                new PageMargin { Top = margin, Bottom = margin, Left = (uint)margin, Right = (uint)margin, Header = 0, Footer = 0, Gutter = 0 }));
            main.Document = new Document(body);
        }
        return stream.ToArray();
    }

    private static Paragraph Paragraph(Block block, int textWidth)
    {
        var properties = new ParagraphProperties();
        var p = new Paragraph(properties);
        switch (block.Kind)
        {
            case BlockKind.Name:
                properties.Append(new ParagraphStyleId { Val = NameStyle });
                break;
            case BlockKind.SectionHeading:
                properties.Append(new ParagraphStyleId { Val = SectionStyle });
                break;
            case BlockKind.EntryHeading:
                properties.Append(new ParagraphStyleId { Val = EntryStyle });
                if (block.Right is not null)
                    properties.Append(new Tabs(new TabStop { Val = TabStopValues.Right, Position = textWidth }));
                break;
            case BlockKind.Bullet:
                properties.Append(new ParagraphStyleId { Val = BulletStyle });
                break;
            case BlockKind.Detail:
                properties.Append(new KeepNext());
                break;
        }

        if (block.Lead is not null) p.Append(Run(block.Lead + " ", bold: true));
        if (block.Text.Length > 0) p.Append(Run(block.Text, bold: false, italic: block.Kind == BlockKind.Detail));
        if (block.Right is not null)
        {
            // Not bold, so the dates read as secondary to the title.
            p.Append(new Run(new RunProperties(new Bold { Val = false }), new TabChar()));
            p.Append(Run(block.Right, bold: false, plain: true));
        }
        return p;
    }

    private static Run Run(string text, bool bold, bool italic = false, bool plain = false)
    {
        var properties = new RunProperties();
        if (bold) properties.Append(new Bold());
        if (plain) properties.Append(new Bold { Val = false });
        if (italic) properties.Append(new Italic());
        return new Run(properties, new Text(text) { Space = SpaceProcessingModeValues.Preserve });
    }

    private static Styles Styles(ResumeDesign d)
    {
        static string HalfPoints(double pt) => ((int)Math.Round(pt * 2)).ToString();
        static string Twips(double pt) => ((int)Math.Round(pt * 20)).ToString();
        var color = d.AccentColor.TrimStart('#');
        var line = ((int)Math.Round(d.LineSpacing * 240)).ToString();

        var styles = new Styles(new DocDefaults(
            new RunPropertiesDefault(new RunPropertiesBaseStyle(
                new RunFonts { Ascii = d.FontFamily, HighAnsi = d.FontFamily, ComplexScript = d.FontFamily, EastAsia = d.FontFamily },
                new FontSize { Val = HalfPoints(d.BodyPt) },
                new FontSizeComplexScript { Val = HalfPoints(d.BodyPt) },
                new Languages { Val = "en-US" })),
            new ParagraphPropertiesDefault(new ParagraphPropertiesBaseStyle(
                new SpacingBetweenLines { Before = "0", After = Twips(d.ParagraphSpacingPt), Line = line, LineRule = LineSpacingRuleValues.Auto }))));

        styles.Append(new Style(new StyleName { Val = "Normal" }, new PrimaryStyle()) { Type = StyleValues.Paragraph, StyleId = "Normal", Default = true });

        styles.Append(new Style(
            new StyleName { Val = "Title" }, new BasedOn { Val = "Normal" }, new NextParagraphStyle { Val = "Normal" }, new PrimaryStyle(),
            new StyleParagraphProperties(new SpacingBetweenLines { After = Twips(2) }),
            new StyleRunProperties(new Bold(), new FontSize { Val = HalfPoints(d.HeadingPt + 6) }, new FontSizeComplexScript { Val = HalfPoints(d.HeadingPt + 6) }))
            { Type = StyleValues.Paragraph, StyleId = NameStyle });

        styles.Append(new Style(
            new StyleName { Val = "heading 1" }, new BasedOn { Val = "Normal" }, new NextParagraphStyle { Val = "Normal" }, new PrimaryStyle(),
            new StyleParagraphProperties(
                new KeepNext(),
                new ParagraphBorders(new BottomBorder { Val = BorderValues.Single, Size = 6, Space = 1, Color = color }),
                new SpacingBetweenLines { Before = Twips(d.BodyPt), After = Twips(3) },
                new OutlineLevel { Val = 0 }),
            new StyleRunProperties(new Bold(), new Caps(), new Color { Val = color }, new FontSize { Val = HalfPoints(d.HeadingPt) }, new FontSizeComplexScript { Val = HalfPoints(d.HeadingPt) }))
            { Type = StyleValues.Paragraph, StyleId = SectionStyle });

        styles.Append(new Style(
            new StyleName { Val = "heading 2" }, new BasedOn { Val = "Normal" }, new NextParagraphStyle { Val = "Normal" }, new PrimaryStyle(),
            new StyleParagraphProperties(new KeepNext(), new SpacingBetweenLines { Before = Twips(4), After = Twips(1) }, new OutlineLevel { Val = 1 }),
            new StyleRunProperties(new Bold()))
            { Type = StyleValues.Paragraph, StyleId = EntryStyle });

        styles.Append(new Style(
            new StyleName { Val = "List Bullet" }, new BasedOn { Val = "Normal" }, new PrimaryStyle(),
            new StyleParagraphProperties(
                new NumberingProperties(new NumberingLevelReference { Val = 0 }, new NumberingId { Val = BulletNumberingId }),
                new SpacingBetweenLines { After = Twips(Math.Min(d.ParagraphSpacingPt, 2)) },
                new ContextualSpacing()))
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
                new PreviousParagraphProperties(new Indentation { Left = "360", Hanging = "216" }))
            { LevelIndex = 0 })
        { AbstractNumberId = 0 },
        new NumberingInstance(new AbstractNumId { Val = 0 }) { NumberID = BulletNumberingId });
}
