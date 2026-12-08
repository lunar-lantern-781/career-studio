using CareerStudio.Modules.Exports.BusinessObjects;
using CareerStudio.Modules.Exports.Managers;
using CareerStudio.Modules.Resumes.BusinessObjects;
using CareerStudio.Modules.Templates.BusinessObjects;
using CareerStudio.UnitTests.Jobs;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Validation;
using DocumentFormat.OpenXml.Wordprocessing;
using UglyToad.PdfPig;
using UglyToad.PdfPig.DocumentLayoutAnalysis.TextExtractor;

namespace CareerStudio.UnitTests.Exports;

public static class ExportSample
{
    public static ResumeDesign Design(string font = "Arial", string paper = "letter") =>
        new() { TemplateId = "compact-ats", FontFamily = font, PaperSize = paper, BodyPt = 10, HeadingPt = 11, MarginsIn = 0.75, AccentColor = "#1F4E79" };

    public static IReadOnlyList<Block> Blocks(ResumeContent? content = null) => ResumeLayout.Build(content ?? TailoringSample.Resume(), Design());

    public static string PdfText(byte[] pdf)
    {
        using var doc = PdfDocument.Open(pdf);
        return string.Join("\n", doc.GetPages().Select(p => ContentOrderTextExtractor.GetText(p)));
    }

    public static List<string> DocxParagraphs(byte[] docx)
    {
        using var doc = WordprocessingDocument.Open(new MemoryStream(docx), false);
        return doc.MainDocumentPart!.Document!.Body!.Elements<Paragraph>().Select(p => p.InnerText).ToList();
    }
}

public class ResumeLayoutTests
{
    [Fact]
    public void Blocks_follow_reading_order_with_dates_on_the_heading()
    {
        var blocks = ExportSample.Blocks();

        Assert.Equal(new Block(BlockKind.Name, "Avery Example"), blocks[0]);
        Assert.Equal(new Block(BlockKind.Contact, "avery@example.com | +1 555 0100"), blocks[1]);
        Assert.Equal(["SUMMARY", "SKILLS", "EXPERIENCE", "EDUCATION"],
            blocks.Where(b => b.Kind == BlockKind.SectionHeading).Select(b => b.Text.ToUpperInvariant()));
        Assert.Contains(new Block(BlockKind.EntryHeading, "Lead Engineer, Northwind", "Mar 2022 – Present"), blocks);
        Assert.Contains(new Block(BlockKind.EntryHeading, "Developer, Fabrikam", "Jun 2016 – Feb 2022"), blocks);
        Assert.Contains(new Block(BlockKind.Paragraph, "Docker, C#, SQL Server, Kubernetes", Lead: "Technologies:"), blocks);
        Assert.Contains(new Block(BlockKind.Bullet, "Mentored 5 engineers."), blocks);
    }

    [Fact]
    public void Hidden_and_empty_sections_are_left_out()
    {
        var resume = TailoringSample.Resume();
        resume.Sections.Single(s => s.Type == SectionTypes.Education).Visible = false;
        resume.Sections.Add(ContentFactory.NewSection(SectionTypes.Projects));

        var headings = ExportSample.Blocks(resume).Where(b => b.Kind == BlockKind.SectionHeading).Select(b => b.Text).ToList();

        Assert.Equal(["Summary", "Skills", "Experience"], headings);
    }

    [Fact]
    public void Section_order_comes_from_the_design()
    {
        var design = ExportSample.Design();
        design.SectionOrder = ["sec_exp", "sec_sum"];

        var headings = ResumeLayout.Build(TailoringSample.Resume(), design).Where(b => b.Kind == BlockKind.SectionHeading).Select(b => b.Text).ToList();

        Assert.Equal(["Experience", "Summary", "Skills", "Education"], headings);
    }

    [Fact]
    public void An_empty_resume_gives_no_blocks() => Assert.Empty(ResumeLayout.Build(ContentFactory.Blank(), ExportSample.Design()));
}

public class DocxWriterTests
{
    [Fact]
    public void Document_is_valid_and_holds_every_line_in_order()
    {
        var bytes = DocxWriter.Write(ExportSample.Blocks(), ExportSample.Design(), "Avery – Northwind");

        using var doc = WordprocessingDocument.Open(new MemoryStream(bytes), false);
        var errors = new OpenXmlValidator().Validate(doc).Select(e => $"{e.Path?.XPath}: {e.Description}").ToList();
        Assert.Empty(errors);
        Assert.Equal("Avery – Northwind", doc.PackageProperties.Title);

        var text = ExportSample.DocxParagraphs(bytes);
        Assert.Equal("Avery Example", text[0]);
        Assert.Contains("Lead Engineer, Northwind" + "Mar 2022 – Present", text); // separated by a tab in the file
        Assert.True(text.IndexOf("Rebuilt the payments ledger in C#, cutting processing time by 30%.") < text.IndexOf("Maintained order systems in Java."));
    }

    [Fact]
    public void Uses_heading_styles_and_a_real_list_and_no_tables()
    {
        var bytes = DocxWriter.Write(ExportSample.Blocks(), ExportSample.Design("Calibri", "a4"), "x");

        using var doc = WordprocessingDocument.Open(new MemoryStream(bytes), false);
        var body = doc.MainDocumentPart!.Document!.Body!;
        string? Style(Paragraph p) => p.ParagraphProperties?.ParagraphStyleId?.Val?.Value;

        Assert.Empty(body.Descendants<Table>());
        Assert.Equal(4, body.Elements<Paragraph>().Count(p => Style(p) == "Heading1"));
        Assert.Equal(3, body.Elements<Paragraph>().Count(p => Style(p) == "ListBullet"));
        Assert.Equal(11906u, body.Descendants<PageSize>().Single().Width!.Value);
        Assert.Contains("Calibri", doc.MainDocumentPart.StyleDefinitionsPart!.Styles!.OuterXml);
    }
}

public class PdfWriterTests
{
    [Theory]
    [InlineData("Arial")]
    [InlineData("Calibri")]
    public void Text_can_be_extracted_in_reading_order(string font)
    {
        var bytes = PdfWriter.Write(ExportSample.Blocks(), ExportSample.Design(font), "Avery");

        var text = ExportSample.PdfText(bytes);
        string[] expected =
        [
            "Avery Example", "avery@example.com", "SUMMARY", "Backend engineer with 10 years", "SKILLS", "Technologies: Docker, C#, SQL Server, Kubernetes",
            "EXPERIENCE", "Lead Engineer, Northwind", "Mar 2022 – Present", "Rebuilt the payments ledger in C#", "Mentored 5 engineers.",
            "Developer, Fabrikam", "Maintained order systems in Java.", "EDUCATION", "BSc, State University",
        ];
        var position = 0;
        foreach (var part in expected)
        {
            var found = text.IndexOf(part, position, StringComparison.Ordinal);
            Assert.True(found >= 0, $"'{part}' not found after position {position} in:\n{text}");
            position = found + part.Length;
        }
    }

    [Fact]
    public void Words_are_separated_by_real_spaces_not_only_by_position()
    {
        using var doc = PdfDocument.Open(PdfWriter.Write(ExportSample.Blocks(), ExportSample.Design(), "Avery"));

        // Page.Text is the characters exactly as written in the file, with nothing inferred from layout.
        var raw = doc.GetPage(1).Text;
        Assert.Contains("Technologies: Docker, C#, SQL Server, Kubernetes", raw);
        Assert.Contains("Lead Engineer, Northwind Mar 2022 – Present", raw);
        Assert.Contains("Rebuilt the payments ledger in C#, cutting processing time by 30%.", raw);
    }

    [Fact]
    public void Long_content_wraps_and_flows_onto_more_pages()
    {
        var resume = TailoringSample.Resume();
        var job = resume.Sections.Single(s => s.Type == SectionTypes.Experience).Entries[0];
        for (var i = 0; i < 120; i++)
            job.Bullets.Add(new ResumeBullet { Id = $"x{i}", Text = $"Bullet number {i} describes a long piece of work in enough words that it has to wrap onto a second line of the page at this size, ending with marker{i}." });

        using var doc = PdfDocument.Open(PdfWriter.Write(ExportSample.Blocks(resume), ExportSample.Design(), "Long"));

        Assert.True(doc.NumberOfPages > 2);
        var text = string.Join("\n", doc.GetPages().Select(p => ContentOrderTextExtractor.GetText(p)));
        Assert.Contains("marker0.", text);
        Assert.Contains("marker119.", text);
        foreach (var page in doc.GetPages())
            Assert.All(page.Letters.Where(l => l.Value.Trim().Length > 0), l => Assert.InRange(l.BoundingBox.Right, 0, (double)page.Width - 0.5 * 72 + 1));
    }

    [Fact]
    public void Accents_survive_and_unsupported_characters_do_not_break_the_file()
    {
        var resume = TailoringSample.Resume();
        resume.Contact.FullName = "Zoë Müller-Ñandú";
        resume.Sections[0].Entries[0].Fields["text"] = "Shipped 🚀 features for 日本 customers. AVeryLongUnbrokenWord" + new string('x', 400);

        var text = ExportSample.PdfText(PdfWriter.Write(ExportSample.Blocks(resume), ExportSample.Design(), "Unicode"));

        Assert.Contains("Zoë Müller-Ñandú", text);
        Assert.Contains("Shipped", text);
        Assert.Contains("customers.", text);
    }

    [Fact]
    public void An_empty_resume_is_still_a_readable_one_page_file()
    {
        using var doc = PdfDocument.Open(PdfWriter.Write([], ExportSample.Design(), "Empty"));
        Assert.Equal(1, doc.NumberOfPages);
    }
}

public class DownloadFileNameTests
{
    [Theory]
    [InlineData("Senior Engineer – Northwind", "Senior Engineer - Northwind")]
    [InlineData("  ../../etc/passwd  ", "etc passwd")]
    [InlineData("A/B: \"C\" <D>", "A B C D")]
    [InlineData("???", "Resume")]
    [InlineData("Résumé 2026", "Résumé 2026")]
    public void File_names_are_made_safe(string name, string expected) => Assert.Equal(expected, DownloadManager.FileName(name));
}
