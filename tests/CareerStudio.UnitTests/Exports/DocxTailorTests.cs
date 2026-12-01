using CareerStudio.Modules.Exports.BusinessObjects;
using CareerStudio.Modules.Jobs.BusinessObjects;
using CareerStudio.Modules.Resumes.BusinessObjects;
using CareerStudio.UnitTests.Jobs;
using DocumentFormat.OpenXml;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Validation;
using DocumentFormat.OpenXml.Wordprocessing;

namespace CareerStudio.UnitTests.Exports;

/// <summary>A Word file as a person might have made it for <see cref="TailoringSample.Resume"/>: own fonts, hand-typed bullets, a table.</summary>
public static class OwnDocx
{
    public static Run R(string text, bool bold = false, string font = "Georgia")
    {
        var properties = new RunProperties(new RunFonts { Ascii = font, HighAnsi = font });
        if (bold) properties.Append(new Bold());
        properties.Append(new FontSize { Val = "21" });
        return new Run(properties, new Text(text) { Space = SpaceProcessingModeValues.Preserve });
    }

    public static Paragraph P(params Run[] runs)
    {
        var paragraph = new Paragraph(new ParagraphProperties(new SpacingBetweenLines { After = "60" }));
        paragraph.Append(runs);
        return paragraph;
    }

    public static byte[] Build(Func<IEnumerable<OpenXmlElement>>? skills = null)
    {
        using var stream = new MemoryStream();
        using (var doc = WordprocessingDocument.Create(stream, WordprocessingDocumentType.Document))
        {
            var body = new Body(
                P(R("AVERY EXAMPLE", bold: true)),
                P(R("Profile", bold: true)),
                P(R("Backend engineer with 10 years of experience in C# and SQL Server.")),
                P(R("Core Skills", bold: true)));
            body.Append(skills?.Invoke() ?? [P(R("Technologies: ", bold: true), R("Docker, C#, SQL "), R("Server, Kubernetes")), P(R("Other: ", bold: true), R("Mentoring"))]);
            body.Append(
                P(R("Lead Engineer, Northwind", bold: true), R("   2022 to now")),
                // A bullet typed by hand, split across runs, with a bold opening.
                P(R("•  "), R("Rebuilt", bold: true), R(" the payments ledger in C#, cutting processing time by 30%.")),
                P(R("•  Mentored 5 engineers.")),
                // The older job sits in a table, as in many two-column resumes.
                new Table(new TableRow(new TableCell(P(R("Developer, Fabrikam", bold: true)), P(R("- Maintained order systems in Java."))))),
                P(R("BSc, State University")));
            doc.AddMainDocumentPart().Document = new Document(body);
        }
        return stream.ToArray();
    }

    public static List<Paragraph> Paragraphs(WordprocessingDocument doc) => doc.MainDocumentPart!.Document!.Body!.Descendants<Paragraph>().ToList();

    public static List<string> Lines(byte[] file)
    {
        using var doc = WordprocessingDocument.Open(new MemoryStream(file), false);
        return Paragraphs(doc).Select(p => p.InnerText).ToList();
    }

    /// <summary>Schema problems in a file. A person's own file may have some; editing it must not add any.</summary>
    public static int Problems(byte[] file)
    {
        using var doc = WordprocessingDocument.Open(new MemoryStream(file), false);
        return new OpenXmlValidator().Validate(doc).Count();
    }
}

public class DocxTailorTests
{
    private static ResumeContent With(Action<ResumeContent> change)
    {
        var resume = TailoringSample.Resume();
        change(resume);
        return resume;
    }

    private static ResumeEntry Entry(ResumeContent r, string id) => r.Sections.SelectMany(s => s.Entries).Single(e => e.Id == id);

    [Fact]
    public void The_resume_is_recognised_in_its_own_file_and_not_in_another()
    {
        Assert.Equal((4, 4), DocxTailor.Recognise(OwnDocx.Build(), TailoringSample.Resume())); // three bullets and the summary

        var other = With(r => { foreach (var b in r.Sections.SelectMany(s => s.Entries).SelectMany(e => e.Bullets)) b.Text = "Something else entirely " + b.Id; });
        Assert.Equal(1, DocxTailor.Recognise(OwnDocx.Build(), other).Found); // only the summary
    }

    [Fact]
    public void Rewording_changes_only_those_paragraphs_and_keeps_bullet_marks_fonts_and_everything_else()
    {
        var after = With(r =>
        {
            Entry(r, "ent_1").Bullets[1].Text = "Coached and mentored 5 engineers.";
            Entry(r, "ent_2").Bullets[0].Text = "Maintained Java order systems.";
            Entry(r, "ent_sum").Fields["text"] = "Backend engineer: 10 years in C# and SQL Server.";
        });
        var original = OwnDocx.Build();

        var result = DocxTailor.Apply(original, TailoringSample.Resume(), after);

        Assert.Equal((3, 3), (result.Placed, result.Total));
        var was = OwnDocx.Lines(original);
        var now = OwnDocx.Lines(result.File!);
        Assert.Equal(was.Count, now.Count);
        Assert.Equal("Backend engineer: 10 years in C# and SQL Server.", now[2]);
        Assert.Equal("•  Coached and mentored 5 engineers.", now[8]);
        Assert.Equal("- Maintained Java order systems.", now[10]); // inside the table, hand-typed dash kept
        Assert.Equal(OwnDocx.Problems(original), OwnDocx.Problems(result.File!));
        var changed = new[] { 2, 8, 10 };
        Assert.All(Enumerable.Range(0, was.Count).Except(changed), i => Assert.Equal(was[i], now[i]));

        using var doc = WordprocessingDocument.Open(new MemoryStream(result.File!), false);
        Assert.Single(doc.MainDocumentPart!.Document!.Body!.Descendants<Table>());
        Assert.All(doc.MainDocumentPart.Document.Body.Descendants<Run>().Where(r => r.InnerText.Length > 0),
            r => Assert.Equal("Georgia", r.RunProperties!.RunFonts!.Ascii!.Value));
    }

    [Fact]
    public void A_point_added_to_a_position_goes_after_its_last_point_with_the_same_mark_and_font()
    {
        var after = With(r =>
        {
            Entry(r, "ent_1").Bullets[1].Text = "Coached 5 engineers.";
            Entry(r, "ent_1").Bullets.Add(new ResumeBullet { Id = "new1", Text = "Reviewed designs for the payments team." });
            Entry(r, "ent_2").Bullets.Add(new ResumeBullet { Id = "new2", Text = "Fixed defects with the support team." });
        });
        var original = OwnDocx.Build();

        var result = DocxTailor.Apply(original, TailoringSample.Resume(), after);

        Assert.Equal((3, 3), (result.Placed, result.Total));
        var was = OwnDocx.Lines(original);
        var now = OwnDocx.Lines(result.File!);
        Assert.Equal(was.Count + 2, now.Count);
        var coached = now.FindIndex(l => l.Contains("Coached 5 engineers."));
        Assert.EndsWith("Reviewed designs for the payments team.", now[coached + 1]);
        Assert.Equal(now[coached][..^"Coached 5 engineers.".Length], now[coached + 1][..^"Reviewed designs for the payments team.".Length]); // same bullet mark
        var java = now.FindIndex(l => l.Contains("Maintained order systems in Java."));
        Assert.EndsWith("Fixed defects with the support team.", now[java + 1]);
        Assert.Equal(OwnDocx.Problems(original), OwnDocx.Problems(result.File!));

        using var doc = WordprocessingDocument.Open(new MemoryStream(result.File!), false);
        var paragraphs = OwnDocx.Paragraphs(doc);
        Assert.Equal(paragraphs[coached].Descendants<RunFonts>().First().Ascii?.Value, paragraphs[coached + 1].Descendants<RunFonts>().First().Ascii?.Value);
    }

    [Fact]
    public void New_wording_takes_the_formatting_of_most_of_the_paragraph_not_of_a_bold_opening_word()
    {
        var after = With(r => Entry(r, "ent_1").Bullets[0].Text = "Rebuilt the C# payments ledger, cutting processing time by 30%.");

        var file = DocxTailor.Apply(OwnDocx.Build(), TailoringSample.Resume(), after).File!;

        using var doc = WordprocessingDocument.Open(new MemoryStream(file), false);
        var paragraph = OwnDocx.Paragraphs(doc).Single(p => p.InnerText.Contains("payments ledger"));
        Assert.Equal("•  Rebuilt the C# payments ledger, cutting processing time by 30%.", paragraph.InnerText);
        var holder = paragraph.Descendants<Run>().Single(r => r.InnerText.Contains("payments"));
        Assert.Null(holder.RunProperties!.Bold);
    }

    [Fact]
    public void A_skills_line_is_reordered_and_added_to_keeping_its_label_and_separator()
    {
        var after = With(r =>
        {
            var group = Entry(r, "ent_sk");
            group.Bullets = [group.Bullets[1], group.Bullets[2], group.Bullets[3], group.Bullets[0], new ResumeBullet { Id = "new", Text = "Azure" }];
        });

        var result = DocxTailor.Apply(OwnDocx.Build(), TailoringSample.Resume(), after);

        Assert.Equal((1, 1), (result.Placed, result.Total));
        using var doc = WordprocessingDocument.Open(new MemoryStream(result.File!), false);
        var line = OwnDocx.Paragraphs(doc)[4];
        Assert.Equal("Technologies: C#, SQL Server, Kubernetes, Docker, Azure", line.InnerText);
        Assert.NotNull(line.Descendants<Run>().First().RunProperties!.Bold); // the label is still bold
        Assert.Null(line.Descendants<Run>().Single(r => r.InnerText.Contains("Azure")).RunProperties!.Bold);
        Assert.Equal("Other: Mentoring", OwnDocx.Paragraphs(doc)[5].InnerText);
    }

    [Theory]
    [InlineData(" | ")]
    [InlineData(" • ")]
    public void Other_separators_are_kept(string separator)
    {
        var file = OwnDocx.Build(() => [OwnDocx.P(OwnDocx.R(string.Join(separator, "Docker", "C#", "SQL Server", "Kubernetes"))), OwnDocx.P(OwnDocx.R("Mentoring"))]);
        var after = With(r => Entry(r, "ent_sk").Bullets.Reverse());

        var result = DocxTailor.Apply(file, TailoringSample.Resume(), after);

        Assert.Equal(string.Join(separator, "Kubernetes", "SQL Server", "C#", "Docker"), OwnDocx.Lines(result.File!)[4]);
    }

    [Fact]
    public void Skills_listed_one_per_line_are_reordered_in_place_and_new_ones_added_after_the_last()
    {
        var file = OwnDocx.Build(() => new[] { "Docker", "C#", "SQL Server", "Kubernetes", "Mentoring" }.Select(s => OwnDocx.P(OwnDocx.R("▪ " + s))));
        var after = With(r =>
        {
            var group = Entry(r, "ent_sk");
            group.Bullets = [group.Bullets[1], group.Bullets[0], group.Bullets[2], group.Bullets[3], new ResumeBullet { Id = "new", Text = "Azure" }];
        });

        var lines = OwnDocx.Lines(DocxTailor.Apply(file, TailoringSample.Resume(), after).File!);

        Assert.Equal(["▪ C#", "▪ Docker", "▪ SQL Server", "▪ Kubernetes", "▪ Azure", "▪ Mentoring"], lines.Skip(4).Take(6));
    }

    [Fact]
    public void If_any_change_cannot_be_placed_no_file_is_produced()
    {
        // The file words this bullet differently from the stored resume, so its paragraph cannot be identified.
        var before = With(r => Entry(r, "ent_1").Bullets[1].Text = "Mentored five engineers.");
        var after = With(r =>
        {
            Entry(r, "ent_1").Bullets[1].Text = "Coached five engineers.";
            Entry(r, "ent_2").Bullets[0].Text = "Maintained Java order systems.";
        });

        var result = DocxTailor.Apply(OwnDocx.Build(), before, after);

        Assert.Null(result.File);
        Assert.Equal((1, 2), (result.Placed, result.Total));
    }

    [Fact]
    public void A_skills_list_in_a_layout_that_is_not_understood_is_not_guessed_at()
    {
        var file = OwnDocx.Build(() => [OwnDocx.P(OwnDocx.R("Docker and C#, plus SQL Server with Kubernetes"))]);
        var after = With(r => Entry(r, "ent_sk").Bullets.Reverse());

        Assert.Null(DocxTailor.Apply(file, TailoringSample.Resume(), after).File);
    }

    [Fact]
    public void Nothing_changed_gives_the_file_back_with_the_same_text()
    {
        var original = OwnDocx.Build();

        var result = DocxTailor.Apply(original, TailoringSample.Resume(), TailoringSample.Resume());

        Assert.Equal((0, 0), (result.Placed, result.Total));
        Assert.Equal(OwnDocx.Lines(original), OwnDocx.Lines(result.File!));
    }

    [Fact]
    public void Changes_accepted_through_tailoring_land_in_the_file()
    {
        var resume = TailoringSample.Resume();
        var changes = TailoringSample.Enforce(
            TailoringSample.Bullet("ent_1", "b2", "Coached and mentored 5 engineers."),
            TailoringSample.Reorder("ent_sk", "C#", "SQL Server", "Kubernetes", "Docker")).Changes
            .Concat(TailoringRules.ProposeSkills(["Azure"], resume, TailoringSample.Profile, 3, TailoringSample.Reader, CareerStudio.Modules.Profiles.BusinessObjects.RelatedSkills.Default));
        var tailored = TailoringRules.Apply(resume, changes).Content;

        var lines = OwnDocx.Lines(DocxTailor.Apply(OwnDocx.Build(), resume, tailored).File!);

        Assert.Equal(OwnDocx.Problems(OwnDocx.Build()), OwnDocx.Problems(DocxTailor.Apply(OwnDocx.Build(), resume, tailored).File!));
        Assert.Contains("Technologies: C#, SQL Server, Kubernetes, Docker, Azure", lines);
        Assert.Contains("•  Coached and mentored 5 engineers.", lines);
    }
}
