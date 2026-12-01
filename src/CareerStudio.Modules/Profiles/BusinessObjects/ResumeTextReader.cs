using System.IO.Compression;
using System.Text;
using CareerStudio.Modules.Shared;
using DocumentFormat.OpenXml;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Wordprocessing;
using UglyToad.PdfPig;
using UglyToad.PdfPig.DocumentLayoutAnalysis.TextExtractor;

namespace CareerStudio.Modules.Profiles.BusinessObjects;

public enum ResumeFileKind { Docx, Pdf }

/// <summary>
/// Turns an uploaded resume into plain text, in memory. The file is untrusted input: its type is
/// decided from its first bytes (not its name), and size, page and expansion limits are enforced
/// before any parsing. Nothing is written to disk.
/// </summary>
public static class ResumeTextReader
{
    public const int MaxBytes = 5 * 1024 * 1024;
    public const int MaxChars = 60_000;
    public const int MaxPdfPages = 15;
    private const long MaxDocxPartBytes = 20 * 1024 * 1024; // uncompressed, guards against zip bombs
    private const int MaxDocxEntries = 2_000;
    public static readonly IReadOnlyList<string> AcceptedExtensions = [".docx", ".pdf"];

    /// <summary>The file type according to its leading bytes, or null if it is neither a PDF nor a zip-based document.</summary>
    public static ResumeFileKind? Detect(ReadOnlySpan<byte> content)
    {
        if (content.StartsWith("%PDF-"u8)) return ResumeFileKind.Pdf;
        if (content.StartsWith("PK\u0003\u0004"u8)) return ResumeFileKind.Docx;
        return null;
    }

    /// <summary>Plain text with one line per paragraph. Throws <see cref="UnreadableFileException"/> for anything that cannot be read.</summary>
    public static string Read(byte[] content, ResumeFileKind kind)
    {
        string text;
        try
        {
            text = kind == ResumeFileKind.Pdf ? ReadPdf(content) : ReadDocx(content);
        }
        catch (AppException) { throw; }
        catch (Exception)
        {
            // Parser exceptions describe internals of a hostile or damaged file; none of that is useful to the user.
            throw new UnreadableFileException(kind == ResumeFileKind.Pdf
                ? "This PDF could not be read. It may be damaged or password-protected."
                : "This file could not be read as a Word document. Save it as .docx or PDF and try again.");
        }

        text = Tidy(text);
        if (text.Length < 40)
            throw new UnreadableFileException(kind == ResumeFileKind.Pdf
                ? "No text was found in this PDF. If it is a scan, upload the Word version instead."
                : "No text was found in this document.");
        return text;
    }

    private static string ReadDocx(byte[] content)
    {
        using (var zip = new ZipArchive(new MemoryStream(content, writable: false), ZipArchiveMode.Read))
        {
            if (zip.Entries.Count > MaxDocxEntries || zip.Entries.Any(e => e.Length > MaxDocxPartBytes))
                throw new UnreadableFileException("This document is too large to read.");
            if (zip.GetEntry("word/document.xml") is null)
                throw new UnreadableFileException("This file is not a Word document. Upload a .docx or PDF file.");
        }

        using var doc = WordprocessingDocument.Open(new MemoryStream(content, writable: false), isEditable: false);
        var main = doc.MainDocumentPart ?? throw new UnreadableFileException("This document has no content.");
        var sb = new StringBuilder();

        // Names and contact details are often placed in the page header.
        foreach (var header in main.HeaderParts)
            if (header.Header is { } h) AppendParagraphs(sb, h);
        if (main.Document?.Body is { } body) AppendParagraphs(sb, body);
        return sb.ToString();
    }

    private static void AppendParagraphs(StringBuilder sb, OpenXmlElement root)
    {
        foreach (var paragraph in root.Descendants<Paragraph>())
        {
            if (sb.Length >= MaxChars) return;
            foreach (var node in paragraph.Descendants())
            {
                switch (node)
                {
                    case Text t: sb.Append(t.Text); break;
                    case TabChar: sb.Append('\t'); break;
                    case Break: sb.Append('\n'); break;
                }
            }
            sb.Append('\n');
        }
    }

    private static string ReadPdf(byte[] content)
    {
        using var pdf = PdfDocument.Open(content);
        var sb = new StringBuilder();
        foreach (var page in pdf.GetPages().Take(MaxPdfPages))
        {
            if (sb.Length >= MaxChars) break;
            sb.Append(ContentOrderTextExtractor.GetText(page)).Append('\n');
        }
        return sb.ToString();
    }

    /// <summary>Unifies line breaks, removes control characters, trims each line and drops empty ones.</summary>
    internal static string Tidy(string text)
    {
        if (text.Length > MaxChars) text = text[..MaxChars];
        var lines = text.Replace("\r\n", "\n").Replace('\r', '\n').Split('\n')
            .Select(l => Resumes.BusinessObjects.TextSanitizer.SingleLine(l.Replace(' ', ' ')))
            .Select(l => string.Join(' ', l.Split(' ', StringSplitOptions.RemoveEmptyEntries)))
            .Where(l => l.Length > 0);
        return string.Join('\n', lines);
    }
}
