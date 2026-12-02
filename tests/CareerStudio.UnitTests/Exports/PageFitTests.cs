using CareerStudio.Modules.Exports.BusinessObjects;
using CareerStudio.Modules.Templates.BusinessObjects;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Wordprocessing;
using UglyToad.PdfPig;

namespace CareerStudio.UnitTests.Exports;

public class PageFitTests
{
    public static List<Block> Sample(int jobs, int bullets)
    {
        var b = new List<Block>
        {
            new(BlockKind.Name, "Avery Example"),
            new(BlockKind.Contact, "avery@example.com | +1 555 0100 | Austin, TX | linkedin.com/in/avery-example"),
            new(BlockKind.SectionHeading, "Professional Summary"),
            new(BlockKind.Paragraph, "Backend engineer with 10 years of experience building high-volume payment and order systems in C# and .NET for banking and retail clients. Known for turning slow, fragile services into well-tested platforms and for mentoring engineers across distributed teams."),
            new(BlockKind.SectionHeading, "Skills"),
            new(BlockKind.Paragraph, "C#, TypeScript, SQL, Java, Python", Lead: "Languages:"),
            new(BlockKind.Paragraph, "ASP.NET Core, Entity Framework Core, React, Next.js, xUnit, Playwright", Lead: "Frameworks:"),
            new(BlockKind.Paragraph, "Azure, Docker, Kubernetes, Terraform, GitHub Actions, SQL Server, Redis, Kafka", Lead: "Platforms:"),
            new(BlockKind.SectionHeading, "Experience"),
        };
        string[] titles = ["Lead Software Engineer, Northwind Traders", "Senior Software Engineer, Fabrikam Financial Services", "Software Engineer, Contoso Retail Group", "Junior Developer, Adventure Works", "Intern, Tailspin Toys"];
        string[] texts =
        [
            "Rebuilt the payments ledger in C# and ASP.NET Core, cutting end-of-day processing time by 30% and removing a nightly manual reconciliation step.",
            "Led a team of 5 engineers through a migration from a single database to event-driven services on Kafka with no customer-facing downtime.",
            "Introduced contract tests and a staged release pipeline in GitHub Actions, which reduced failed releases from one a month to one a year.",
            "Mentored 5 engineers.",
            "Designed a rate-limited public API used by 40 partner banks, with per-client quotas, idempotency keys and audit logging.",
            "Tuned SQL Server queries and indexes for the order-history service, bringing 95th-percentile response time from 900 ms to 120 ms.",
            "Worked with compliance and security teams to pass an external audit of the cardholder-data environment at the first attempt.",
        ];
        for (var j = 0; j < jobs; j++)
        {
            b.Add(new(BlockKind.EntryHeading, titles[j % titles.Length], $"Mar {2022 - 3 * j} – {(j == 0 ? "Present" : "Feb " + (2025 - 3 * j))}"));
            b.Add(new(BlockKind.Detail, "Client: Example Bank | Austin, TX"));
            for (var i = 0; i < bullets; i++) b.Add(new(BlockKind.Bullet, texts[(i + j) % texts.Length]));
        }
        b.Add(new(BlockKind.SectionHeading, "Education"));
        b.Add(new(BlockKind.EntryHeading, "BSc in Computer Science, State University", "May 2014"));
        b.Add(new(BlockKind.SectionHeading, "Certifications"));
        b.Add(new(BlockKind.EntryHeading, "Azure Solutions Architect Expert, Microsoft", "Jun 2023"));
        return b;
    }

    private static ResumeDesign Design(int template, string font)
    {
        var design = TemplateCatalog.BuiltIn[template].Defaults.Clone();
        design.FontFamily = font;
        return design;
    }

    // Lengths that come to one, two and three pages. The layouts of these same samples were compared with
    // Microsoft Word's own (line counts and the position of the last line on every page) when this was written.
    [Theory]
    [InlineData(3, 5, "Arial", 0, 1)]
    [InlineData(5, 7, "Calibri", 1, 2)]
    [InlineData(4, 6, "Arial", 0, 2)]
    [InlineData(5, 14, "Calibri", 1, 3)]
    public void The_text_ends_at_the_foot_of_the_last_page(int jobs, int bullets, string font, int template, int pages)
    {
        var design = Design(template, font);
        var fit = PageFit.Fit(Sample(jobs, bullets), design);

        Assert.Equal(pages, fit.Pages);
        Assert.InRange(fit.Remaining, 0, fit.Spec.BodyPt * fit.Spec.Line + 2); // within a line of the bottom margin
        Assert.InRange(fit.Spec.BodyPt, DesignRules.BodyPtMin, DesignRules.BodyPtMax);
        Assert.InRange(fit.Spec.MarginIn, DesignRules.MarginsInMin, DesignRules.MarginsInMax);

        // The PDF is drawn from the same layout: the lowest line of text on the last page sits on the bottom margin.
        using var pdf = PdfDocument.Open(PdfWriter.Write(fit, design, "x"));
        Assert.Equal(pages, pdf.NumberOfPages);
        var lowest = pdf.GetPage(pages).Letters.Min(l => l.StartBaseLine.Y);
        Assert.InRange(lowest, fit.Spec.MarginPt, fit.Spec.MarginPt + 2 * fit.Spec.BodyPt * fit.Spec.Line);
        foreach (var page in pdf.GetPages())
            Assert.All(page.Letters.Where(l => l.Value.Trim().Length > 0), l => Assert.InRange(l.EndBaseLine.X, fit.Spec.MarginPt - 0.1, fit.PageWidth - fit.Spec.MarginPt + 0.1));
    }

    [Fact]
    public void Every_page_before_the_last_is_full_too()
    {
        var fit = PageFit.Fit(Sample(5, 14), Design(1, "Calibri"));

        foreach (var page in Enumerable.Range(0, fit.Pages - 1))
        {
            var bottom = fit.Blocks.SelectMany(b => b.Rows.Where(r => r.Page == page).Select(r => r.Top + b.LineHeight)).Max();
            Assert.InRange(fit.TextHeight - bottom, 0, 4 * fit.Spec.BodyPt * fit.Spec.Line); // only what keeping a heading with its text costs
        }
    }

    [Fact]
    public void A_resume_too_short_to_fill_a_page_is_made_as_full_as_the_limits_allow()
    {
        var fit = PageFit.Fit(Sample(1, 3), Design(0, "Arial"));

        Assert.Equal(1, fit.Pages);
        Assert.Equal(DesignRules.BodyPtMax, fit.Spec.BodyPt);
        Assert.True(fit.Remaining < fit.TextHeight * 0.1, $"{fit.Remaining} left of {fit.TextHeight}");
    }

    [Fact]
    public void The_room_left_for_more_content_is_counted_in_lines()
    {
        var design = Design(0, "Arial");
        var few = PageFit.MissingLines(Sample(1, 3), design);
        var more = PageFit.MissingLines(Sample(3, 5), design);

        Assert.InRange(more, 1, few - 1); // a fuller page has less room
        Assert.Equal(0, PageFit.MissingLines([], design));
    }

    [Fact]
    public void A_chosen_number_of_pages_is_used_when_the_text_can_be_made_to_fit_it()
    {
        var design = Design(0, "Arial");
        var blocks = Sample(4, 6); // comes to two pages when left to itself

        Assert.Equal(2, PageFit.Fit(blocks, design).Pages);
        Assert.Equal(2, PageFit.Fit(blocks, design, 2).Pages);
        Assert.Equal(3, PageFit.Fit(blocks, design, 3).Pages);
        // One page is not possible for this much text: the nearest count that is possible is used.
        Assert.Equal(2, PageFit.Fit(blocks, design, 1).Pages);

        var size = PageFit.Measure(blocks, design);
        Assert.True(size.Lines > 40 && size.Pages >= 1 && size.Missing >= 0);
    }

    // The estimate is checked against files whose page count is known exactly: the ones written here.
    [Theory]
    [InlineData(3, 5, "Arial", 0, 1)]
    [InlineData(5, 7, "Calibri", 1, 2)]
    [InlineData(5, 14, "Calibri", 1, 3)]
    public void The_page_count_of_a_word_file_is_estimated_from_its_text_and_settings(int jobs, int bullets, string font, int template, int pages)
    {
        var design = Design(template, font);
        var file = DocxWriter.Write(PageFit.Fit(Sample(jobs, bullets), design), design, "x");

        using var doc = WordprocessingDocument.Open(new MemoryStream(file), false);
        Assert.Equal(pages, DocxPages.Estimate(doc));
    }

    [Fact]
    public void A_copy_of_a_word_file_that_stops_short_is_spaced_out_towards_the_foot_of_the_page()
    {
        var design = Design(0, "Arial");
        var original = DocxWriter.Write(PageFit.Fit(Sample(3, 5), design), design, "x");
        using var stream = new MemoryStream();
        stream.Write(original);
        using var copy = WordprocessingDocument.Open(stream, true);
        var bullets = copy.MainDocumentPart!.Document!.Body!.Elements<Paragraph>().Where(p => p.ParagraphProperties?.ParagraphStyleId?.Val?.Value == "ListBullet").Take(6).ToList();
        foreach (var bullet in bullets) bullet.Remove(); // about twelve lines shorter

        var before = DocxPages.Measure(copy)!;
        Assert.InRange(DocxPages.FreeLines(copy, 1), 9, 15);
        var added = DocxPages.Fill(copy, 1);
        var after = DocxPages.Measure(copy)!;

        Assert.True(added > 5 * before.Line, $"added {added}");
        Assert.InRange(after.PageHeight - after.Height, 1.5 * before.Line, 7 * before.Line); // near the foot of the page, never past it
        // Asking again never takes the text past the foot of the page.
        DocxPages.Fill(copy, 1);
        Assert.True(DocxPages.Measure(copy)!.Height <= after.PageHeight - 1.5 * before.Line + 0.5);
        Assert.Empty(new DocumentFormat.OpenXml.Validation.OpenXmlValidator().Validate(copy));
    }

    [Fact]
    public void Running_text_is_set_flush_with_both_margins_in_word_and_pdf()
    {
        var design = Design(0, "Arial");
        var fit = PageFit.Fit(Sample(3, 5), design);

        // Word: paragraphs and bullet points are justified; headings are not.
        using var doc = WordprocessingDocument.Open(new MemoryStream(DocxWriter.Write(fit, design, "x")), false);
        var paragraphs = doc.MainDocumentPart!.Document!.Body!.Elements<Paragraph>().ToList();
        for (var i = 0; i < paragraphs.Count; i++)
            Assert.Equal(PageFit.Justified(fit.Blocks[i].Block.Kind), paragraphs[i].ParagraphProperties!.Justification?.Val?.Value == JustificationValues.Both);
        Assert.Empty(new DocumentFormat.OpenXml.Validation.OpenXmlValidator().Validate(doc));

        // PDF: every line of a bullet point except its last ends on the right margin.
        using var pdf = PdfDocument.Open(PdfWriter.Write(fit, design, "x"));
        var edge = fit.PageWidth - fit.Spec.MarginPt;
        var lines = pdf.GetPage(1).Letters.Where(l => l.Value.Trim().Length > 0).GroupBy(l => Math.Round(l.StartBaseLine.Y)).OrderByDescending(g => g.Key)
            .Select(g => (Bullet: g.Any(l => l.Value == "•"), End: g.Max(l => l.EndBaseLine.X))).ToList();
        var firstOfTwo = Enumerable.Range(0, lines.Count - 1).Where(i => lines[i].Bullet && !lines[i + 1].Bullet && lines[i + 1].End < edge - 20).Select(i => lines[i].End).ToList();
        Assert.True(firstOfTwo.Count >= 5);
        Assert.All(firstOfTwo, end => Assert.InRange(end, edge - 0.6, edge + 0.6));
    }

    [Fact]
    public void Two_lines_of_a_bullet_point_hold_about_the_expected_number_of_characters()
    {
        var limit = PageFit.TwoLineChars(Design(0, "Arial")); // 9 pt Arial on letter paper with 0.6 in margins
        Assert.InRange(limit, 190, 240);
        Assert.True(PageFit.TwoLineChars("Arial", 12, 400) < PageFit.TwoLineChars("Arial", 9, 400));

        // A point at the limit really does fit on two lines in the layout.
        var text = string.Join(' ', Enumerable.Repeat("Reviewed designs and code for the payments team", 10))[..limit];
        var fit = PageFit.Fit([new Block(BlockKind.SectionHeading, "Experience"), new Block(BlockKind.Bullet, text)], Design(0, "Arial"));
        Assert.InRange(PageFit.Measure([new Block(BlockKind.Bullet, text)], Design(0, "Arial")).Lines, 1, 2);
        Assert.NotEmpty(fit.Blocks);
    }

    [Fact]
    public void A_heading_is_never_left_alone_at_the_foot_of_a_page()
    {
        var fit = PageFit.Fit(Sample(5, 14), Design(1, "Calibri"));

        for (var i = 0; i + 1 < fit.Blocks.Count; i++)
            if (fit.Blocks[i].Block.Kind is BlockKind.SectionHeading or BlockKind.EntryHeading or BlockKind.Detail)
                Assert.Equal(fit.Blocks[i].Rows[^1].Page, fit.Blocks[i + 1].Rows[0].Page);
    }

    [Fact]
    public void Dates_that_do_not_fit_beside_a_long_heading_go_on_their_own_line()
    {
        var blocks = new List<Block>
        {
            new(BlockKind.SectionHeading, "Experience"),
            new(BlockKind.EntryHeading, "Principal Software Engineering Manager for Platform Reliability and Developer Experience, Northwind Traders International", "Mar 2022 – Present"),
            new(BlockKind.Bullet, "Mentored 5 engineers."),
        };
        var design = Design(0, "Arial");
        var fit = PageFit.Fit(blocks, design);
        var heading = fit.Blocks[1];

        Assert.Single(heading.Rows, r => r.Right is not null);
        using var doc = WordprocessingDocument.Open(new MemoryStream(DocxWriter.Write(fit, design, "x")), false);
        var paragraph = doc.MainDocumentPart!.Document!.Body!.Elements<Paragraph>().ElementAt(1);
        Assert.Equal(heading.RightOnOwnRow, paragraph.Descendants<Break>().Any());
    }

    [Fact]
    public void The_Word_file_carries_the_exact_spacing_of_the_fit()
    {
        var design = Design(0, "Arial");
        var fit = PageFit.Fit(Sample(3, 5), design);

        using var doc = WordprocessingDocument.Open(new MemoryStream(DocxWriter.Write(fit, design, "x")), false);
        var body = doc.MainDocumentPart!.Document!.Body!;
        var paragraphs = body.Elements<Paragraph>().ToList();
        Assert.Equal(fit.Blocks.Count, paragraphs.Count);
        for (var i = 0; i < paragraphs.Count; i++)
        {
            var spacing = paragraphs[i].ParagraphProperties!.SpacingBetweenLines!;
            Assert.Equal(LineSpacingRuleValues.Exact, spacing.LineRule!.Value);
            Assert.Equal(((int)Math.Round(fit.Blocks[i].LineHeight * 20)).ToString(), spacing.Line!.Value);
            Assert.Equal("0", spacing.After!.Value);
        }
        Assert.Equal((int)Math.Round(fit.Spec.MarginPt * 20), body.Descendants<PageMargin>().Single().Top!.Value);
        // Every bullet point is set the same way, so they line up: one list style, nothing set by hand.
        Assert.All(paragraphs.Where(p => p.ParagraphProperties!.ParagraphStyleId?.Val?.Value == "ListBullet"), p => Assert.Null(p.ParagraphProperties!.Indentation));
    }
}
