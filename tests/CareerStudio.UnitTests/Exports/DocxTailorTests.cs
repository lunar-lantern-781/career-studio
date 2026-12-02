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
    public void A_point_taken_out_loses_its_paragraph_and_a_new_point_goes_before_the_environment_line()
    {
        // The older job's points are followed by an "Environment:" line, which the reader took for a bullet point.
        var before = With(r => Entry(r, "ent_1").Bullets.Add(new ResumeBullet { Id = "env", Text = "Environment: C#, SQL Server" }));
        byte[] original;
        using (var stream = new MemoryStream())
        {
            using (var doc = WordprocessingDocument.Create(stream, WordprocessingDocumentType.Document))
                doc.AddMainDocumentPart().Document = new Document(new Body(
                    OwnDocx.P(OwnDocx.R("Lead Engineer, Northwind", bold: true)),
                    OwnDocx.P(OwnDocx.R("• Rebuilt the payments ledger in C#, cutting processing time by 30%.")),
                    OwnDocx.P(OwnDocx.R("• Mentored 5 engineers.")),
                    OwnDocx.P(OwnDocx.R("Environment: C#, SQL Server", bold: true)),
                    OwnDocx.P(OwnDocx.R("Developer, Fabrikam", bold: true)),
                    OwnDocx.P(OwnDocx.R("• Maintained order systems in Java."))));
            original = stream.ToArray();
        }
        var after = With(r =>
        {
            var job = Entry(r, "ent_1");
            job.Bullets.RemoveAll(b => b.Id == "b2");
            job.Bullets.Add(new ResumeBullet { Id = "new", Text = "Reviewed designs for the payments team." });
            job.Bullets.Add(new ResumeBullet { Id = "env", Text = "Environment: C#, SQL Server" });
        });

        var result = DocxTailor.Apply(original, before, after);

        Assert.Equal((2, 2), (result.Placed, result.Total));
        Assert.Equal(
            ["Lead Engineer, Northwind", "• Rebuilt the payments ledger in C#, cutting processing time by 30%.", "• Reviewed designs for the payments team.",
             "Environment: C#, SQL Server", "Developer, Fabrikam", "• Maintained order systems in Java."],
            OwnDocx.Lines(result.File!));
        using var tailored = WordprocessingDocument.Open(new MemoryStream(result.File!), false);
        Assert.Null(OwnDocx.Paragraphs(tailored)[2].Descendants<Bold>().FirstOrDefault()); // styled like a point, not like the bold Environment line
    }

    [Fact]
    public void Long_paragraphs_are_set_flush_with_both_margins_and_short_or_centred_ones_are_left()
    {
        var longText = string.Join(' ', Enumerable.Repeat("Rebuilt the payments ledger", 6));
        byte[] file;
        using (var stream = new MemoryStream())
        {
            using (var doc = WordprocessingDocument.Create(stream, WordprocessingDocumentType.Document))
            {
                var centred = OwnDocx.P(OwnDocx.R(longText));
                centred.ParagraphProperties!.Append(new Justification { Val = JustificationValues.Center });
                doc.AddMainDocumentPart().Document = new Document(new Body(OwnDocx.P(OwnDocx.R("AVERY EXAMPLE")), OwnDocx.P(OwnDocx.R("• " + longText)), centred));
            }
            file = stream.ToArray();
        }

        var result = DocxTailor.Apply(file, new ResumeContent(), new ResumeContent()).File!;

        using var after = WordprocessingDocument.Open(new MemoryStream(result), false);
        var alignment = OwnDocx.Paragraphs(after).Select(p => p.ParagraphProperties?.Justification?.Val?.Value).ToList();
        Assert.Equal([null, JustificationValues.Both, JustificationValues.Center], alignment);
        Assert.Equal(OwnDocx.Problems(file), OwnDocx.Problems(result));
    }

    [Fact]
    public void A_position_the_person_added_is_written_in_the_look_of_its_neighbour_with_dates_in_the_files_style()
    {
        byte[] original;
        using (var stream = new MemoryStream())
        {
            using (var doc = WordprocessingDocument.Create(stream, WordprocessingDocumentType.Document))
                doc.AddMainDocumentPart().Document = new Document(new Body(
                    OwnDocx.P(OwnDocx.R("PROFESSIONAL EXPERIENCE", bold: true)),
                    new Paragraph(new Run(new RunProperties(new Bold()), new Text("Lead Engineer")), new Run(new TabChar()), new Run(new RunProperties(new Bold()), new Text("MAR 2022 - PRESENT"))),
                    OwnDocx.P(OwnDocx.R("Northwind", font: "Arial")),
                    OwnDocx.P(OwnDocx.R("• Rebuilt the payments ledger in C#, cutting processing time by 30%.")),
                    OwnDocx.P(OwnDocx.R("• Mentored 5 engineers.")),
                    new Paragraph(new Run(new RunProperties(new Bold()), new Text("Developer")), new Run(new TabChar()), new Run(new RunProperties(new Bold()), new Text("JUN 2016 - FEB 2022"))),
                    OwnDocx.P(OwnDocx.R("Fabrikam", font: "Arial")),
                    OwnDocx.P(OwnDocx.R("• Maintained order systems in Java."))));
            original = stream.ToArray();
        }
        // Added by the person: a job between the two, and one older than both.
        var after = With(r =>
        {
            var jobs = r.Sections.Single(s => s.Type == SectionTypes.Experience).Entries;
            jobs.Insert(1, new ResumeEntry
            {
                Id = "ent_job_1", Fields = new() { ["title"] = "Consultant", ["employer"] = "Tailspin", ["start"] = "2022-01", ["end"] = "2022-02" },
                Bullets = [new ResumeBullet { Id = "n1", Text = "Advised on the ledger design." }, new ResumeBullet { Id = "n2", Text = "Ran design workshops." }],
            });
            jobs.Add(new ResumeEntry { Id = "ent_job_2", Fields = new() { ["title"] = "Intern", ["employer"] = "Contoso", ["start"] = "2015-06", ["current"] = "true" }, Bullets = [] });
        });

        var result = DocxTailor.Apply(original, TailoringSample.Resume(), after);

        Assert.Equal((2, 2), (result.Placed, result.Total));
        using var tailored = WordprocessingDocument.Open(new MemoryStream(result.File!), false);
        var paragraphs = OwnDocx.Paragraphs(tailored);
        Assert.Equal(
            ["PROFESSIONAL EXPERIENCE", "Lead EngineerMAR 2022 - PRESENT", "Northwind", "• Rebuilt the payments ledger in C#, cutting processing time by 30%.", "• Mentored 5 engineers.",
             "ConsultantJAN 2022 - FEB 2022", "Tailspin", "• Advised on the ledger design.", "• Ran design workshops.",
             "DeveloperJUN 2016 - FEB 2022", "Fabrikam", "• Maintained order systems in Java.",
             "InternJUN 2015 - PRESENT", "Contoso"],
            paragraphs.Select(p => p.InnerText));
        // The new heading keeps the neighbour's tab and bold; the new employer line keeps its font.
        Assert.Single(paragraphs[5].Descendants<TabChar>());
        Assert.Equal(2, paragraphs[5].Descendants<Bold>().Count());
        Assert.Equal("Arial", paragraphs[6].Descendants<RunFonts>().First().Ascii!.Value);
        Assert.Equal(OwnDocx.Problems(original), OwnDocx.Problems(result.File!));
    }

    [Fact]
    public void An_added_position_is_not_guessed_at_when_the_neighbours_dates_cannot_be_found()
    {
        var after = With(r => r.Sections.Single(s => s.Type == SectionTypes.Experience).Entries.Add(
            new ResumeEntry { Id = "ent_job_1", Fields = new() { ["title"] = "Intern", ["employer"] = "Contoso", ["start"] = "2015-06", ["end"] = "2015-09" }, Bullets = [] }));

        // The sample file's older job sits in a table with no dates beside it.
        var result = DocxTailor.Apply(OwnDocx.Build(), TailoringSample.Resume(), after);

        Assert.Null(result.File);
        Assert.Equal((0, 1), (result.Placed, result.Total));
    }

    [Fact]
    public void Hand_typed_bullets_with_a_hanging_indent_are_lined_up_with_a_tab()
    {
        static Paragraph Hanging(string hanging, params Run[] runs)
        {
            var p = OwnDocx.P(runs);
            p.ParagraphProperties!.Append(new Indentation { Left = "187", Hanging = hanging });
            return p;
        }
        byte[] file;
        using (var stream = new MemoryStream())
        {
            using (var doc = WordprocessingDocument.Create(stream, WordprocessingDocumentType.Document))
                doc.AddMainDocumentPart().Document = new Document(new Body(
                    Hanging("144", OwnDocx.R("• Mentored 5 engineers.")),                               // mark and text in one piece
                    Hanging("144", OwnDocx.R("• "), OwnDocx.R("Rebuilt the ledger.")),                   // mark on its own
                    Hanging("40", OwnDocx.R("• Indent narrower than the mark.")),                        // a tab would overshoot
                    OwnDocx.P(OwnDocx.R("• No hanging indent.")),
                    Hanging("144", OwnDocx.R("Not a bullet point."))));
            file = stream.ToArray();
        }

        var result = DocxTailor.Apply(file, new ResumeContent(), new ResumeContent()).File!;

        using var after = WordprocessingDocument.Open(new MemoryStream(result), false);
        var paragraphs = OwnDocx.Paragraphs(after);
        Assert.Equal([true, true, false, false, false], paragraphs.Select(p => p.Descendants<TabChar>().Any()));
        Assert.Equal(["•Mentored 5 engineers.", "•Rebuilt the ledger.", "• Indent narrower than the mark.", "• No hanging indent.", "Not a bullet point."],
            paragraphs.Select(p => string.Concat(p.Descendants<Text>().Select(t => t.Text))));
        // The tab sits between the mark and the text.
        Assert.IsType<TabChar>(paragraphs[0].Descendants<Text>().First().NextSibling());
        Assert.Equal(OwnDocx.Problems(file), OwnDocx.Problems(result));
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
