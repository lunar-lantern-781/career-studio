using DocumentFormat.OpenXml;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Wordprocessing;
using UglyToad.PdfPig.Content;
using UglyToad.PdfPig.Core;
using UglyToad.PdfPig.Fonts.Standard14Fonts;
using UglyToad.PdfPig.Writer;

namespace CareerStudio.UnitTests.Profiles;

/// <summary>Builds small resume files in memory. All people and companies are fictional.</summary>
public static class ResumeFiles
{
    public static readonly string[] SampleLines =
    [
        "AVERY EXAMPLE",
        "Senior Software Engineer | Springfield, IL | avery@example.com",
        "Summary",
        "Engineer with ten years of experience building web applications. I go to great lengths for quality.",
        "Technical Skills",
        "Languages: C#, TypeScript, SQL, Go",
        "Frameworks: ASP.NET Core, Entity Framework Core, React",
        "Cloud: Microsoft Azure, Docker, Kubernetes",
        "Professional Experience",
        "Northwind Consulting - Senior Software Engineer    Jan 2022 - Present",
        "Client: Contoso Bank, Chicago",
        "Built REST APIs with ASP.NET Core and Microsoft SQL Server.",
        "Fabrikam Inc - Software Developer    2018 - 2021",
        "Client: Tailspin Toys",
        "Education",
        "BSc Computer Science, State University",
    ];

    public static byte[] Docx(IEnumerable<string> lines, string? headerLine = null)
    {
        using var stream = new MemoryStream();
        using (var doc = WordprocessingDocument.Create(stream, WordprocessingDocumentType.Document))
        {
            var main = doc.AddMainDocumentPart();
            main.Document = new Document(new Body(lines.Select(l => new Paragraph(new Run(new Text(l) { Space = SpaceProcessingModeValues.Preserve })))));
            if (headerLine is not null)
            {
                var header = main.AddNewPart<HeaderPart>();
                header.Header = new Header(new Paragraph(new Run(new Text(headerLine))));
            }
        }
        return stream.ToArray();
    }

    public static byte[] Pdf(IEnumerable<string> lines, int repeatPages = 1)
    {
        var builder = new PdfDocumentBuilder();
        var font = builder.AddStandard14Font(Standard14Font.Helvetica);
        for (var n = 0; n < repeatPages; n++)
        {
            var page = builder.AddPage(UglyToad.PdfPig.Content.PageSize.Letter);
            var y = 740.0;
            foreach (var line in lines)
            {
                page.AddText(line, 10, new PdfPoint(50, y), font);
                y -= 16;
            }
        }
        return builder.Build();
    }

    public static byte[] SampleDocx => Docx(SampleLines);
    public static byte[] SamplePdf => Pdf(SampleLines);
}
