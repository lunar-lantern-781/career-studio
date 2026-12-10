using System.IO.Compression;
using System.Text;
using CareerStudio.Modules.Exports.BusinessObjects;
using CareerStudio.Modules.Profiles.BusinessObjects;
using CareerStudio.Modules.Resumes.BusinessObjects;
using CareerStudio.Modules.Shared;

namespace CareerStudio.UnitTests.Profiles;

/// <summary>A Word file built to exhaust the server is refused before anything reads it in full.</summary>
public class DocxGuardTests
{
    private const string W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

    /// <summary>A .docx whose main document is exactly the XML given, compressed as a real one is.</summary>
    private static byte[] Zip(string documentXml, params (string Name, string Text)[] more)
    {
        using var stream = new MemoryStream();
        using (var zip = new ZipArchive(stream, ZipArchiveMode.Create, leaveOpen: true))
        {
            foreach (var (name, text) in more.Prepend(("word/document.xml", documentXml)))
            {
                using var entry = zip.CreateEntry(name, CompressionLevel.Optimal).Open();
                entry.Write(Encoding.UTF8.GetBytes(text));
            }
        }
        return stream.ToArray();
    }

    private static string Document(string body) => $"<?xml version=\"1.0\"?><w:document xmlns:w=\"{W}\"><w:body>{body}</w:body></w:document>";

    [Fact]
    public void An_ordinary_resume_passes_and_is_read()
    {
        var file = ResumeFiles.Docx(ResumeFiles.SampleLines);
        ResumeTextReader.CheckDocx(file);
        Assert.Contains("AVERY EXAMPLE", ResumeTextReader.Read(file, ResumeFileKind.Docx));
    }

    [Fact]
    public void A_few_kilobytes_that_unpack_to_a_document_of_very_many_paragraphs_are_refused()
    {
        var body = string.Concat(Enumerable.Repeat("<w:p><w:r><w:t>a</w:t></w:r></w:p>", ResumeTextReader.MaxDocxParagraphs + 1));
        var file = Zip(Document(body));

        Assert.True(file.Length < 20_000, "the hostile file is small: that is what makes it dangerous");
        var refused = Assert.Throws<UnreadableFileException>(() => ResumeTextReader.CheckDocx(file));
        Assert.Equal("This document is too large to read.", refused.Message);
        // Every way a Word file comes in reads it through the same check.
        Assert.Throws<UnreadableFileException>(() => ResumeTextReader.Read(file, ResumeFileKind.Docx));
    }

    [Fact]
    public void A_document_part_that_unpacks_past_the_limit_is_refused_whatever_else_is_in_the_file()
    {
        var big = new string('a', ResumeTextReader.MaxDocxXmlPartBytes + 1);
        Assert.Throws<UnreadableFileException>(() => ResumeTextReader.CheckDocx(Zip(Document($"<w:p><w:r><w:t>{big}</w:t></w:r></w:p>"))));

        // Not the main document, and not one part alone, but all the XML together.
        var part = new string('a', ResumeTextReader.MaxDocxXmlPartBytes - 100);
        var many = Enumerable.Range(1, 4).Select(i => ($"word/header{i}.xml", $"<x>{part}</x>")).ToArray();
        Assert.Throws<UnreadableFileException>(() => ResumeTextReader.CheckDocx(Zip(Document("<w:p/>"), many)));
    }

    [Fact]
    public void A_document_nested_thousands_deep_is_refused_before_it_can_overflow_the_reader()
    {
        const int depth = 5_000;
        var body = string.Concat(Enumerable.Repeat("<w:tbl><w:tr><w:tc>", depth)) + "<w:p/>" + string.Concat(Enumerable.Repeat("</w:tc></w:tr></w:tbl>", depth));
        Assert.Throws<UnreadableFileException>(() => ResumeTextReader.CheckDocx(Zip(Document(body))));
    }

    [Fact]
    public void A_document_that_declares_outside_entities_is_refused()
    {
        var xml = $"<?xml version=\"1.0\"?><!DOCTYPE d [<!ENTITY e SYSTEM \"file:///etc/hosts\">]><w:document xmlns:w=\"{W}\"><w:body><w:p><w:r><w:t>&e;</w:t></w:r></w:p></w:body></w:document>";
        Assert.Throws<UnreadableFileException>(() => ResumeTextReader.Read(Zip(xml), ResumeFileKind.Docx));
    }

    [Fact]
    public void Matching_a_long_resume_against_a_long_file_is_quick()
    {
        // Thousands of points against thousands of paragraphs: looked up, not scanned, so this is not millions of comparisons.
        var lines = Enumerable.Range(0, 5_000).Select(i => $"Point number {i} of the resume.").ToList();
        var file = ResumeFiles.Docx(lines);
        var content = new ResumeContent
        {
            Sections =
            [
                new ResumeSection
                {
                    Id = "s", Type = SectionTypes.Experience, Title = "Experience", Visible = true,
                    Entries = Enumerable.Range(0, 125).Select(e => new ResumeEntry
                    {
                        Id = $"e{e}", Fields = new() { ["title"] = "Engineer" },
                        Bullets = Enumerable.Range(0, 40).Select(b => new ResumeBullet { Id = $"b{e}_{b}", Text = lines[e * 40 + b] }).ToList(),
                    }).ToList(),
                },
            ],
        };

        var watch = System.Diagnostics.Stopwatch.StartNew();
        var (found, total) = DocxTailor.Recognise(file, content);
        watch.Stop();

        Assert.Equal((5_000, 5_000), (found, total));
        Assert.True(watch.Elapsed < TimeSpan.FromSeconds(5), $"took {watch.Elapsed}");
    }

    [Fact]
    public void A_pdf_that_takes_too_long_to_read_is_given_up_on_and_an_ordinary_one_is_read()
    {
        var pdf = ResumeFiles.Pdf(ResumeFiles.SampleLines);
        Assert.Contains("AVERY EXAMPLE", ResumeTextReader.ReadPdfWithin(pdf, ResumeTextReader.PdfTimeLimit));

        // The same file with no time at all to be read in stands in for one built to be slow.
        var refused = Assert.Throws<UnreadableFileException>(() => ResumeTextReader.ReadPdfWithin(pdf, TimeSpan.Zero));
        Assert.Contains("took too long", refused.Message);
    }
}
